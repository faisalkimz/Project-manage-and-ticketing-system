"""Weekly project trend signals built from real task and risk history."""
from datetime import timedelta

from django.utils import timezone

from projects.models import ProjectRisk, Task, TaskHistory, done_status_values


def _week_windows(now, weeks):
    """Return (start, end) for each of the last `weeks` weeks, oldest first."""
    windows = []
    for index in range(weeks):
        end = now - timedelta(weeks=weeks - 1 - index)
        start = end - timedelta(weeks=1)
        windows.append((start, end))
    return windows


def build_project_trend(project, weeks=4, now=None):
    """Count weekly task flow and open risk signals for one project."""
    now = now or timezone.now()
    done_statuses = list(done_status_values(project) or ['DONE'])
    tasks = Task.objects.filter(project=project, deleted_at__isnull=True)
    history = TaskHistory.objects.filter(task__project=project)

    buckets = []
    for start, end in _week_windows(now, weeks):
        created = tasks.filter(created_at__gte=start, created_at__lt=end).count()
        completed = (
            history.filter(
                changed_at__gte=start, changed_at__lt=end, status__in=done_statuses
            )
            .values('task_id')
            .distinct()
            .count()
        )
        buckets.append({
            'week_start': start.date().isoformat(),
            'created': created,
            'completed': completed,
        })

    created_total = sum(item['created'] for item in buckets)
    completed_total = sum(item['completed'] for item in buckets)
    overdue_now = (
        tasks.filter(due_date__lt=now).exclude(status__in=done_statuses).count()
    )
    due_soon = (
        tasks.filter(due_date__gte=now, due_date__lt=now + timedelta(days=7))
        .exclude(status__in=done_statuses)
        .count()
    )
    open_risks = list(
        ProjectRisk.objects.filter(project=project).exclude(status='CLOSED')
    )
    high_risks = sum(1 for risk in open_risks if risk.score >= 12)

    # Compare the last two weeks with the two weeks before them.
    half = max(1, weeks // 2)
    recent = buckets[-half:]
    earlier = buckets[:-half] if len(buckets) > half else []
    recent_completed = sum(item['completed'] for item in recent)
    earlier_completed = sum(item['completed'] for item in earlier)
    recent_created = sum(item['created'] for item in recent)
    earlier_created = sum(item['created'] for item in earlier)

    reasons = []
    if not created_total and not completed_total:
        direction = 'UNKNOWN'
        reasons.append('No task changes were recorded in the last 4 weeks.')
    elif recent_completed > recent_created and recent_completed >= earlier_completed:
        direction = 'IMPROVING'
        reasons.append(
            f'{recent_completed} task(s) completed against {recent_created} created '
            'in the last two weeks.'
        )
    elif recent_created > recent_completed and (
        recent_created > recent_completed or recent_created > earlier_created
    ):
        direction = 'WORSENING'
        reasons.append(
            f'{recent_created} task(s) created but only {recent_completed} completed '
            'in the last two weeks.'
        )
    elif recent_completed > earlier_completed:
        direction = 'IMPROVING'
        reasons.append(
            f'Completions rose from {earlier_completed} to {recent_completed} '
            'over the last two weeks.'
        )
    elif recent_completed < earlier_completed:
        direction = 'WORSENING'
        reasons.append(
            f'Completions fell from {earlier_completed} to {recent_completed} '
            'over the last two weeks.'
        )
    else:
        direction = 'STABLE'
        reasons.append('Task flow matched the previous weeks.')

    if overdue_now:
        reasons.append(f'{overdue_now} open task(s) are overdue now.')
    if due_soon:
        reasons.append(f'{due_soon} open task(s) are due in the next 7 days.')
    if high_risks:
        reasons.append(f'{high_risks} open risk(s) have a score of 12 or more.')

    summary = ' '.join(reasons[:2])
    return {
        'weeks': buckets,
        'created_last_4_weeks': created_total,
        'completed_last_4_weeks': completed_total,
        'direction': direction,
        'overdue_tasks': overdue_now,
        'due_soon_tasks': due_soon,
        'open_risks': len(open_risks),
        'high_risks': high_risks,
        'reasons': reasons,
        'summary': summary,
    }
