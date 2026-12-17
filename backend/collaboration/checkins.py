"""Create automatic check-in requests for active schedules."""
from datetime import timedelta

from django.contrib.contenttypes.models import ContentType
from django.utils import timezone


def period_start(schedule, today=None):
    """The first day of the period the schedule covers."""
    from .models import CheckInSchedule

    today = today or timezone.localdate()
    if schedule.frequency == CheckInSchedule.Frequency.WEEKLY:
        return today - timedelta(days=today.weekday())
    return today


def generate_check_ins(schedule, today=None):
    """Create one pending check-in per active project member for the period.

    Calling this again in the same day or week creates nothing new, because
    the period already has check-ins for the schedule.
    """
    from .models import CheckIn, Notification

    due_date = period_start(schedule, today)
    if schedule.check_ins.filter(due_date=due_date).exists():
        return []
    project = schedule.project
    if project is None or project.is_archived:
        return []

    created = []
    content_type = ContentType.objects.get_for_model(CheckIn)
    members = project.members.filter(is_active=True).order_by('id')
    for member in members:
        check_in = CheckIn.objects.create(
            schedule=schedule,
            project=project,
            user=member,
            question=schedule.question or schedule.title,
            due_date=due_date,
        )
        created.append(check_in)
        Notification.objects.create(
            user=member,
            actor=schedule.created_by,
            verb='sent you a check-in',
            content_type=content_type,
            object_id=check_in.id,
            description=check_in.question,
        )
    if created:
        schedule.last_run_at = timezone.now()
        schedule.save(update_fields=['last_run_at'])
    return created
