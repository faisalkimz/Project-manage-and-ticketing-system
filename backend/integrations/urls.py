from rest_framework.routers import DefaultRouter

from .views import (
    CalendarConnectionViewSet, ImportJobViewSet, RepositoryConnectionViewSet,
)

router = DefaultRouter()
router.register(r'repositories', RepositoryConnectionViewSet, basename='repository-connection')
router.register(r'calendars', CalendarConnectionViewSet, basename='calendar-connection')
router.register(r'imports', ImportJobViewSet, basename='import-job')

urlpatterns = router.urls
