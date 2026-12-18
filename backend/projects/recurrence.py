"""Schedule recurring tasks and create their next card.

A recurring task stores ``next_recurrence``: the due date of the next card in
its series. The scheduler creates that card when the date arrives, even if
nobody marked the current card DONE. Marking a recurring card DONE creates the
next card at once. In both cases the new card carries the recurrence, and the
old card stops recurring.
"""
from datetime import date, datetime, time, timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

RECURRENCE_STEPS = {
    'DAILY': timedelta(days=1),
    'WEEKLY': timedelta(weeks=1),
    'MONTHLY': timedelta(days=30),
}
# Bound the catch-up loop for a series that fell far behind.
MAX_CATCH_UP_STEPS = 10000


def normalize_rule(rule):
    """Return the stored rule name, or None when the rule is not valid."""
    if not rule:
        return None
    rule = str(rule).strip().upper()
    if rule in RECURRENCE_STEPS:
        return rule
    return None


def as_aware(value):
    """Return a date or datetime as an aware datetime, or None."""
    if value is None:
        return None
    tz = timezone.get_current_timezone()
    if isinstance(value, datetime):
        if timezone.is_naive(value):
            return timezone.make_aware(value, tz)
        return value
    if isinstance(value, date):
        return timezone.make_aware(datetime.combine(value, time.min), tz)
    return None


def next_recurrence_for(rule, due_date=None, fallback=None):
    """The due date of the next card: this due date plus one step."""
    rule = normalize_rule(rule)
    if not rule:
        return None
    anchor = as_aware(due_date) or as_aware(fallback) or timezone.now()
    return anchor + RECURRENCE_STEPS[rule]


def apply_schedule(task):
    """Set ``next_recurrence`` from the rule and due date, before a save."""
    if not task.is_recurring:
        task.next_recurrence = None
        return
    rule = normalize_rule(task.recurrence_rule)
    if not rule:
        task.is_recurring = False
        task.next_recurrence = None
        return
    task.recurrence_rule = rule
    task.next_recurrence = next_recurrence_for(
        rule, task.due_date, task.created_at,
    )


def create_follow_up(task, now=None):
    """Create the next card in the series and stop the old card recurring.

    The new card takes the next due date after ``now``, so a series that fell
    behind does not create a chain of overdue cards in one run.
    """
    from .models import Task, new_card_status

    rule = normalize_rule(task.recurrence_rule)
    if not rule:
        task.is_recurring = False
        task.next_recurrence = None
        task.save()
        return None

    now = now or timezone.now()
    step = RECURRENCE_STEPS[rule]
    new_due = as_aware(task.due_date)
    if new_due is not None:
        new_due = new_due + step
        for _ in range(MAX_CATCH_UP_STEPS):
            if new_due > now:
                break
            new_due += step

    new_task = Task.objects.create(
        project=task.project,
        title=task.title,
        description=task.description,
        status=new_card_status(task.project),
        priority=task.priority,
        issue_type=task.issue_type,
        story_points=task.story_points,
        due_date=new_due,
        is_recurring=True,
        recurrence_rule=rule,
        assigned_to=task.assigned_to,
        milestone=task.milestone,
    )

    task.is_recurring = False
    task.recurrence_rule = rule
    task.save()
    return new_task


def process_due_recurring_tasks(now=None):
    """Create the next card for each recurring task that is due.

    Returns the number of new cards. Each task keeps its own project, so one
    company's task never creates a card in another company's project.
    """
    from .models import Task

    now = now or timezone.now()
    due_ids = list(
        Task.objects.filter(
            is_recurring=True,
            is_archived=False,
            project__is_archived=False,
        )
        .filter(Q(next_recurrence__lte=now) | Q(next_recurrence__isnull=True))
        .values_list('id', flat=True)
    )

    created = 0
    for task_id in due_ids:
        with transaction.atomic():
            task = (
                Task.objects.select_for_update()
                .select_related('project')
                .filter(pk=task_id)
                .first()
            )
            if task is None or not task.is_recurring or task.is_archived:
                continue
            if task.next_recurrence is None:
                # A recurring row from before the schedule existed: set its
                # date first. Create the card now when that date has passed.
                apply_schedule(task)
                if task.next_recurrence is None:
                    task.save()
                    continue
                if task.next_recurrence > now:
                    task.save()
                    continue
            elif task.next_recurrence > now:
                continue
            if create_follow_up(task, now) is not None:
                created += 1
    return created
