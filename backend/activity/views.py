from rest_framework import viewsets, permissions, mixins, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, NotFound, ValidationError
from rest_framework.response import Response
from django.contrib.contenttypes.models import ContentType
from django.utils import timezone
from users.utils import user_role_in
from users.permissions import is_admin
from core_api.soft_delete import deleted_by_name
from .models import Comment, Attachment, AuditLog, RecentItem
from .serializers import (
    CommentSerializer, AttachmentSerializer, AuditLogSerializer,
    RecentItemSerializer,
)
from .access import (
    assert_content_target_visible, can_view_content_target, visible_content_filter,
)
import re

# Roles that can read internal comments (and therefore their mention previews).
INTERNAL_COMMENT_ROLES = ['ADMIN', 'DEVELOPER', 'PROJECT_MANAGER']

def _is_admin_of(user, owner):
    """Admins moderate content inside their own company only.

    `is_admin` is a role check, not a scope: without the enterprise match an
    admin of one company could edit or delete another company's comments and
    attachments. Mirrors the document/wiki guards in `knowledge`.
    """
    return (
        is_admin(user)
        and user.enterprise_id is not None
        and owner is not None
        and owner.enterprise_id == user.enterprise_id
    )


def _assert_create_target_visible(user, serializer):
    """Resolve the target model (from `content_type` or `content_type_name`)."""
    data = serializer.validated_data
    content_type = data.get('content_type')
    name = data.get('content_type_name')
    if content_type is None and name:
        content_type = ContentType.objects.filter(model=name).first()
    assert_content_target_visible(user, content_type, data.get('object_id'))


class CommentViewSet(viewsets.ModelViewSet):
    queryset = Comment.objects.all().order_by('-created_at')
    serializer_class = CommentSerializer
    permission_classes = [permissions.IsAuthenticated]

    def perform_create(self, serializer):
        _assert_create_target_visible(self.request.user, serializer)
        comment = serializer.save(user=self.request.user)
        # Parse @mentions from comment text and send notifications
        self._process_mentions(comment)

    def _can_manage(self, comment):
        user = self.request.user
        return (
            user.is_superuser
            or comment.user_id == user.id
            or _is_admin_of(user, comment.user)
        )

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the author or an admin can edit this comment.')
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the author or an admin can delete this comment.')
        Comment.all_objects.filter(pk=instance.pk).update(
            deleted_at=timezone.now(), deleted_by=self.request.user,
        )

    @action(detail=False, methods=['get'], url_path='deleted')
    def deleted(self, request):
        user = request.user
        queryset = Comment.all_objects.filter(
            deleted_at__isnull=False,
        ).filter(visible_content_filter(user)).select_related(
            'content_type', 'deleted_by', 'user'
        ).order_by('-deleted_at')
        if not user_role_in(user, INTERNAL_COMMENT_ROLES):
            queryset = queryset.filter(is_internal=False)
        return Response([
            {
                'id': comment.id,
                'text': comment.text,
                'content_type': comment.content_type.model,
                'object_id': comment.object_id,
                'user': comment.user_id,
                'is_internal': comment.is_internal,
                'deleted_at': comment.deleted_at,
                'deleted_by': comment.deleted_by_id,
                'deleted_by_name': deleted_by_name(comment.deleted_by),
                'can_restore': self._can_manage(comment),
            }
            for comment in queryset
        ])

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        user = request.user
        comment = Comment.all_objects.filter(
            pk=pk, deleted_at__isnull=False,
        ).filter(visible_content_filter(user)).select_related('content_type').first()
        if comment is None:
            return Response(
                {'error': 'Deleted comment not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if comment.is_internal and not user_role_in(user, INTERNAL_COMMENT_ROLES):
            return Response(
                {'error': 'Deleted comment not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not self._can_manage(comment):
            raise PermissionDenied('Only the author or an admin can restore this comment.')
        Comment.all_objects.filter(pk=comment.pk).update(
            deleted_at=None, deleted_by=None,
        )
        AuditLog.objects.create(
            user=request.user, action='RESTORE_COMMENT',
            content_object=comment, details={'comment': comment.id},
        )
        return Response({'status': 'restored', 'id': comment.id})

    def _process_mentions(self, comment):
        try:
            from django.contrib.auth import get_user_model
            from collaboration.models import Notification
            
            User = get_user_model()
            # Extract @username patterns (alphanumeric and underscore)
            mentioned_usernames = set(re.findall(r'@([a-zA-Z0-9_\.\-]+)', comment.text))
            if not mentioned_usernames:
                return

            # Lookup users in the database. Internal comments stay invisible
            # to non-managers, so filter those recipients out up front.
            users = User.objects.filter(
                username__in=mentioned_usernames
            ).exclude(id=self.request.user.id)
            if comment.is_internal:
                users = users.filter(role__in=INTERNAL_COMMENT_ROLES)

            ct = ContentType.objects.get_for_model(comment)
            preview = (comment.text[:80] + '...') if len(comment.text) > 80 else comment.text

            for u in users:
                # A mention must not carry comment text to someone who cannot
                # see the object the comment is attached to.
                if not can_view_content_target(u, comment.content_type, comment.object_id):
                    continue
                Notification.objects.create(
                    user=u,
                    actor=self.request.user,
                    verb='mentioned you in a comment',
                    description=f'"{preview}"',
                    content_type=ct,
                    object_id=comment.id
                )
        except Exception:
            pass

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset().filter(visible_content_filter(user))
        
        # Visibility logic for internal comments
        if not user_role_in(user, INTERNAL_COMMENT_ROLES):
            queryset = queryset.filter(is_internal=False)
            
        content_type = self.request.query_params.get('content_type')
        object_id = self.request.query_params.get('object_id')
        if content_type and object_id:
            queryset = queryset.filter(content_type__model=content_type, object_id=object_id)
        return queryset

class AttachmentViewSet(viewsets.ModelViewSet):
    queryset = Attachment.objects.all().order_by('-uploaded_at')
    serializer_class = AttachmentSerializer
    permission_classes = [permissions.IsAuthenticated]

    def perform_create(self, serializer):
        _assert_create_target_visible(self.request.user, serializer)
        serializer.save(uploaded_by=self.request.user)

    def _can_manage(self, attachment):
        user = self.request.user
        return (
            user.is_superuser
            or attachment.uploaded_by_id == user.id
            or _is_admin_of(user, attachment.uploaded_by)
        )

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the uploader or an admin can change this attachment.')
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the uploader or an admin can delete this attachment.')
        instance.delete()

    def get_queryset(self):
        queryset = super().get_queryset().filter(visible_content_filter(self.request.user))
        content_type = self.request.query_params.get('content_type')
        object_id = self.request.query_params.get('object_id')
        if content_type and object_id:
            queryset = queryset.filter(content_type__model=content_type, object_id=object_id)
        return queryset

class RecentItemViewSet(
    mixins.ListModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """The signed-in user's recently opened projects, tasks and tickets."""

    serializer_class = RecentItemSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return RecentItem.objects.filter(user=self.request.user)

    def _target_for(self, user, item_type, object_id):
        """Return (title, url) for an item the user may open, else None."""
        from projects.access import projects_for
        from projects.models import Task

        if item_type == RecentItem.ItemType.PROJECT:
            project = projects_for(user).filter(pk=object_id).first()
            if project is None:
                return None
            return project.name, f'/projects/{project.id}'
        if item_type == RecentItem.ItemType.TASK:
            task = Task.objects.filter(
                pk=object_id, project__in=projects_for(user),
            ).select_related('project').first()
            if task is None:
                return None
            return task.title, f'/projects/{task.project_id}/tasks/{task.key or task.id}'
        if item_type == RecentItem.ItemType.TICKET:
            from tickets.access import tickets_for

            ticket = tickets_for(user).filter(pk=object_id).first()
            if ticket is None:
                return None
            return ticket.title, f'/tickets/{ticket.id}'
        if item_type == RecentItem.ItemType.DOCUMENT:
            from knowledge.access import visible_documents

            document = visible_documents(user).filter(pk=object_id).first()
            if document is None:
                return None
            return document.title, '/knowledge'
        return None

    def _visible_ids(self, user):
        from projects.access import projects_for
        from projects.models import Task

        project_ids = set(projects_for(user).values_list('id', flat=True))
        task_ids = set(
            Task.objects.filter(project_id__in=project_ids).values_list('id', flat=True)
        )
        from tickets.access import tickets_for
        from knowledge.access import visible_documents

        ticket_ids = set(tickets_for(user).values_list('id', flat=True))
        document_ids = set(visible_documents(user).values_list('id', flat=True))
        return {
            RecentItem.ItemType.PROJECT: project_ids,
            RecentItem.ItemType.TASK: task_ids,
            RecentItem.ItemType.TICKET: ticket_ids,
            RecentItem.ItemType.DOCUMENT: document_ids,
        }

    def list(self, request, *args, **kwargs):
        visible = self._visible_ids(request.user)
        rows = []
        for item in self.get_queryset()[:60]:
            if item.object_id in visible.get(item.item_type, set()):
                rows.append(item)
            if len(rows) >= 20:
                break
        return Response(RecentItemSerializer(rows, many=True).data)

    def create(self, request, *args, **kwargs):
        item_type = str(request.data.get('item_type', '')).upper()
        try:
            object_id = int(request.data.get('object_id'))
        except (TypeError, ValueError):
            raise ValidationError({'object_id': 'A numeric id is required.'})
        target = self._target_for(request.user, item_type, object_id)
        if target is None:
            raise NotFound('This item is not available.')
        title, url = target
        item, created = RecentItem.objects.update_or_create(
            user=request.user, item_type=item_type, object_id=object_id,
            defaults={'title': title[:255], 'url': url, 'viewed_at': timezone.now()},
        )
        serializer = self.get_serializer(item)
        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @action(detail=False, methods=['delete'])
    def clear(self, request):
        self.get_queryset().delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.all().order_by('-timestamp')
    serializer_class = AuditLogSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        content_type = self.request.query_params.get('content_type')
        object_id = self.request.query_params.get('object_id')

        if user.is_superuser:
            qs = AuditLog.objects.all().order_by('-timestamp')
        else:
            from django.db.models import Q

            from .access import visible_content_filter

            # A row is readable only when its target is readable, using the
            # same rules as the project, task and ticket lists. A row whose
            # target was deleted, or now belongs to another company, stays
            # hidden. Notes with no target belong to the person who wrote them.
            q_filter = visible_content_filter(user)
            q_filter |= Q(user=user, content_type__isnull=True)
            qs = AuditLog.objects.filter(q_filter).order_by('-timestamp')

        if content_type and object_id:
            qs = qs.filter(content_type__model=content_type, object_id=object_id)
        return qs

    @action(detail=False, methods=['get', 'post'], url_path='universal-timeline')
    def universal_timeline(self, request):
        """
        Universal Cross-System Activity Timeline:
        Returns aggregated events across Projects, Tasks, and Support Tickets.
        Supports POST or ?digest=true to synthesize an AI Executive Daily Digest.
        """
        from rest_framework.response import Response
        from django.utils import timezone
        
        event_filter = request.query_params.get('type', 'ALL').upper()
        logs_qs = self.get_queryset()

        if event_filter == 'TASKS':
            logs_qs = logs_qs.filter(content_type__model='task')
        elif event_filter == 'TICKETS':
            logs_qs = logs_qs.filter(content_type__model='ticket')
        elif event_filter == 'PROJECTS':
            logs_qs = logs_qs.filter(content_type__model='project')

        recent_logs = logs_qs[:60]
        serializer = AuditLogSerializer(recent_logs, many=True)

        if request.method == 'POST' or request.query_params.get('digest') == 'true':
            from ai_assistant.services import AIService
            entries = []
            for log in recent_logs[:25]:
                user_label = log.user.username if log.user else 'System'
                target_model = log.content_type.model.title() if log.content_type else 'Item'
                details_text = log.details.get('title') or log.details.get('status') or log.action
                entries.append(f"• [{log.timestamp.strftime('%H:%M')}] {user_label} {log.action} on {target_model} #{log.object_id}: {details_text}")
            
            context_text = "\n".join(entries) if entries else "Normal steady-state team sprint operations with active progress across tasks and tickets."
            prompt = (
                "You are an executive Chief of Staff. Generate an inspiring, structured Executive Daily Digest from the following cross-system team timeline activity:\n"
                f"{context_text}\n\n"
                "Provide:\n1. 🌟 Key Highlights & Milestones\n2. ⚡ Cross-System Velocity (Tasks & Tickets)\n3. ⚠️ Critical Items & Blockers\n4. 🎯 Next Action Items"
            )
            digest = AIService.generate_summary(prompt)
            return Response({
                'timeline': serializer.data,
                'digest': digest,
                'generated_at': timezone.now().isoformat(),
                'total_events': logs_qs.count()
            })

        return Response({
            'timeline': serializer.data,
            'total_events': logs_qs.count()
        })
