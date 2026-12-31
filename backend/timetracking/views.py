from rest_framework import viewsets, status, mixins
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from users.utils import user_role_in
from .capacity import capacity_summary
from .models import TimeEntry, WorkSchedule, ResourceHoliday, Timesheet
from .serializers import (
    TimeEntrySerializer, WorkScheduleSerializer, ResourceHolidaySerializer,
    TimesheetSerializer,
)
from datetime import date
from django.utils import timezone
from django.db.models import Sum, Q
from core_api.csv_safety import safe_csv_row

class TimeEntryViewSet(viewsets.ModelViewSet):
    queryset = TimeEntry.objects.all()
    serializer_class = TimeEntrySerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        if user.is_superuser:
            qs = TimeEntry.objects.all()
        elif user_role_in(user, ['ADMIN', 'PROJECT_MANAGER']):
            from projects.access import projects_for
            accessible = projects_for(user)
            qs = TimeEntry.objects.filter(
                Q(project__in=accessible)
                | Q(project__isnull=True, user__enterprise_id=user.enterprise_id)
            ).distinct()
        else:
            # Allow users to see their own entries or entries for projects they are in
            qs = TimeEntry.objects.filter(Q(user=user) | Q(project__members=user)).distinct()
        return self._filter_start_range(qs)

    def _filter_start_range(self, qs):
        """Keep entries whose start date is inside the requested date range."""
        from rest_framework.exceptions import ValidationError

        start_raw = (self.request.query_params.get('start_date') or '').strip()
        end_raw = (self.request.query_params.get('end_date') or '').strip()
        try:
            start = date.fromisoformat(start_raw) if start_raw else None
            end = date.fromisoformat(end_raw) if end_raw else None
        except ValueError:
            raise ValidationError({'error': 'Dates must use the YYYY-MM-DD format.'})
        if start and end and start > end:
            raise ValidationError({'error': 'start_date must not be after end_date.'})
        if start:
            qs = qs.filter(start_time__date__gte=start)
        if end:
            qs = qs.filter(start_time__date__lte=end)
        return qs

    def _assert_project_access(self, project):
        """Time may only be logged against projects the user can reach."""
        from rest_framework.exceptions import PermissionDenied
        from projects.access import can_access_project

        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')

    def _assert_task_access(self, task):
        """Logging time against a task reveals its project, so scope it too."""
        from rest_framework.exceptions import PermissionDenied
        from projects.access import can_access_project

        if task is not None and not can_access_project(self.request.user, task.project):
            raise PermissionDenied('You do not have access to that task.')

    APPROVAL_FIELDS = ('approval_status', 'approved_by', 'approved_at')

    def _assert_approval_fields(self, serializer):
        """Approval is a manager decision, not a field a member may post."""
        from rest_framework.exceptions import PermissionDenied

        if user_role_in(self.request.user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER')):
            return
        if any(field in serializer.validated_data for field in self.APPROVAL_FIELDS):
            raise PermissionDenied('Only a manager can approve or reject time entries.')

    def perform_create(self, serializer):
        self._assert_project_access(serializer.validated_data.get('project'))
        self._assert_task_access(serializer.validated_data.get('task'))
        self._assert_approval_fields(serializer)
        serializer.save(user=self.request.user)

    def _assert_can_edit(self, entry):
        """Time is personal: only the owner (or a manager) may change it."""
        user = self.request.user
        return bool(
            user.is_superuser
            or entry.user_id == user.id
            or user_role_in(user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))
        )

    def perform_update(self, serializer):
        entry = self.get_object()
        if not self._assert_can_edit(entry):
            raise PermissionDenied('You can only change your own time entries.')
        self._assert_approval_fields(serializer)
        self._assert_project_access(
            serializer.validated_data.get('project', entry.project)
        )
        self._assert_task_access(
            serializer.validated_data.get('task', entry.task)
        )
        serializer.save()

    def perform_destroy(self, instance):
        if not self._assert_can_edit(instance):
            raise PermissionDenied('You can only delete your own time entries.')
        instance.delete()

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
        self._assert_task_access(serializer.validated_data.get('task'))
        self._assert_approval_fields(serializer)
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
        from automation.queue import fire_automation_trigger

        fire_automation_trigger(entry, 'APPROVAL_GRANTED')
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
            writer.writerow(safe_csv_row([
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
            ]))

        return response

class WorkScheduleViewSet(viewsets.ModelViewSet):
    queryset = WorkSchedule.objects.all()
    serializer_class = WorkScheduleSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        if user.is_superuser:
            return WorkSchedule.objects.all()
        if user_role_in(user, ('ADMIN', 'PROJECT_MANAGER', 'MANAGER')) and user.enterprise_id:
            return WorkSchedule.objects.filter(user__enterprise_id=user.enterprise_id)
        return WorkSchedule.objects.filter(user=user)

    def _assert_target_user(self, target):
        """A schedule may only be written for yourself or a colleague."""
        if target is None or target.pk == self.request.user.pk:
            return
        user = self.request.user
        allowed = user.is_superuser or (
            user_role_in(user, ('ADMIN', 'PROJECT_MANAGER', 'MANAGER'))
            and user.enterprise_id
            and target.enterprise_id == user.enterprise_id
        )
        if not allowed:
            raise PermissionDenied('You can only manage your own work schedule.')

    def perform_create(self, serializer):
        target = serializer.validated_data.get('user') or self.request.user
        self._assert_target_user(target)
        serializer.save(user=target)

    def perform_update(self, serializer):
        self._assert_target_user(serializer.validated_data.get('user'))
        serializer.save()


class TimesheetViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Weekly timesheets: people submit their week, managers decide it."""
    serializer_class = TimesheetSerializer
    permission_classes = [IsAuthenticated]
    MANAGER_ROLES = ('ADMIN', 'MANAGER', 'PROJECT_MANAGER')

    def get_queryset(self):
        user = self.request.user
        qs = Timesheet.objects.select_related('user', 'reviewed_by')
        if user.is_superuser:
            pass
        elif user_role_in(user, self.MANAGER_ROLES) and user.enterprise_id:
            qs = qs.filter(Q(user__enterprise_id=user.enterprise_id) | Q(user=user))
        else:
            qs = qs.filter(user=user)
        status_param = self.request.query_params.get('status')
        if status_param:
            qs = qs.filter(status=status_param)
        return qs

    def _period_entries(self, user, week_start):
        from datetime import timedelta
        end = week_start + timedelta(days=6)
        return TimeEntry.objects.filter(
            user=user, start_time__date__range=(week_start, end), is_running=False,
        )

    def _assert_reviewer(self, sheet):
        user = self.request.user
        if user.pk == sheet.user_id:
            raise PermissionDenied('You cannot decide your own timesheet.')
        if user.is_superuser:
            return
        if not (
            user_role_in(user, self.MANAGER_ROLES)
            and user.enterprise_id
            and sheet.user.enterprise_id == user.enterprise_id
        ):
            raise PermissionDenied('Only a manager in the same company can decide this timesheet.')

    @action(detail=False, methods=['post'])
    def submit(self, request):
        from datetime import date, timedelta

        raw = request.data.get('week_start')
        if raw:
            try:
                parsed = date.fromisoformat(str(raw)[:10])
            except ValueError:
                return Response(
                    {'error': 'Use a date in YYYY-MM-DD form.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            parsed = timezone.localdate()
        week_start = parsed - timedelta(days=parsed.weekday())
        entries = self._period_entries(request.user, week_start)
        if not entries.exists():
            return Response(
                {'error': 'There are no time entries in that week.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        sheet = Timesheet.objects.filter(user=request.user, week_start=week_start).first()
        if sheet and sheet.status in (Timesheet.Status.SUBMITTED, Timesheet.Status.APPROVED):
            return Response(
                {'error': f'This week is already {sheet.status.lower()}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        total = sum(entry.duration_minutes or 0 for entry in entries)
        capacity_minutes = int(
            capacity_summary(request.user, week_start, week_start + timedelta(days=6))[
                'capacity_hours'
            ] * 60
        )
        if capacity_minutes and total > capacity_minutes:
            return Response(
                {'error': (
                    f'This week has {total / 60:g} hours. The work schedule and '
                    f'holidays allow {capacity_minutes / 60:g} hours.'
                )},
                status=status.HTTP_400_BAD_REQUEST,
            )

        created = sheet is None
        if created:
            sheet = Timesheet(user=request.user, week_start=week_start)
        was_rejected = sheet.status == Timesheet.Status.REJECTED
        sheet.status = Timesheet.Status.SUBMITTED
        sheet.submitted_at = timezone.now()
        sheet.reviewed_by = None
        sheet.reviewed_at = None
        sheet.rejection_reason = ''
        sheet.save()
        if was_rejected:
            entries.update(
                approval_status='PENDING', approved_by=None, approved_at=None,
                rejection_reason='',
            )
        return Response(
            self.get_serializer(sheet).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        from activity.models import AuditLog

        sheet = self.get_object()
        self._assert_reviewer(sheet)
        if sheet.status != Timesheet.Status.SUBMITTED:
            return Response(
                {'error': 'Only a submitted timesheet can be approved.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        now = timezone.now()
        sheet.status = Timesheet.Status.APPROVED
        sheet.reviewed_by = request.user
        sheet.reviewed_at = now
        sheet.rejection_reason = ''
        sheet.save()
        self._period_entries(sheet.user, sheet.week_start).update(
            approval_status='APPROVED', approved_by=request.user, approved_at=now,
            rejection_reason='',
        )
        AuditLog.objects.create(
            user=request.user, action='APPROVE_TIMESHEET', content_object=sheet,
            details={'week_start': str(sheet.week_start), 'user': sheet.user_id},
        )
        from automation.queue import fire_automation_trigger

        fire_automation_trigger(sheet, 'APPROVAL_GRANTED')
        return Response(self.get_serializer(sheet).data)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        from activity.models import AuditLog

        sheet = self.get_object()
        self._assert_reviewer(sheet)
        if sheet.status != Timesheet.Status.SUBMITTED:
            return Response(
                {'error': 'Only a submitted timesheet can be rejected.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        reason = str(request.data.get('reason', '') or '').strip()
        now = timezone.now()
        sheet.status = Timesheet.Status.REJECTED
        sheet.reviewed_by = request.user
        sheet.reviewed_at = now
        sheet.rejection_reason = reason
        sheet.save()
        self._period_entries(sheet.user, sheet.week_start).update(
            approval_status='REJECTED', approved_by=request.user, approved_at=now,
            rejection_reason=reason,
        )
        AuditLog.objects.create(
            user=request.user, action='REJECT_TIMESHEET', content_object=sheet,
            details={'week_start': str(sheet.week_start), 'user': sheet.user_id, 'reason': reason},
        )
        return Response(self.get_serializer(sheet).data)


class ResourceHolidayViewSet(viewsets.ModelViewSet):
    queryset = ResourceHoliday.objects.all()
    serializer_class = ResourceHolidaySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        """Holidays are personal; managers see their own company's people."""
        user = self.request.user
        if user.is_superuser:
            return ResourceHoliday.objects.all()
        if user_role_in(user, ('ADMIN', 'PROJECT_MANAGER', 'MANAGER')) and user.enterprise_id:
            return ResourceHoliday.objects.filter(user__enterprise_id=user.enterprise_id)
        return ResourceHoliday.objects.filter(user=user)

    def _assert_target_user(self, target):
        if target is None or target.pk == self.request.user.pk:
            return
        user = self.request.user
        allowed = user.is_superuser or (
            user_role_in(user, ('ADMIN', 'PROJECT_MANAGER', 'MANAGER'))
            and user.enterprise_id
            and target.enterprise_id == user.enterprise_id
        )
        if not allowed:
            raise PermissionDenied('You can only manage your own holiday records.')

    def perform_create(self, serializer):
        target = serializer.validated_data.get('user') or self.request.user
        self._assert_target_user(target)
        serializer.save(user=target)

    def perform_update(self, serializer):
        self._assert_target_user(serializer.validated_data.get('user'))
        serializer.save()
