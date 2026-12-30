from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from .models import ActivityAlert, NotificationRule
from .serializers import ActivityAlertSerializer, NotificationRuleSerializer
from .native_push import (
    active_devices, native_push_config_status, platform_push_status,
    remove_device_token, save_device_token, validate_device,
)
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
        native = native_push_config_status()
        native['subscribed'] = active_devices(request.user).exists()
        config['native'] = native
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


class PushDeviceSubscribeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            _, platform = validate_device(request.data)
        except ValueError as error:
            return Response({'detail': str(error)}, status=status.HTTP_400_BAD_REQUEST)
        platform_status = platform_push_status(platform)
        if not platform_status['enabled']:
            return Response(
                {'detail': platform_status['message']},
                status=status.HTTP_400_BAD_REQUEST,
            )
        device = save_device_token(request.user, request.data)
        return Response(
            {
                'id': device.id,
                'platform': device.platform,
                'active': device.is_active,
            },
            status=status.HTTP_201_CREATED,
        )


class PushDeviceUnsubscribeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        token = request.data.get('token')
        if not token:
            return Response(
                {'detail': 'token is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        removed = remove_device_token(request.user, token)
        return Response({'removed': removed})


class PushTestView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        web_configured = push_config_status()['enabled']
        native_configured = native_push_config_status()['enabled']
        if not web_configured and not native_configured:
            return Response(
                {
                    'detail': 'Push is not configured on this server. '
                    'Set VAPID keys or FCM_SERVICE_ACCOUNT_JSON.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        has_target = (
            (web_configured and active_subscriptions(request.user).exists())
            or (native_configured and active_devices(request.user).exists())
        )
        if not has_target:
            return Response(
                {
                    'detail': 'No active browser subscription or mobile device. '
                    'Enable push on this device first.',
                },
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
