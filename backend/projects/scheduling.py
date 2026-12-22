"""Critical path calculation for project tasks."""
import datetime
import heapq
import math
from collections import defaultdict
from datetime import timedelta

from django.utils import timezone

from .models import Task, annotate_task_done


def _duration_days(task):
    """Planned duration in days.

    Use task start and due dates first, then estimated hours (8 hours = 1 day).
    A task with no dates or estimate takes 1 day.
    """
    if task.start_date and task.due_date:
        seconds = (task.due_date - task.start_date).total_seconds()
        if seconds > 0:
            return max(1, math.ceil(seconds / 86400))
    if task.estimated_hours and float(task.estimated_hours) > 0:
        return max(1, math.ceil(float(task.estimated_hours) / 8))
    return 1


def build_critical_path(project):
    """Build the critical path for the open tasks of one project.

    Done tasks (including custom done columns) and archived tasks are left
    out because their work is no longer part of the remaining plan.
    Dependencies that point outside this project are ignored.
    """
    base_qs = Task.objects.filter(
        project=project, is_archived=False,
    ).select_related('project')
    all_tasks = list(annotate_task_done(base_qs))
    open_tasks = [task for task in all_tasks if not task.is_done_status]
    task_by_id = {task.id: task for task in open_tasks}
    task_ids = set(task_by_id)

    prereqs = defaultdict(set)
    dependents = defaultdict(set)
    if task_ids:
        rows = Task.dependencies.through.objects.filter(
            from_task_id__in=task_ids,
            to_task_id__in=task_ids,
        ).values_list('from_task_id', 'to_task_id')
        for dependent_id, prerequisite_id in rows:
            if dependent_id == prerequisite_id:
                continue
            prereqs[dependent_id].add(prerequisite_id)
            dependents[prerequisite_id].add(dependent_id)

    # Kahn topological sort: prerequisites first, lowest id first on ties.
    indegree = {task_id: len(prereqs[task_id]) for task_id in task_ids}
    ready = [task_id for task_id, count in indegree.items() if count == 0]
    heapq.heapify(ready)
    order = []
    while ready:
        current = heapq.heappop(ready)
        order.append(current)
        for nxt in sorted(dependents[current]):
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                heapq.heappush(ready, nxt)
    has_cycles = len(order) != len(task_ids)
    if has_cycles:
        # Loops are refused on save. Keep the report usable if old data has one.
        order.extend(sorted(task_ids - set(order)))

    durations = {task_id: _duration_days(task_by_id[task_id]) for task_id in task_ids}

    earliest_start = {}
    earliest_finish = {}
    for task_id in order:
        earliest_start[task_id] = max(
            (earliest_finish[p] for p in prereqs[task_id] if p in earliest_finish),
            default=0,
        )
        earliest_finish[task_id] = earliest_start[task_id] + durations[task_id]

    total_duration = max(earliest_finish.values(), default=0)

    latest_start = {}
    latest_finish = {}
    for task_id in reversed(order):
        latest_finish[task_id] = min(
            (latest_start[s] for s in dependents[task_id] if s in latest_start),
            default=total_duration,
        )
        latest_start[task_id] = latest_finish[task_id] - durations[task_id]

    slack = {
        task_id: latest_start[task_id] - earliest_start[task_id]
        for task_id in task_ids
    }
    critical_ids = [task_id for task_id in order if slack[task_id] == 0]

    path_ids = []
    if earliest_finish:
        current = min(
            earliest_finish,
            key=lambda task_id: (-earliest_finish[task_id], task_id),
        )
        path_ids.append(current)
        while True:
            candidates = [
                p for p in prereqs[current]
                if p in task_ids
                and slack[p] == 0
                and earliest_finish[p] == earliest_start[current]
            ]
            if not candidates:
                break
            current = min(candidates, key=lambda task_id: (earliest_start[task_id], task_id))
            path_ids.append(current)
        path_ids.reverse()

    anchor = project.start_date
    if isinstance(anchor, datetime.datetime):
        anchor = anchor.date()
    if anchor is None:
        starts = [task.start_date.date() for task in open_tasks if task.start_date]
        anchor = min(starts) if starts else timezone.now().date()

    task_rows = []
    for task_id in order:
        task = task_by_id[task_id]
        start_day = earliest_start[task_id]
        finish_day = earliest_finish[task_id]
        task_rows.append({
            'id': task.id,
            'key': task.key,
            'title': task.title,
            'status': task.status,
            'priority': task.priority,
            'duration_days': durations[task_id],
            'dependencies': sorted(prereqs[task_id] & task_ids),
            'earliest_start_day': start_day,
            'earliest_finish_day': finish_day,
            'latest_start_day': latest_start[task_id],
            'latest_finish_day': latest_finish[task_id],
            'slack_days': slack[task_id],
            'is_critical': slack[task_id] == 0,
            'planned_start_date': (anchor + timedelta(days=start_day)).isoformat(),
            'planned_finish_date': (
                anchor + timedelta(days=max(finish_day - 1, start_day))
            ).isoformat(),
        })

    critical_path = [
        {
            'id': task_id,
            'key': task_by_id[task_id].key,
            'title': task_by_id[task_id].title,
            'duration_days': durations[task_id],
            'earliest_start_day': earliest_start[task_id],
            'earliest_finish_day': earliest_finish[task_id],
        }
        for task_id in path_ids
    ]
    critical_edges = [
        [path_ids[index], path_ids[index + 1]]
        for index in range(len(path_ids) - 1)
    ]

    return {
        'project': project.id,
        'project_name': project.name,
        'anchor_date': anchor.isoformat(),
        'total_duration_days': total_duration,
        'open_task_count': len(open_tasks),
        'has_cycles': has_cycles,
        'critical_path': critical_path,
        'critical_task_ids': critical_ids,
        'critical_edges': critical_edges,
        'tasks': task_rows,
    }
