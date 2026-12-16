from django.urls import path
from rest_framework.routers import DefaultRouter
from .views import (
    NotificationViewSet, AnnouncementViewSet, ChatMessageViewSet,
    DirectMessageViewSet, RealtimeStreamView, StreamTicketView,
    PresenceView, PresenceTypingView,
)

router = DefaultRouter()
router.register(r'notifications', NotificationViewSet, basename='notifications')
router.register(r'announcements', AnnouncementViewSet, basename='announcements')
router.register(r'chat', ChatMessageViewSet, basename='chat')
router.register(r'dms', DirectMessageViewSet, basename='dms')

urlpatterns = [
    path('stream/', RealtimeStreamView.as_view(), name='realtime-stream'),
    path('stream-ticket/', StreamTicketView.as_view(), name='realtime-stream-ticket'),
    path('presence/', PresenceView.as_view(), name='presence'),
    path('presence/typing/', PresenceTypingView.as_view(), name='presence-typing'),
] + router.urls
