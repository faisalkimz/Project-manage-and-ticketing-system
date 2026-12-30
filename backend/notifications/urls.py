from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    NotificationViewSet, NotificationRuleViewSet, PushConfigView,
    PushDeviceSubscribeView, PushDeviceUnsubscribeView,
    PushSubscribeView, PushUnsubscribeView, PushTestView,
)

router = DefaultRouter()
router.register(r'alerts', NotificationViewSet, basename='alert')
router.register(r'rules', NotificationRuleViewSet, basename='rule')

urlpatterns = [
    path('push/config/', PushConfigView.as_view(), name='push-config'),
    path('push/subscribe/', PushSubscribeView.as_view(), name='push-subscribe'),
    path('push/unsubscribe/', PushUnsubscribeView.as_view(), name='push-unsubscribe'),
    path('push/device/', PushDeviceSubscribeView.as_view(), name='push-device-subscribe'),
    path(
        'push/device/unsubscribe/', PushDeviceUnsubscribeView.as_view(),
        name='push-device-unsubscribe',
    ),
    path('push/test/', PushTestView.as_view(), name='push-test'),
    path('', include(router.urls)),
]
