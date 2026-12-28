from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CalendarConnectionViewSet, ImportJobViewSet, RepositoryConnectionViewSet,
    TeamsChannelViewSet, TeamsConnectionViewSet, TeamsEventsWebhookView,
)

router = DefaultRouter()
router.register(r'repositories', RepositoryConnectionViewSet, basename='repository-connection')
router.register(r'calendars', CalendarConnectionViewSet, basename='calendar-connection')
router.register(r'imports', ImportJobViewSet, basename='import-job')
router.register(r'teams/connections', TeamsConnectionViewSet, basename='teams-connection')
router.register(r'teams/channels', TeamsChannelViewSet, basename='teams-channel')

urlpatterns = [
    path('teams/events/', TeamsEventsWebhookView.as_view(), name='teams-events'),
] + router.urls
