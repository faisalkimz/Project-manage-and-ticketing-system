import secrets

from django.conf import settings
from django.db import transaction
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from django.utils import timezone
from activity.models import AuditLog
from core_api.soft_delete import deleted_by_name
from users.permissions import is_guest
from users.utils import user_role_in
from .models import Ticket, TicketNote, TicketQueue, TicketCategory
from .serializers import (
    TicketSerializer, TicketNoteSerializer, TicketQueueSerializer,
    TicketCategorySerializer,
)
from .access import deleted_tickets_for, tickets_for
from .throttles import PublicSubmitThrottle
from .email_inbound import handle_inbound_email
from .emails import send_ticket_created_email
from projects.access import (
    can_use_tenant_row, can_write_project_tasks, enterprise_visible, projects_for,
)
from django.db.models import Q
from projects.models import Task, Project, new_card_status

class TicketCategoryViewSet(viewsets.ModelViewSet):
    """Ticket categories: shared platform rows plus the caller's company."""

    queryset = TicketCategory.objects.all()
    serializer_class = TicketCategorySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return enterprise_visible(TicketCategory.objects.all(), self.request.user)

    def _assert_can_manage(self, category):
        user = self.request.user
        if not (
            user.is_superuser
            or user_role_in(user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))
        ):
            raise PermissionDenied('Only an admin or manager can change ticket categories.')
        if category.enterprise_id is None:
            if not user.is_superuser:
                raise PermissionDenied('Shared categories are managed by the platform.')
            return
        if not user.is_superuser and category.enterprise_id != user.enterprise_id:
            raise PermissionDenied("You can only change your own company's categories.")

    def _assert_parent_visible(self, serializer):
        parent = serializer.validated_data.get('parent_category')
        if parent is not None and not can_use_tenant_row(self.request.user, parent):
            raise PermissionDenied('You do not have access to that parent category.')

    def perform_create(self, serializer):
        user = self.request.user
        if not (
            user.is_superuser
            or user_role_in(user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))
        ):
            raise PermissionDenied('Only an admin or manager can change ticket categories.')
        self._assert_parent_visible(serializer)
        serializer.save(enterprise=user.enterprise)

    def perform_update(self, serializer):
        self._assert_can_manage(self.get_object())
        self._assert_parent_visible(serializer)
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_manage(instance)
        instance.delete()


class TicketViewSet(viewsets.ModelViewSet):
    queryset = Ticket.objects.all()
    serializer_class = TicketSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return tickets_for(self.request.user).select_related(
            'submitted_by', 'assigned_to', 'project_task'
        )

    def _assert_project_task_writable(self, serializer):
        """A ticket may only link a task the caller can actually open.

        The ticket response embeds the linked task, so an unchecked id would
        expose another project's task details.
        """
        from projects.access import can_access_project

        task = serializer.validated_data.get('project_task')
        if task is not None and not can_access_project(self.request.user, task.project):
            raise PermissionDenied('You do not have access to that task\'s project.')

    def _assert_queue_visible(self, serializer):
        """A ticket may only be routed into a queue the caller's company owns."""
        queue = serializer.validated_data.get('queue')
        if queue is not None and queue.enterprise_id != self.request.user.enterprise_id:
            raise PermissionDenied('You do not have access to that ticket queue.')

    def _assert_taxonomy_visible(self, serializer):
        """A ticket may only use tags and categories from its own company or shared."""
        user = self.request.user
        category = serializer.validated_data.get('ticket_category')
        if category is not None and not can_use_tenant_row(user, category):
            raise PermissionDenied('You do not have access to that ticket category.')
        for tag in serializer.validated_data.get('tags') or []:
            if not can_use_tenant_row(user, tag):
                raise PermissionDenied('You do not have access to that tag.')

    def _assert_assignee_visible(self, serializer):
        """A ticket may only be handed to people inside the caller's company.

        Ticket visibility follows submitted_by/assigned_to, so assigning across
        companies would hand the whole ticket to another tenant.
        """
        user = self.request.user
        if user.is_superuser:
            return
        for field, label in (
            ('assigned_to', 'assignee'),
            ('escalated_to', 'escalation target'),
        ):
            target = serializer.validated_data.get(field)
            if target is not None and target.enterprise_id != user.enterprise_id:
                raise PermissionDenied(
                    f'You can only choose a {label} from your own company.'
                )

    def perform_create(self, serializer):
        if is_guest(self.request.user):
            raise PermissionDenied('Guests are read-only.')
        self._assert_project_task_writable(serializer)
        self._assert_queue_visible(serializer)
        self._assert_assignee_visible(serializer)
        self._assert_taxonomy_visible(serializer)
        queue = serializer.validated_data.get('queue') or (
            TicketQueue.objects.filter(
                is_default=True, enterprise=self.request.user.enterprise_id
            ).first()
            or TicketQueue.objects.filter(is_default=True, enterprise__isnull=True).first()
        )
        assigned_to = serializer.validated_data.get('assigned_to')

        if queue and queue.auto_assign and not assigned_to:
            agents = list(queue.assigned_users.filter(is_active=True))
            if agents:
                # Load-balanced round-robin: assign to agent with fewest open tickets
                from django.db.models import Count, Q
                agent_loads = {
                    u.id: Ticket.objects.filter(
                        assigned_to=u,
                        status__in=['OPEN', 'IN_PROGRESS']
                    ).count()
                    for u in agents
                }
                assigned_to = min(agents, key=lambda u: agent_loads.get(u.id, 0))

        save_kwargs = {'submitted_by': self.request.user}
        if queue and not serializer.validated_data.get('queue'):
            save_kwargs['queue'] = queue
        if assigned_to and not serializer.validated_data.get('assigned_to'):
            save_kwargs['assigned_to'] = assigned_to

        serializer.save(**save_kwargs)

    def perform_update(self, serializer):
        if is_guest(self.request.user):
            raise PermissionDenied('Guests are read-only.')
        self._assert_project_task_writable(serializer)
        # Re-routing on update must respect the same queue rule as creation.
        self._assert_queue_visible(serializer)
        self._assert_assignee_visible(serializer)
        self._assert_taxonomy_visible(serializer)
        # We can track changes here to have the user context
        instance = serializer.save()
        # The signal in signals.py will handle the data tracking, 
        # but if we wanted to add the user to that log, we might need a different approach.
        # For MVP, we'll let the signal run, but we'll manually update the last log 
        # entry with the user if it was created in the same request.
        from activity.models import AuditLog
        from django.contrib.contenttypes.models import ContentType
        last_log = AuditLog.objects.filter(
            content_type=ContentType.objects.get_for_model(Ticket),
            object_id=instance.id
        ).order_by('-timestamp').first()
        
        if last_log and not last_log.user:
            last_log.user = self.request.user
            last_log.save()

    def _can_delete_ticket(self, ticket):
        user = self.request.user
        if is_guest(user):
            return False
        if user.is_superuser:
            return True
        if ticket.submitted_by_id == user.id or ticket.assigned_to_id == user.id:
            return True
        return user_role_in(user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))

    def perform_destroy(self, instance):
        if not self._can_delete_ticket(instance):
            raise PermissionDenied(
                'Only the requester, the assignee or a manager can delete this ticket.'
            )
        Ticket.all_objects.filter(pk=instance.pk).update(
            deleted_at=timezone.now(), deleted_by=self.request.user,
        )

    @action(detail=False, methods=['get'], url_path='deleted')
    def deleted(self, request):
        queryset = deleted_tickets_for(request.user).select_related(
            'deleted_by'
        ).order_by('-deleted_at')
        return Response([
            {
                'id': ticket.id,
                'ticket_number': ticket.ticket_number,
                'title': ticket.title,
                'status': ticket.status,
                'priority': ticket.priority,
                'deleted_at': ticket.deleted_at,
                'deleted_by': ticket.deleted_by_id,
                'deleted_by_name': deleted_by_name(ticket.deleted_by),
                'can_restore': self._can_delete_ticket(ticket),
            }
            for ticket in queryset
        ])

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        ticket = deleted_tickets_for(request.user).filter(pk=pk).first()
        if ticket is None:
            return Response(
                {'error': 'Deleted ticket not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not self._can_delete_ticket(ticket):
            raise PermissionDenied(
                'Only the requester, the assignee or a manager can restore this ticket.'
            )
        Ticket.all_objects.filter(pk=ticket.pk).update(
            deleted_at=None, deleted_by=None,
        )
        AuditLog.objects.create(
            user=request.user, action='RESTORE_TICKET',
            content_object=ticket,
            details={'ticket': ticket.id, 'ticket_number': ticket.ticket_number},
        )
        return Response({'status': 'restored', 'id': ticket.id})

    @action(detail=True, methods=['post'], url_path='convert-to-task')
    def convert_to_task(self, request, pk=None):
        ticket = self.get_object()
        project_id = request.data.get('project_id')
        
        if not project_id:
            return Response({'error': 'project_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            project = projects_for(request.user).get(id=project_id)
        except Project.DoesNotExist:
            return Response({'error': 'Project not found'}, status=status.HTTP_404_NOT_FOUND)

        if not can_write_project_tasks(request.user, project):
            raise PermissionDenied(
                'Your project role is read-only for tasks.'
            )

        if ticket.project_task:
            return Response({'error': 'Ticket already converted to task'}, status=status.HTTP_400_BAD_REQUEST)

        # Create Task from Ticket
        task = Task.objects.create(
            project=project,
            title=ticket.title,
            description=ticket.description,
            priority=ticket.priority,
            status=new_card_status(project),
        )
        
        ticket.project_task = task
        ticket.status = 'IN_PROGRESS'
        ticket.save()
        
        return Response(TicketSerializer(ticket).data)

    @action(detail=False, methods=['post'], url_path='auto-escalate')
    def auto_escalate(self, request):
        """
        Cross-System SLA Intelligence & Auto-Escalation Engine:
        Scans all unresolved tickets that have breached SLA (or where sla_due_date < now),
        escalates them to CRITICAL priority, and automatically provisions an expedited linked Task
        in an active project for immediate engineering resolution.
        """
        from django.utils import timezone
        from django.db.models import Q
        if not (
            request.user.is_superuser
            or user_role_in(request.user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))
        ):
            raise PermissionDenied('Only an admin or manager can run auto-escalate.')
        now = timezone.now()
        
        breached_tickets = self.get_queryset().exclude(
            status__in=['RESOLVED', 'CLOSED']
        ).filter(
            Q(sla_breached=True) | (Q(sla_due_date__isnull=False) & Q(sla_due_date__lt=now))
        )
        
        target_project_id = request.data.get('project_id')
        visible_projects = projects_for(request.user).order_by('id')
        writable_projects = [
            project for project in visible_projects
            if can_write_project_tasks(request.user, project)
        ]
        target_project = None
        if target_project_id:
            target_project = visible_projects.filter(id=target_project_id).first()
            if target_project is None:
                return Response({'error': 'Project not found or not accessible.'}, status=status.HTTP_404_NOT_FOUND)
            if not can_write_project_tasks(request.user, target_project):
                raise PermissionDenied('Your project role is read-only for tasks.')
        if not target_project:
            target_project = writable_projects[0] if writable_projects else None
            if target_project is None:
                return Response(
                    {'error': 'No project where you can create tasks.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        escalated_count = 0
        tasks_created_count = 0
        escalated_items = []

        for ticket in breached_tickets:
            dirty = False
            if not ticket.sla_breached:
                ticket.sla_breached = True
                dirty = True
            if not ticket.escalated:
                ticket.escalated = True
                ticket.escalation_reason = "Automated cross-system SLA breach escalation"
                ticket.escalated_at = now
                dirty = True
            if ticket.priority != 'CRITICAL':
                ticket.priority = 'CRITICAL'
                dirty = True
                escalated_count += 1
                
            # Cross-system linked task auto-creation if not linked yet
            if not ticket.project_task and target_project:
                task = Task.objects.create(
                    project=target_project,
                    title=f"[SLA ESCALATION] {ticket.title}",
                    description=f"Auto-generated from Breached Support Ticket #{ticket.ticket_number}\n\nCustomer Issue: {ticket.description}",
                    priority='CRITICAL',
                    status=new_card_status(target_project),
                    assigned_to=request.user
                )
                ticket.project_task = task
                dirty = True
                tasks_created_count += 1
                
            if dirty:
                ticket.save()
                escalated_items.append({
                    'id': ticket.id,
                    'ticket_number': ticket.ticket_number,
                    'title': ticket.title,
                    'priority': ticket.priority,
                    'linked_task_id': ticket.project_task.id if ticket.project_task else None
                })

        return Response({
            'success': True,
            'message': f"Cross-system SLA scan complete. Escalated {escalated_count} tickets to CRITICAL priority and auto-spawned {tasks_created_count} urgent project tasks.",
            'breached_total': breached_tickets.count(),
            'escalated_count': escalated_count,
            'tasks_created_count': tasks_created_count,
            'escalated_tickets': escalated_items
        })

    @action(detail=True, methods=['post'], url_path='add-note')
    def add_note(self, request, pk=None):
        if is_guest(request.user):
            raise PermissionDenied('Guests are read-only.')
        ticket = self.get_object()
        note_text = request.data.get('note', '').strip()
        if not note_text:
            return Response({'error': 'Note content is required'}, status=status.HTTP_400_BAD_REQUEST)
        note = TicketNote.objects.create(
            ticket=ticket,
            author=request.user,
            note=note_text
        )
        return Response(TicketNoteSerializer(note).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], permission_classes=[permissions.AllowAny], authentication_classes=[], throttle_classes=[PublicSubmitThrottle], url_path='public-submit')
    def public_submit(self, request):
        title = (request.data.get('title') or '').strip()
        description = (request.data.get('description') or '').strip()
        guest_name = (request.data.get('guest_name') or '').strip()
        guest_email = (request.data.get('guest_email') or '').strip()
        category = request.data.get('category', 'OTHER')
        priority = request.data.get('priority', 'MEDIUM')
        if not title or not description or not guest_email:
            return Response({'error': 'title, description, and guest_email are required'}, status=status.HTTP_400_BAD_REQUEST)
        ticket = Ticket.objects.create(
            title=title,
            description=description,
            category=category,
            priority=priority,
            is_public=True,
            guest_name=guest_name,
            guest_email=guest_email,
            submitted_by=None,
        )
        # Send after the commit, so a failed request cannot mail a ticket
        # that does not exist.
        transaction.on_commit(lambda: send_ticket_created_email(ticket))
        return Response({'id': ticket.id, 'ticket_number': ticket.ticket_number, 'status': ticket.status}, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], permission_classes=[permissions.AllowAny], authentication_classes=[], url_path='inbound-email')
    def inbound_email(self, request):
        expected = (getattr(settings, 'INBOUND_EMAIL_SECRET', '') or '').strip()
        provided = request.headers.get('X-Inbound-Email-Secret', '')
        # Compare bytes: compare_digest refuses str values with non-ASCII characters.
        expected_bytes = expected.encode('utf-8')
        provided_bytes = provided.encode('utf-8', 'surrogateescape')
        if not expected or not secrets.compare_digest(expected_bytes, provided_bytes):
            return Response(
                {'error': 'Invalid or missing webhook secret'},
                status=status.HTTP_403_FORBIDDEN,
            )
        from_email = (request.data.get('from_email') or request.data.get('sender') or '').strip().lower()
        subject = (request.data.get('subject') or 'Inbound Email Ticket').strip()
        body = (request.data.get('body') or request.data.get('text') or '').strip()
        if not from_email or '@' not in from_email:
            return Response({'error': 'A valid from_email is required'}, status=status.HTTP_400_BAD_REQUEST)

        # Mail providers send the Message-ID under several spellings. It is the
        # retry key: the same one twice must change nothing.
        message_id = ''
        fields = request.data.items() if hasattr(request.data, 'items') else ()
        for field, value in fields:
            if str(field).lower().replace('_', '-') == 'message-id':
                message_id = str(value or '').strip()
                break

        ticket, action, accepted = handle_inbound_email(
            from_email, subject, body, message_id,
        )
        return Response(
            {
                'id': ticket.id,
                'ticket_number': ticket.ticket_number,
                'status': ticket.status,
                'action': action,
                'duplicate': not accepted,
            },
            status=(
                status.HTTP_201_CREATED if action == 'created' and accepted
                else status.HTTP_200_OK
            ),
        )


class TicketQueueViewSet(viewsets.ModelViewSet):
    """Queues are per-company routing config: everyone reads, managers change."""

    queryset = TicketQueue.objects.all().order_by('-is_default', 'name')
    serializer_class = TicketQueueSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if user.is_superuser:
            return TicketQueue.objects.all().order_by('-is_default', 'name')
        # Shared (no company) queues stay visible; another company's queues do not.
        return TicketQueue.objects.filter(
            Q(enterprise__isnull=True) | Q(enterprise_id=user.enterprise_id)
        ).order_by('-is_default', 'name')

    def _assert_can_manage(self, queue=None):
        user = self.request.user
        if not (
            user.is_superuser
            or user_role_in(user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))
        ):
            raise PermissionDenied('Only an admin or manager can change ticket queues.')
        # Shared (null-enterprise) queues are platform config, so only a
        # superuser may change them.
        if queue is not None and not user.is_superuser:
            if queue.enterprise_id is None:
                raise PermissionDenied('Shared ticket queues are managed by the platform.')
            if queue.enterprise_id != user.enterprise_id:
                raise PermissionDenied("You can only change your own company's ticket queues.")

    def _clear_other_defaults(self, enterprise_id, exclude_id=None):
        defaults = TicketQueue.objects.filter(is_default=True, enterprise_id=enterprise_id)
        if exclude_id is not None:
            defaults = defaults.exclude(id=exclude_id)
        defaults.update(is_default=False)

    def perform_create(self, serializer):
        self._assert_can_manage()
        if serializer.validated_data.get('is_default'):
            self._clear_other_defaults(self.request.user.enterprise_id)
        serializer.save(enterprise=self.request.user.enterprise)

    def perform_update(self, serializer):
        queue = self.get_object()
        self._assert_can_manage(queue)
        if serializer.validated_data.get('is_default'):
            self._clear_other_defaults(queue.enterprise_id, exclude_id=queue.id)
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_manage(instance)
        instance.delete()
