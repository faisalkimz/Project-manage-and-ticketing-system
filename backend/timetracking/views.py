from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from users.utils import user_role_in
from .models import TimeEntry, WorkSchedule, ResourceHoliday
from .serializers import TimeEntrySerializer, WorkScheduleSerializer, ResourceHolidaySerializer
from django.utils import timezone
from django.db.models import Sum, Q

class TimeEntryViewSet(viewsets.ModelViewSet):
    queryset = TimeEntry.objects.all()
    serializer_class = TimeEntrySerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        if user_role_in(user, ['ADMIN', 'PROJECT_MANAGER']):
            return TimeEntry.objects.all()
        # Allow users to see their own entries or entries for projects they are in
        return TimeEntry.objects.filter(Q(user=user) | Q(project__members=user)).distinct()

    def _assert_project_access(self, project):
        """Time may only be logged against projects the user can reach."""
        from rest_framework.exceptions import PermissionDenied
        from projects.access import can_access_project

        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')

    def perform_create(self, serializer):
        self._assert_project_access(serializer.validated_data.get('project'))
        serializer.save(user=self.request.user)

    @action(detail=False, methods=['post'])
    def start_timer(self, request):
        task_id = request.data.get('task_id')
        project_id = request.data.get('project_id')
        is_billable = request.data.get('is_billable', True)

        from projects.models import Project, Task as ProjectTask
        if project_id:
            self._assert_project_access(Project.objects.filter(id=project_id).first())
        if task_id:
            task_obj = ProjectTask.objects.filter(id=task_id).first()
            if task_obj is None:
                return Response({'error': 'Task not found'}, status=status.HTTP_404_NOT_FOUND)
            self._assert_project_access(task_obj.project)

        # Stop any currently running timer
        running = TimeEntry.objects.filter(user=request.user, is_running=True).first()
        if running:
            running.end_time = timezone.now()
            running.is_running = False
            running.save()
            
        entry = TimeEntry.objects.create(
            user=request.user,
            task_id=task_id,
            project_id=project_id,
            start_time=timezone.now(),
            is_running=True,
            is_billable=is_billable,
            is_manual=False
        )
        return Response(TimeEntrySerializer(entry).data)

    @action(detail=False, methods=['post'])
    def stop_timer(self, request):
        entry = TimeEntry.objects.filter(user=request.user, is_running=True).first()
        if not entry:
            return Response({'error': 'No running timer found'}, status=status.HTTP_404_NOT_FOUND)
            
        entry.end_time = timezone.now()
        entry.is_running = False
        entry.save()
        return Response(TimeEntrySerializer(entry).data)

    @action(detail=False, methods=['post'])
    def log_manual(self, request):
        """Log time manually"""
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self._assert_project_access(serializer.validated_data.get('project'))
        serializer.save(user=request.user, is_running=False, is_manual=True)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'])
    def current(self, request):
        entry = TimeEntry.objects.filter(user=request.user, is_running=True).first()
        if not entry:
            return Response(None)
        return Response(TimeEntrySerializer(entry).data)

    @action(detail=False, methods=['get'])
    def stats(self, request):
        """Time tracking stats for the user"""
        user = request.user
        today = timezone.now().date()
        week_start = today - timezone.timedelta(days=today.weekday())
        
        today_mins = TimeEntry.objects.filter(user=user, start_time__date=today).aggregate(total=Sum('duration_minutes'))['total'] or 0
        week_mins = TimeEntry.objects.filter(user=user, start_time__date__gte=week_start).aggregate(total=Sum('duration_minutes'))['total'] or 0
        
        return Response({
            'today_minutes': today_mins,
            'week_minutes': week_mins,
            'today_formatted': f"{today_mins // 60}h {today_mins % 60}m",
            'week_formatted': f"{week_mins // 60}h {week_mins % 60}m"
        })

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        if not user_role_in(request.user, ['ADMIN', 'PROJECT_MANAGER', 'MANAGER']):
            return Response({'error': 'Only managers/admins can approve time entries'}, status=status.HTTP_403_FORBIDDEN)
        entry = self.get_object()
        entry.approval_status = 'APPROVED'
        entry.approved_by = request.user
        entry.approved_at = timezone.now()
        entry.rejection_reason = ''
        entry.save()
        return Response(TimeEntrySerializer(entry).data)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        if not user_role_in(request.user, ['ADMIN', 'PROJECT_MANAGER', 'MANAGER']):
            return Response({'error': 'Only managers/admins can reject time entries'}, status=status.HTTP_403_FORBIDDEN)
        entry = self.get_object()
        entry.approval_status = 'REJECTED'
        entry.approved_by = request.user
        entry.approved_at = timezone.now()
        entry.rejection_reason = request.data.get('reason', '')
        entry.save()
        return Response(TimeEntrySerializer(entry).data)

    @action(detail=False, methods=['get'], url_path='export-csv')
    def export_csv(self, request):
        import csv
        from django.http import HttpResponse

        entries = self.filter_queryset(self.get_queryset())
        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename="timesheet_export.csv"'

        writer = csv.writer(response)
        writer.writerow(['ID', 'User', 'Project', 'Task', 'Start Time', 'End Time', 'Duration (Minutes)', 'Duration (Hours)', 'Billable', 'Description'])

        for e in entries:
            duration_hrs = round((e.duration_minutes or 0) / 60, 2)
            writer.writerow([
                e.id,
                e.user.username if e.user else '',
                e.project.name if e.project else '',
                e.task.title if e.task else '',
                e.start_time.isoformat() if e.start_time else '',
                e.end_time.isoformat() if e.end_time else '',
                e.duration_minutes or 0,
                duration_hrs,
                'Yes' if e.is_billable else 'No',
                e.description or ''
            ])

        return response

class WorkScheduleViewSet(viewsets.ModelViewSet):
    queryset = WorkSchedule.objects.all()
    serializer_class = WorkScheduleSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        if user_role_in(self.request.user, ['ADMIN', 'PROJECT_MANAGER']):
            return WorkSchedule.objects.all()
        return WorkSchedule.objects.filter(user=self.request.user)

class ResourceHolidayViewSet(viewsets.ModelViewSet):
    queryset = ResourceHoliday.objects.all()
    serializer_class = ResourceHolidaySerializer
    permission_classes = [IsAuthenticated]
