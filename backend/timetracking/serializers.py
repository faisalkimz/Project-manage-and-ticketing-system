from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers
from .models import TimeEntry, WorkSchedule, ResourceHoliday, Timesheet
from users.serializers import UserSerializer
from projects.serializers import TaskSerializer, ProjectSerializer

class TimeEntrySerializer(serializers.ModelSerializer):
    user_details = UserSerializer(source='user', read_only=True)
    task_details = TaskSerializer(source='task', read_only=True)
    project_details = ProjectSerializer(source='project', read_only=True)
    
    class Meta:
        model = TimeEntry
        fields = '__all__'
        read_only_fields = ['user', 'is_running']

    def validate_hourly_rate(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError('Hourly rate cannot be negative.')
        return value

    def validate(self, attrs):
        """Refuse time that overlaps another entry or goes past the daily capacity."""
        instance = self.instance
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user is None or not user.is_authenticated:
            return attrs

        def value(field):
            if field in attrs:
                return attrs[field]
            return getattr(instance, field, None) if instance is not None else None

        start = value('start_time')
        end = value('end_time')
        duration = value('duration_minutes') or 0
        is_running = value('is_running')
        if start is None:
            return attrs
        if not is_running and end is None and duration:
            end = start + timedelta(minutes=duration)
        if end is not None and end <= start:
            raise serializers.ValidationError({'end_time': 'End time must be after start time.'})
        if is_running or end is None:
            return attrs

        others = TimeEntry.objects.filter(
            user=user,
            start_time__isnull=False,
            start_time__gte=start - timedelta(days=1),
            start_time__lte=end + timedelta(days=1),
        ).exclude(is_running=True)
        if instance is not None:
            others = others.exclude(pk=instance.pk)
        day_minutes = 0
        day = timezone.localtime(start).date()
        for other in others:
            other_end = other.end_time or (
                other.start_time + timedelta(minutes=other.duration_minutes or 0)
            )
            if other_end <= other.start_time:
                continue
            if start < other_end and other.start_time < end:
                raise serializers.ValidationError(
                    {'start_time': 'This entry overlaps another time entry.'}
                )
            if timezone.localtime(other.start_time).date() == day:
                day_minutes += other.duration_minutes or 0

        schedule = WorkSchedule.objects.filter(user=user).first()
        daily_capacity_hours = float(schedule.daily_capacity_hours) if schedule else 8.0
        new_minutes = max(1, int((end - start).total_seconds() / 60)) if not duration else duration
        if daily_capacity_hours > 0 and day_minutes + new_minutes > daily_capacity_hours * 60:
            raise serializers.ValidationError(
                {'duration_minutes': (
                    f'This entry would put {day} above the daily capacity of '
                    f'{daily_capacity_hours:g} hours.'
                )}
            )
        return attrs

class ResourceHolidaySerializer(serializers.ModelSerializer):
    user_details = UserSerializer(source='user', read_only=True)
    
    class Meta:
        model = ResourceHoliday
        fields = '__all__'

class WorkScheduleSerializer(serializers.ModelSerializer):
    user_details = UserSerializer(source='user', read_only=True)
    
    class Meta:
        model = WorkSchedule
        fields = '__all__'


class TimesheetSerializer(serializers.ModelSerializer):
    user_details = UserSerializer(source='user', read_only=True)
    reviewed_by_details = UserSerializer(source='reviewed_by', read_only=True)
    week_end = serializers.DateField(read_only=True)
    total_minutes = serializers.SerializerMethodField()
    entry_count = serializers.SerializerMethodField()
    can_decide = serializers.SerializerMethodField()

    class Meta:
        model = Timesheet
        fields = [
            'id', 'user', 'user_details', 'week_start', 'week_end', 'status',
            'total_minutes', 'entry_count', 'submitted_at', 'reviewed_by',
            'reviewed_by_details', 'reviewed_at', 'rejection_reason',
            'can_decide', 'created_at', 'updated_at',
        ]
        read_only_fields = fields

    def _entries(self, obj):
        from .models import TimeEntry

        end = obj.week_start + timedelta(days=6)
        return TimeEntry.objects.filter(
            user_id=obj.user_id, start_time__date__range=(obj.week_start, end), is_running=False,
        )


    def get_total_minutes(self, obj):
        return sum(entry.duration_minutes or 0 for entry in self._entries(obj))

    def get_entry_count(self, obj):
        return self._entries(obj).count()

    def get_can_decide(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return False
        if user.pk == obj.user_id:
            return False
        if user.is_superuser:
            return True
        from users.utils import user_role_in

        return bool(
            user_role_in(user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))
            and user.enterprise_id
            and obj.user.enterprise_id == user.enterprise_id
        )
