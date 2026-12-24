from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from .models import ActivityAlert, NotificationRule
from .serializers import ActivityAlertSerializer, NotificationRuleSerializer
from .web_push import (
    active_subscriptions, push_config_status, remove_subscription,
    save_subscription, send_test_push,
)
from django.utils import timezone

class NotificationViewSet(viewsets.ModelViewSet):
    serializer_class = ActivityAlertSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        return ActivityAlert.objects.filter(user=self.request.user).order_by('-created_at')
    
    @action(detail=False, methods=['post'])
    def mark_all_read(self, request):
        self.get_queryset().filter(is_read=False).update(is_read=True, read_at=timezone.now())
        return Response({'status': 'success'})
        
    @action(detail=True, methods=['post'])
    def mark_read(self, request, pk=None):
        alert = self.get_object()
        if not alert.is_read:
            alert.is_read = True
            alert.read_at = timezone.now()
            alert.save()
        return Response({'status': 'success'})

class NotificationRuleViewSet(viewsets.ModelViewSet):
    serializer_class = NotificationRuleSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        return NotificationRule.objects.filter(user=self.request.user)
    
    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class PushConfigView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        config = push_config_status()
        config['subscribed'] = active_subscriptions(request.user).exists()
        return Response(config)


class PushSubscribeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not push_config_status()['enabled']:
            return Response(
                {'detail': 'Web push is not configured on this server.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            subscription = save_subscription(request.user, request.data)
        except ValueError as error:
            return Response({'detail': str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {
                'id': subscription.id,
                'platform': subscription.platform,
                'active': subscription.is_active,
            },
            status=status.HTTP_201_CREATED,
        )


class PushUnsubscribeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        endpoint = request.data.get('endpoint')
        if not endpoint:
            return Response(
                {'detail': 'endpoint is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        removed = remove_subscription(request.user, endpoint)
        return Response({'removed': removed})


class PushTestView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not push_config_status()['enabled']:
            return Response(
                {'detail': 'Web push is not configured on this server.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not active_subscriptions(request.user).exists():
            return Response(
                {'detail': 'No active browser subscription. Enable push on this browser first.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        result = send_test_push(request.user)
        if not result['sent']:
            return Response(
                {
                    'detail': 'The push service did not accept the message. Try enabling push again.',
                    **result,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response({'detail': 'Test notification sent.', **result})
