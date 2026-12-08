from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from django.contrib.contenttypes.models import ContentType
from users.utils import user_role_in
from users.permissions import is_admin
from .models import Comment, Attachment, AuditLog
from .serializers import CommentSerializer, AttachmentSerializer, AuditLogSerializer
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
        instance.delete()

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
            from projects.models import Task
            from projects.access import projects_for
            from tickets.access import tickets_for
            from django.db.models import Q
            from django.contrib.contenttypes.models import ContentType

            # Use the same visibility rules as the project and ticket lists:
            # a colleague in the same company must not read a PRIVATE project's
            # history, and ticket ids must match what the ticket list shows.
            accessible_projects = projects_for(user)
            accessible_task_ids = Task.objects.filter(
                project__in=accessible_projects
            ).values_list('id', flat=True)

            project_ct = ContentType.objects.filter(model='project').first()
            task_ct = ContentType.objects.filter(model='task').first()
            ticket_ct = ContentType.objects.filter(model='ticket').first()

            q_filter = Q(user=user)
            if project_ct:
                q_filter |= (Q(content_type=project_ct) & Q(object_id__in=accessible_projects.values('id')))
            if task_ct:
                q_filter |= (Q(content_type=task_ct) & Q(object_id__in=accessible_task_ids))
            if ticket_ct:
                accessible_ticket_ids = tickets_for(user).values_list('id', flat=True)
                q_filter |= (Q(content_type=ticket_ct) & Q(object_id__in=accessible_ticket_ids))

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
