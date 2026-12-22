"""Project baseline snapshots and schedule comparison."""
from datetime import datetime

from .models import BaselineTask, ProjectBaseline, Task


def _as_date(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    return value


def _iso(value):
    if value is None:
        return None
    if hasattr(value, 'isoformat'):
        return value.isoformat()
    return value


def _date_diff(current, baseline):
    current_date = _as_date(current)
    baseline_date = _as_date(baseline)
    if current_date is None or baseline_date is None:
        return None
    return (current_date - baseline_date).days


def _hours(value):
    return float(value) if value is not None else None


def baseline_summary(baseline):
    return {
        'id': baseline.id,
        'project': baseline.project_id,
        'name': baseline.name,
        'note': baseline.note,
        'project_start_date': _iso(baseline.project_start_date),
        'project_end_date': _iso(baseline.project_end_date),
        'created_at': _iso(baseline.created_at),
        'created_by': {
            'id': baseline.created_by_id,
            'username': baseline.created_by.username if baseline.created_by_id else None,
        },
        'task_count': baseline.tasks.count(),
    }


def create_baseline(project, user, name, note=''):
    baseline = ProjectBaseline.objects.create(
        project=project,
        name=name,
        note=note,
        project_start_date=project.start_date,
        project_end_date=project.end_date,
        created_by=user,
    )
    tasks = Task.objects.filter(
        project=project, is_archived=False,
    ).order_by('id')
    BaselineTask.objects.bulk_create([
        BaselineTask(
            baseline=baseline,
            task=task,
            task_key=task.key or '',
            title=task.title,
            start_date=task.start_date,
            due_date=task.due_date,
            status=task.status,
            estimated_hours=task.estimated_hours,
        )
        for task in tasks
    ])
    return baseline


def _task_snapshot(task):
    return {
        'start_date': _iso(task.start_date),
        'due_date': _iso(task.due_date),
        'status': task.status,
        'estimated_hours': _hours(task.estimated_hours),
    }


def _baseline_task_snapshot(row):
    return {
        'start_date': _iso(row.start_date),
        'due_date': _iso(row.due_date),
        'status': row.status,
        'estimated_hours': _hours(row.estimated_hours),
    }


def _schedule_changed(task, row):
    return (
        _as_date(task.start_date) != _as_date(row.start_date)
        or _as_date(task.due_date) != _as_date(row.due_date)
        or _hours(task.estimated_hours) != _hours(row.estimated_hours)
    )


def _latest_due(tasks, rows=None):
    dates = []
    for task in tasks:
        if task.due_date:
            dates.append(_as_date(task.due_date))
    if rows is not None:
        for row in rows:
            if row.due_date:
                dates.append(_as_date(row.due_date))
    return max(dates) if dates else None


def compare_baseline(project, baseline):
    baseline_rows = list(baseline.tasks.all().order_by('id'))
    current_tasks = list(
        Task.objects.filter(
            project=project, is_archived=False,
        ).order_by('id')
    )
    current_by_id = {task.id: task for task in current_tasks}
    baseline_ids = set()

    rows = []
    added = removed = changed = unchanged = 0
    delayed = early = 0

    for saved in baseline_rows:
        if saved.task_id:
            baseline_ids.add(saved.task_id)
        task = current_by_id.get(saved.task_id) if saved.task_id else None
        if task is None:
            change = 'REMOVED'
            removed += 1
            current_snapshot = None
            title = saved.title
            task_key = saved.task_key
            task_id = None
        else:
            schedule_changed = _schedule_changed(task, saved)
            change = 'CHANGED' if schedule_changed else 'UNCHANGED'
            if schedule_changed:
                changed += 1
            else:
                unchanged += 1
            current_snapshot = _task_snapshot(task)
            title = task.title
            task_key = task.key or saved.task_key
            task_id = task.id

        start_variance = _date_diff(
            task.start_date if task else None, saved.start_date,
        )
        due_variance = _date_diff(
            task.due_date if task else None, saved.due_date,
        )
        if due_variance is not None:
            if due_variance > 0:
                delayed += 1
            elif due_variance < 0:
                early += 1

        rows.append({
            'task_id': task_id,
            'task_key': task_key,
            'title': title,
            'change': change,
            'baseline': _baseline_task_snapshot(saved),
            'current': current_snapshot,
            'start_variance_days': start_variance,
            'due_variance_days': due_variance,
        })

    for task in current_tasks:
        if task.id in baseline_ids:
            continue
        added += 1
        rows.append({
            'task_id': task.id,
            'task_key': task.key,
            'title': task.title,
            'change': 'ADDED',
            'baseline': None,
            'current': _task_snapshot(task),
            'start_variance_days': None,
            'due_variance_days': None,
        })

    severity = {'CHANGED': 0, 'ADDED': 1, 'REMOVED': 2, 'UNCHANGED': 3}
    rows.sort(key=lambda row: (
        severity.get(row['change'], 9),
        row['task_key'] or '',
        row['title'],
    ))

    baseline_latest_due = _latest_due([], baseline_rows)
    current_latest_due = _latest_due(current_tasks)
    project_dates = {
        'baseline_start_date': _iso(baseline.project_start_date),
        'baseline_end_date': _iso(baseline.project_end_date),
        'current_start_date': _iso(project.start_date),
        'current_end_date': _iso(project.end_date),
        'start_variance_days': _date_diff(
            project.start_date, baseline.project_start_date,
        ),
        'finish_variance_days': _date_diff(
            project.end_date, baseline.project_end_date,
        ),
    }
    payload = baseline_summary(baseline)
    payload.update({
        'project_dates': project_dates,
        'summary': {
            'baseline_task_count': len(baseline_rows),
            'current_task_count': len(current_tasks),
            'added_tasks': added,
            'removed_tasks': removed,
            'changed_tasks': changed,
            'unchanged_tasks': unchanged,
            'delayed_tasks': delayed,
            'early_tasks': early,
            'finish_variance_days': _date_diff(
                current_latest_due, baseline_latest_due,
            ),
        },
        'tasks': rows,
    })
    return payload
