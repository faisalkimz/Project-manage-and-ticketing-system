from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import TimeEntryViewSet, WorkScheduleViewSet, ResourceHolidayViewSet, TimesheetViewSet

router = DefaultRouter()
router.register(r'entries', TimeEntryViewSet, basename='time-entries')
router.register(r'schedules', WorkScheduleViewSet, basename='work-schedules')
router.register(r'holidays', ResourceHolidayViewSet, basename='resource-holidays')
router.register(r'timesheets', TimesheetViewSet, basename='timesheets')

urlpatterns = [
    path('', include(router.urls)),
]
