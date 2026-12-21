from rest_framework import viewsets, permissions, status, mixins
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.views import APIView
from core_api.soft_delete import SoftDeleteRestoreMixin, soft_delete
from .models import (
    Notification, Announcement, ChatMessage, DirectMessage,
    MeetingNote, CheckInSchedule, CheckIn,
)
from .tickets import issue_stream_ticket, user_from_stream_ticket
from .serializers import (
    NotificationSerializer, AnnouncementSerializer, ChatMessageSerializer,
    DirectMessageSerializer, MeetingNoteSerializer,
    CheckInScheduleSerializer, CheckInSerializer,
)
from django.contrib.contenttypes.models import ContentType
from django.views import View
from django.http import StreamingHttpResponse, JsonResponse
import json as _json
import time as _time


class NotificationViewSet(viewsets.ModelViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)

    @action(detail=False, methods=['post'])
    def mark_all_as_read(self, request):
        Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({'status': 'all notifications marked as read'})

    @action(detail=True, methods=['post'])
    def mark_as_read(self, request, pk=None):
        notification = self.get_object()
        notification.is_read = True
        notification.save()
        return Response({'status': 'notification marked as read'})


class AnnouncementViewSet(SoftDeleteRestoreMixin, viewsets.ModelViewSet):
    serializer_class = AnnouncementSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_ANNOUNCEMENT'
    deleted_label = 'announcement'

    def deleted_queryset(self, request):
        qs = Announcement.all_objects.filter(
            deleted_at__isnull=False,
        ).select_related('project', 'author', 'deleted_by')
        if not request.user.is_superuser:
            from projects.access import projects_for

            qs = qs.filter(project__in=projects_for(request.user))
        return qs

    def can_restore_row(self, request, obj):
        return self._can_manage(obj)

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'title': obj.title,
            'project': obj.project_id,
            'project_name': obj.project.name,
            'author': obj.author_id,
        })
        return row

    def get_queryset(self):
        user = self.request.user
        project_id = self.request.query_params.get('project_id')

        if user.is_superuser:
            qs = Announcement.objects.all()
        else:
            # Visibility (PRIVATE / TEAM_ONLY / PUBLIC) is enforced by the
            # project rule, so a private project's announcements stay private.
            from projects.access import projects_for

            accessible_project_ids = projects_for(user).values_list('id', flat=True)
            qs = Announcement.objects.filter(project_id__in=accessible_project_ids)

        if project_id:
            return qs.filter(project_id=project_id)
        return qs

    def perform_create(self, serializer):
        from projects.access import can_access_project, can_write_project_tasks

        project = serializer.validated_data.get('project')
        if project is not None:
            if not can_access_project(self.request.user, project):
                raise PermissionDenied('You do not have access to that project.')
            if not can_write_project_tasks(self.request.user, project):
                raise PermissionDenied('Your project role is read-only.')
        serializer.save(author=self.request.user)

    def _can_manage(self, announcement):
        user = self.request.user
        if user.is_superuser or announcement.author_id == user.id:
            return True
        # Admins moderate their own company only, never another company's posts.
        return (
            getattr(user, 'role', '') in ('ADMIN', 'SUPERADMIN')
            and user.enterprise_id is not None
            and announcement.author.enterprise_id == user.enterprise_id
        )

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the author or an admin can change this announcement.')
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the author or an admin can delete this announcement.')
        soft_delete(instance, self.request.user)


class MeetingNoteViewSet(SoftDeleteRestoreMixin, viewsets.ModelViewSet):
    """Meeting notes for projects the caller can open."""
    serializer_class = MeetingNoteSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_MEETING_NOTE'
    deleted_label = 'meeting note'

    def deleted_queryset(self, request):
        qs = MeetingNote.all_objects.filter(
            deleted_at__isnull=False,
        ).select_related('project', 'created_by', 'deleted_by')
        if not request.user.is_superuser:
            from projects.access import projects_for

            qs = qs.filter(project__in=projects_for(request.user))
        return qs

    def can_restore_row(self, request, obj):
        from projects.access import can_write_project_tasks

        user = request.user
        return user.is_superuser or can_write_project_tasks(user, obj.project)

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'title': obj.title,
            'project': obj.project_id,
            'project_name': obj.project.name,
        })
        return row

    def get_queryset(self):
        from projects.access import projects_for

        user = self.request.user
        queryset = MeetingNote.objects.select_related(
            'project', 'created_by'
        ).prefetch_related('attendees')
        if not user.is_superuser:
            queryset = queryset.filter(project__in=projects_for(user))
        project_id = self.request.query_params.get('project_id')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        return queryset

    def _assert_scope(self, serializer):
        from projects.access import can_access_project, can_write_project_tasks
        from users.directory import people_you_can_reach

        user = self.request.user
        project = serializer.validated_data.get(
            'project', getattr(serializer.instance, 'project', None),
        )
        if project is None or (not user.is_superuser and not can_access_project(user, project)):
            raise PermissionDenied('You do not have access to that project.')
        if not user.is_superuser and not can_write_project_tasks(user, project):
            raise PermissionDenied('Your project role is read-only.')
        attendees = serializer.validated_data.get('attendees')
        if attendees is None:
            return
        targets = {person.pk for person in attendees}
        if not targets:
            return
        allowed = set(
            people_you_can_reach(user).filter(pk__in=targets)
            .values_list('id', flat=True)
        )
        if targets - allowed:
            raise PermissionDenied(
                'You can only add people in your company to a meeting.'
            )

    def perform_create(self, serializer):
        self._assert_scope(serializer)
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        from projects.access import can_write_project_tasks

        user = self.request.user
        existing = self.get_object()
        if not user.is_superuser and not can_write_project_tasks(user, existing.project):
            raise PermissionDenied('Your project role is read-only.')
        self._assert_scope(serializer)
        serializer.save()

    def perform_destroy(self, instance):
        from projects.access import can_write_project_tasks

        user = self.request.user
        if not user.is_superuser and not can_write_project_tasks(user, instance.project):
            raise PermissionDenied('Your project role is read-only.')
        soft_delete(instance, self.request.user)


class CheckInScheduleViewSet(viewsets.ModelViewSet):
    """Recurring check-in questions for a project, managed by project writers."""
    serializer_class = CheckInScheduleSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        from projects.access import projects_for

        user = self.request.user
        queryset = CheckInSchedule.objects.select_related('project', 'created_by')
        if not user.is_superuser:
            queryset = queryset.filter(project__in=projects_for(user))
        project_id = self.request.query_params.get('project_id')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        return queryset

    def _assert_scope(self, serializer):
        from projects.access import can_access_project, can_write_project_tasks

        user = self.request.user
        project = serializer.validated_data.get(
            'project', getattr(serializer.instance, 'project', None),
        )
        if project is None or (not user.is_superuser and not can_access_project(user, project)):
            raise PermissionDenied('You do not have access to that project.')
        if not user.is_superuser and not can_write_project_tasks(user, project):
            raise PermissionDenied('Your project role is read-only.')

    def perform_create(self, serializer):
        self._assert_scope(serializer)
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        from projects.access import can_write_project_tasks

        user = self.request.user
        existing = self.get_object()
        if not user.is_superuser and not can_write_project_tasks(user, existing.project):
            raise PermissionDenied('Your project role is read-only.')
        self._assert_scope(serializer)
        serializer.save()

    def perform_destroy(self, instance):
        from projects.access import can_write_project_tasks

        user = self.request.user
        if not user.is_superuser and not can_write_project_tasks(user, instance.project):
            raise PermissionDenied('Your project role is read-only.')
        instance.delete()

    @action(detail=True, methods=['post'])
    def run(self, request, pk=None):
        from projects.access import can_write_project_tasks
        from .checkins import generate_check_ins

        schedule = self.get_object()
        user = request.user
        if not user.is_superuser and not can_write_project_tasks(user, schedule.project):
            raise PermissionDenied('Your project role is read-only.')
        created = generate_check_ins(schedule)
        return Response(
            {
                'created': len(created),
                'check_ins': CheckInSerializer(
                    created, many=True, context=self.get_serializer_context(),
                ).data,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class CheckInViewSet(viewsets.GenericViewSet, mixins.ListModelMixin, mixins.RetrieveModelMixin):
    """Check-ins assigned to the caller, plus all check-ins for projects they manage."""
    serializer_class = CheckInSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        from django.db.models import Q
        from projects.access import projects_for
        from projects.models import ProjectMember

        user = self.request.user
        queryset = CheckIn.objects.select_related('project', 'user', 'schedule')
        if not user.is_superuser:
            accessible = projects_for(user)
            accessible_ids = list(accessible.values_list('id', flat=True))
            managed_ids = set(
                accessible.filter(created_by=user).values_list('id', flat=True)
            )
            managed_ids.update(
                ProjectMember.objects.filter(
                    user=user, role__in=('ADMIN', 'MANAGER'),
                    project_id__in=accessible_ids,
                ).values_list('project_id', flat=True)
            )
            queryset = queryset.filter(project_id__in=accessible_ids).filter(
                Q(user=user) | Q(project_id__in=managed_ids)
            )
        project_id = self.request.query_params.get('project_id')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if self.request.query_params.get('mine') in ('1', 'true'):
            queryset = queryset.filter(user=user)
        return queryset

    @action(detail=True, methods=['post'])
    def respond(self, request, pk=None):
        from django.utils import timezone

        check_in = self.get_object()
        if check_in.user_id != request.user.id:
            raise PermissionDenied(
                'Only the assigned user can respond to this check-in.'
            )
        if check_in.status != CheckIn.Status.PENDING:
            return Response(
                {'error': 'This check-in is already answered.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        text = (request.data.get('response') or '').strip()
        if not text:
            return Response(
                {'response': ['A response is required.']},
                status=status.HTTP_400_BAD_REQUEST,
            )
        check_in.response = text
        check_in.blockers = (request.data.get('blockers') or '').strip()
        check_in.status = CheckIn.Status.RESPONDED
        check_in.responded_at = timezone.now()
        check_in.save(update_fields=[
            'response', 'blockers', 'status', 'responded_at',
        ])
        return Response(
            self.get_serializer(check_in).data
        )


class ChatMessageViewSet(viewsets.ModelViewSet):
    serializer_class = ChatMessageSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        # A chat room is a generic target (project, task, ticket...), so the
        # same rule comments use decides which rooms this user may read.
        from activity.access import visible_content_filter

        queryset = ChatMessage.objects.filter(
            visible_content_filter(self.request.user)
        ).select_related('sender', 'content_type')

        content_type = self.request.query_params.get('content_type')
        object_id = self.request.query_params.get('object_id')
        if content_type and object_id:
            queryset = queryset.filter(
                content_type__model=content_type,
                object_id=object_id
            )
        return queryset

    def perform_create(self, serializer):
        from activity.access import assert_content_target_visible

        data = serializer.validated_data
        assert_content_target_visible(
            self.request.user, data.get('content_type'), data.get('object_id')
        )
        serializer.save(sender=self.request.user)

    def _can_manage(self, message):
        user = self.request.user
        if user.is_superuser or message.sender_id == user.id:
            return True
        # Admins moderate chat inside their own company only.
        return bool(
            getattr(user, 'role', '') in ('ADMIN', 'SUPERADMIN')
            and user.enterprise_id is not None
            and message.sender is not None
            and message.sender.enterprise_id == user.enterprise_id
        )

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the sender or a company admin can change this message.')
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the sender or a company admin can delete this message.')
        instance.delete()


class DirectMessageViewSet(viewsets.ModelViewSet):
    serializer_class = DirectMessageSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        from django.db.models import Q
        user = self.request.user
        peer_id = self.request.query_params.get('peer_id')
        qs = DirectMessage.objects.filter(Q(sender=user) | Q(recipient=user))
        if peer_id:
            qs = qs.filter(Q(sender_id=peer_id) | Q(recipient_id=peer_id))
        return qs

    def perform_create(self, serializer):
        from users.models import User
        recipient = serializer.validated_data.get('recipient')
        actor = self.request.user
        # Direct messages never cross company boundaries. A user may only
        # message someone in the same enterprise (or, for platform accounts,
        # another platform account).
        if recipient is not None and not getattr(actor, 'is_superuser', False):
            if actor.enterprise_id != getattr(recipient, 'enterprise_id', None):
                raise PermissionDenied('You cannot message users outside your company.')
            if recipient.id == actor.id:
                raise PermissionDenied('You cannot send a direct message to yourself.')
        serializer.save(sender=actor)

    def _can_manage(self, message):
        user = self.request.user
        return user.is_superuser or message.sender_id == user.id

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the sender can change a direct message.')
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the sender can delete a direct message.')
        instance.delete()


def _activity_version(user):
    """Version strings for the tickets and ticket comments this user can see.

    The browser compares these strings and refetches only on a real change.
    The same visibility rule as the ticket list applies, so another company's
    ticket never causes a refresh.
    """
    from django.db.models import Count, Max

    from activity.models import Comment
    from tickets.access import tickets_for
    from tickets.models import Ticket

    tickets = tickets_for(user)
    ticket_ids = tickets.values('id')
    counts = tickets.aggregate(total=Count('id'), latest=Max('updated_at'))
    comments = Comment.objects.filter(
        content_type=ContentType.objects.get_for_model(Ticket),
        object_id__in=ticket_ids,
    ).aggregate(total=Count('id'), latest=Max('updated_at'))
    return {
        'tickets_version': f"{counts['total']}:{counts['latest'] or ''}",
        'comments_version': f"{comments['total']}:{comments['latest'] or ''}",
    }


class PresenceView(APIView):
    """Heartbeat and snapshot of online workspace members in the same company."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from .presence import presence_snapshot

        return Response(presence_snapshot(request.user))

    def post(self, request):
        from django.utils import timezone
        from .presence import _serialize, presence_snapshot, touch_presence

        try:
            row = touch_presence(
                request.user,
                request.data.get('current_page', ''),
                request.data.get('context_type', ''),
                request.data.get('context_id'),
            )
        except ValidationError as exc:
            return Response({'error': exc.detail}, status=status.HTTP_400_BAD_REQUEST)
        data = presence_snapshot(request.user)
        data['self'] = _serialize(row, timezone.now())
        return Response(data)


class PresenceTypingView(APIView):
    """Start or stop a typing state for a room the caller may see."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from .presence import presence_snapshot, set_typing

        try:
            set_typing(
                request.user,
                request.data.get('context_type', ''),
                request.data.get('context_id'),
                request.data.get('typing', True),
            )
        except ValidationError as exc:
            return Response({'error': exc.detail}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'ok': True, **presence_snapshot(request.user)})


class StreamTicketView(APIView):
    """Issue the short-lived ticket the browser puts in the stream URL.

    This call uses normal header authentication, so the access token never
    appears in a URL that proxies, logs and browser history can keep.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        return Response({'ticket': issue_stream_ticket(request.user)})


class RealtimeStreamView(View):
    """
    Server-Sent Events (SSE) endpoint using plain Django View.
    Bypasses DRF content negotiation to avoid 406 errors.
    Authenticates with an Authorization header, the session, or a short-lived
    ?ticket= from StreamTicketView, so the access token stays out of URLs.
    Pass ?once=1 for single-snapshot response.
    """

    def _authenticate(self, request):
        from rest_framework_simplejwt.authentication import JWTAuthentication

        # get() applies the IP allowlists to whichever of these succeeds.
        ticket = request.GET.get('ticket')
        if ticket:
            return user_from_stream_ticket(ticket)

        try:
            auth_res = JWTAuthentication().authenticate(request)
            if auth_res:
                return auth_res[0]
        except Exception:
            pass
        if hasattr(request, 'user') and request.user.is_authenticated:
            return request.user
        return None

    def get(self, request):
        user = self._authenticate(request)
        if not user:
            return JsonResponse({'detail': 'Authentication required.'}, status=401)

        # The ticket and header paths both land here, so the IP
        # allowlists apply before any event stream is opened.
        from users.security import get_client_ip, ip_allowlist_allows

        if not ip_allowlist_allows(user, get_client_ip(request)):
            return JsonResponse({'detail': 'Access denied from this IP address.'}, status=403)

        once = request.GET.get('once') == '1'

        def event_stream():
            try:
                iterations = 1 if once else 4
                for idx in range(iterations):
                    try:
                        unread = Notification.objects.filter(user=user, is_read=False).count()
                    except Exception as e:
                        unread = 0
                    
                    try:
                        latest_dm = DirectMessage.objects.filter(recipient=user, is_read=False).count()
                    except Exception as e:
                        latest_dm = 0
                    
                    try:
                        from .presence import presence_snapshot
                        presence = presence_snapshot(user)
                    except Exception:
                        presence = {'users': [], 'online_count': 0}

                    payload = _json.dumps({
                        'type': 'heartbeat',
                        'unread_notifications': unread,
                        'unread_dms': latest_dm,
                        **_activity_version(user),
                        **presence,
                    })
                    yield f"event: pulse\ndata: {payload}\n\n"
                    
                    if idx < iterations - 1:
                        _time.sleep(5)
            except Exception as e:
                yield f"event: error\ndata: {_json.dumps({'error': str(e)})}\n\n"

        response = StreamingHttpResponse(event_stream(), content_type='text/event-stream')
        response['Cache-Control'] = 'no-cache, no-transform'
        response['X-Accel-Buffering'] = 'no'
        return response
    
    def options(self, request):
        """Preflight is answered by CorsMiddleware; just return an empty 200."""
        return JsonResponse({})
