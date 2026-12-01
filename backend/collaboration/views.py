from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Notification, Announcement, ChatMessage, DirectMessage
from .serializers import NotificationSerializer, AnnouncementSerializer, ChatMessageSerializer, DirectMessageSerializer
from django.contrib.contenttypes.models import ContentType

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

class AnnouncementViewSet(viewsets.ModelViewSet):
    serializer_class = AnnouncementSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        project_id = self.request.query_params.get('project_id')
        from projects.models import Project
        from django.db.models import Q

        if user.is_superuser:
            qs = Announcement.objects.all()
        elif getattr(user, 'enterprise', None):
            accessible_project_ids = Project.objects.filter(
                Q(team__enterprise=user.enterprise) | Q(members=user) | Q(created_by=user)
            ).values_list('id', flat=True)
            qs = Announcement.objects.filter(project_id__in=accessible_project_ids)
        else:
            accessible_project_ids = Project.objects.filter(
                Q(members=user) | Q(team__members=user) | Q(created_by=user)
            ).values_list('id', flat=True)
            qs = Announcement.objects.filter(project_id__in=accessible_project_ids)

        if project_id:
            return qs.filter(project_id=project_id)
        return qs

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)

class ChatMessageViewSet(viewsets.ModelViewSet):
    serializer_class = ChatMessageSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        content_type = self.request.query_params.get('content_type')
        object_id = self.request.query_params.get('object_id')
        if content_type and object_id:
            return ChatMessage.objects.filter(
                content_type__model=content_type,
                object_id=object_id
            )
        return ChatMessage.objects.none()

    def perform_create(self, serializer):
        serializer.save(sender=self.request.user)


from django.http import StreamingHttpResponse
from rest_framework.views import APIView
import json as _json
import time as _time


class RealtimeStreamView(APIView):
    """
    Server-Sent Events (SSE) endpoint for real-time notifications and activity pulse.
    Supports standard Bearer header or ?token=<jwt> query param for browser EventSource.
    Pass ?once=1 for single-snapshot response.
    """
    permission_classes = [permissions.AllowAny]
    authentication_classes = ()

    def _authenticate(self, request):
        from rest_framework_simplejwt.authentication import JWTAuthentication
        jwt_auth = JWTAuthentication()
        raw_token = request.query_params.get('token')
        if raw_token:
            try:
                validated = jwt_auth.get_validated_token(raw_token)
                return jwt_auth.get_user(validated)
            except Exception:
                return None
        try:
            auth_res = jwt_auth.authenticate(request)
            if auth_res:
                return auth_res[0]
        except Exception:
            pass
        if getattr(request, 'user', None) and request.user.is_authenticated:
            return request.user
        return None

    def get(self, request):
        user = self._authenticate(request)
        if not user:
            return Response({'detail': 'Authentication required.'}, status=status.HTTP_401_UNAUTHORIZED)

        once = request.query_params.get('once') == '1'

        def event_stream():
            iterations = 1 if once else 4
            for idx in range(iterations):
                unread = Notification.objects.filter(user=user, is_read=False).count()
                latest_dm = DirectMessage.objects.filter(recipient=user, is_read=False).count()
                payload = _json.dumps({
                    'type': 'heartbeat',
                    'unread_notifications': unread,
                    'unread_dms': latest_dm,
                })
                yield f"event: pulse\ndata: {payload}\n\n"
                if idx < iterations - 1:
                    _time.sleep(5)

        resp = StreamingHttpResponse(event_stream(), content_type='text/event-stream')
        resp['Cache-Control'] = 'no-cache'
        resp['X-Accel-Buffering'] = 'no'
        return resp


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
        serializer.save(sender=self.request.user)


from django.http import StreamingHttpResponse
from rest_framework.views import APIView
import json as _json
import time as _time


class RealtimeStreamView(APIView):
    """
    Server-Sent Events (SSE) endpoint for real-time notifications and activity pulse.
    Supports standard Bearer header or ?token=<jwt> query param for browser EventSource.
    Pass ?once=1 for single-snapshot response.
    """
    permission_classes = [permissions.AllowAny]
    authentication_classes = ()

    def _authenticate(self, request):
        from rest_framework_simplejwt.authentication import JWTAuthentication
        jwt_auth = JWTAuthentication()
        raw_token = request.query_params.get('token')
        if raw_token:
            try:
                validated = jwt_auth.get_validated_token(raw_token)
                return jwt_auth.get_user(validated)
            except Exception:
                return None
        try:
            auth_res = jwt_auth.authenticate(request)
            if auth_res:
                return auth_res[0]
        except Exception:
            pass
        if getattr(request, 'user', None) and request.user.is_authenticated:
            return request.user
        return None

    def get(self, request):
        user = self._authenticate(request)
        if not user:
            return Response({'detail': 'Authentication required.'}, status=status.HTTP_401_UNAUTHORIZED)

        once = request.query_params.get('once') == '1'

        def event_stream():
            iterations = 1 if once else 4
            for idx in range(iterations):
                unread = Notification.objects.filter(user=user, is_read=False).count()
                latest_dm = DirectMessage.objects.filter(recipient=user, is_read=False).count()
                payload = _json.dumps({
                    'type': 'heartbeat',
                    'unread_notifications': unread,
                    'unread_dms': latest_dm,
                })
                yield f"event: pulse\ndata: {payload}\n\n"
                if idx < iterations - 1:
                    _time.sleep(5)

        resp = StreamingHttpResponse(event_stream(), content_type='text/event-stream')
        resp['Cache-Control'] = 'no-cache'
        resp['X-Accel-Buffering'] = 'no'
        return resp
