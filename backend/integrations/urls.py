from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CalendarConnectionViewSet, DropboxConnectionViewSet,
    DropboxFolderViewSet, GoogleDriveConnectionViewSet,
    GoogleDriveFolderViewSet, ImportJobViewSet, MarketplaceView,
    RepositoryConnectionViewSet,
    SlackChannelViewSet, SlackConnectionViewSet, SlackEventsWebhookView,
    TeamsChannelViewSet, TeamsConnectionViewSet, TeamsEventsWebhookView,
)

router = DefaultRouter()
router.register(r'repositories', RepositoryConnectionViewSet, basename='repository-connection')
router.register(r'calendars', CalendarConnectionViewSet, basename='calendar-connection')
router.register(r'imports', ImportJobViewSet, basename='import-job')
router.register(r'slack/connections', SlackConnectionViewSet, basename='slack-connection')
router.register(r'slack/channels', SlackChannelViewSet, basename='slack-channel')
router.register(r'teams/connections', TeamsConnectionViewSet, basename='teams-connection')
router.register(r'teams/channels', TeamsChannelViewSet, basename='teams-channel')
router.register(r'drive/connections', GoogleDriveConnectionViewSet, basename='drive-connection')
router.register(r'drive/folders', GoogleDriveFolderViewSet, basename='drive-folder')
router.register(r'dropbox/connections', DropboxConnectionViewSet, basename='dropbox-connection')
router.register(r'dropbox/folders', DropboxFolderViewSet, basename='dropbox-folder')

urlpatterns = [
    path('marketplace/', MarketplaceView.as_view(), name='marketplace'),
    path('slack/events/', SlackEventsWebhookView.as_view(), name='slack-events'),
    path('teams/events/', TeamsEventsWebhookView.as_view(), name='teams-events'),
] + router.urls
