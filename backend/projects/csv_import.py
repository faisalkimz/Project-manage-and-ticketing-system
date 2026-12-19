"""Create tasks from a CSV file.

CSV is the common export format of every tracker, so this importer accepts the
column names that Jira, Trello and Asana use (Summary, Card, Name) as well as
our own names. A row is checked before it is saved: a bad row is skipped and
reported, and the other rows still import.

The whole call runs in one transaction, so a file that is too large or has no
title column leaves no half-imported project behind.
"""
import csv
import io
from datetime import datetime, time as dt_time

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime

from .models import Task, TaskHistory, new_card_status, resolve_task_status

MAX_ROWS = 2000
MAX_REPORTED_ERRORS = 50
MAX_REPORTED_DUPLICATES = 100

HEADER_ALIASES = {
    'title': ('title', 'summary', 'name', 'task', 'card', 'issue'),
    'description': ('description', 'details', 'notes', 'body'),
    'status': ('status', 'state', 'column'),
    'priority': ('priority', 'severity'),
    'issue_type': ('issue type', 'type', 'issue_type', 'issue_type_name'),
    'due_date': ('due date', 'due_date', 'due', 'deadline'),
    'start_date': ('start date', 'start_date', 'start'),
    'assignee': ('assignee', 'assigned to', 'assigned_to', 'owner', 'assignee email'),
    'story_points': ('story points', 'story_points', 'points', 'estimate'),
}

STATUS_ALIASES = {
    'todo': 'TODO', 'to do': 'TODO', 'open': 'TODO', 'backlog': 'TODO', 'new': 'TODO',
    'in progress': 'IN_PROGRESS', 'doing': 'IN_PROGRESS', 'started': 'IN_PROGRESS',
    'review': 'REVIEW', 'in review': 'REVIEW', 'ready for review': 'REVIEW',
    'done': 'DONE', 'closed': 'DONE', 'complete': 'DONE', 'completed': 'DONE',
    'resolved': 'DONE',
}

PRIORITY_ALIASES = {
    'low': 'LOW', 'lowest': 'LOW', 'minor': 'LOW',
    'medium': 'MEDIUM', 'normal': 'MEDIUM', 'moderate': 'MEDIUM',
    'high': 'HIGH', 'major': 'HIGH',
    'critical': 'CRITICAL', 'urgent': 'CRITICAL', 'highest': 'CRITICAL', 'blocker': 'CRITICAL',
}

TYPE_ALIASES = {
    'epic': 'EPIC',
    'story': 'STORY', 'user story': 'STORY',
    'task': 'TASK', 'sub task': 'TASK', 'subtask': 'TASK',
    'bug': 'BUG', 'defect': 'BUG',
    'feature': 'FEATURE', 'feature request': 'FEATURE',
}


class CsvImportError(ValueError):
    """The file as a whole cannot be imported (wrong type, no title column)."""


def _fingerprint(title, description, due_date):
    """What makes two rows the same task.

    A title alone is not enough: two different tasks may share a title. So the
    title, the description and the due date must all match. Status, priority
    and assignee are left out, because people change those in the app after an
    import, and a re-import should still see the task as the same one.
    """
    return (
        ' '.join(title.casefold().split()),
        ' '.join((description or '').casefold().split()),
        due_date.date().isoformat() if due_date else '',
    )


def _norm(value):
    return ' '.join(
        str(value or '').strip().lower().replace('_', ' ').replace('-', ' ').split()
    )


def _header_map(fieldnames):
    """Map our field names to the actual column names in the file."""
    lookup = {}
    for canonical, aliases in HEADER_ALIASES.items():
        for alias in aliases:
            lookup[_norm(alias)] = canonical

    found = {}
    for column in fieldnames or []:
        if not column:
            continue
        canonical = lookup.get(_norm(column))
        if canonical and canonical not in found:
            found[canonical] = column
    return found


def _choice(value, aliases, label, allowed):
    key = _norm(value)
    if not key:
        return None
    if key in aliases:
        return aliases[key]
    if key.upper() in allowed:
        return key.upper()
    raise CsvImportError(f'"{value}" is not a valid {label} ({", ".join(sorted(allowed))})')


def _resolve_status(value, project):
    """Map a CSV status value onto a column of the project's board."""
    text = (value or '').strip()
    columns = list(project.custom_statuses.order_by('order', 'id').values_list('name', flat=True))

    if not text:
        return new_card_status(project)

    for column in columns:
        if column.casefold() == text.casefold():
            return column

    key = _norm(text)
    if key in STATUS_ALIASES:
        resolved = resolve_task_status(project, STATUS_ALIASES[key])
        if resolved:
            return resolved
        return new_card_status(project)

    if text.upper() in Task.Status.values:
        resolved = resolve_task_status(project, text.upper())
        if resolved:
            return resolved
        return new_card_status(project)

    raise CsvImportError(
        f'"{value}" is not a valid status ({", ".join(sorted(set(columns) or set(Task.Status.values)))})'
    )


def _parse_when(value):
    text = (value or '').strip()
    if not text:
        return None
    parsed = parse_datetime(text)
    if parsed is None:
        day = parse_date(text)
        if day is None:
            raise CsvImportError(f'"{text}" is not a date (use YYYY-MM-DD)')
        parsed = datetime.combine(day, dt_time.min)
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed


def _parse_points(value):
    text = (value or '').strip()
    if not text:
        return 0
    try:
        points = int(float(text))
    except (TypeError, ValueError, OverflowError):
        raise CsvImportError(f'"{text}" is not a whole number of story points')
    if points < 0:
        raise CsvImportError('story points cannot be negative')
    return points


def _resolve_assignee(value, actor):
    """Find the user by email or username, inside the caller's own company."""
    from users.models import User

    text = (value or '').strip()
    if not text:
        return None

    users = User.objects.filter(
        Q(email__iexact=text) | Q(username__iexact=text), is_active=True,
    )
    if not actor.is_superuser:
        if actor.enterprise_id:
            users = users.filter(enterprise_id=actor.enterprise_id)
        else:
            users = users.filter(
                Q(id=actor.id) | Q(teams__in=actor.teams.all())
            ).distinct()
    user = users.first()
    if user is None:
        raise CsvImportError(f'assignee "{text}" is not an active user in your company')
    return user


@transaction.atomic
def import_tasks_from_rows(project, headers, rows, actor, source='CSV'):
    """Import ``(row_number, row)`` records into ``project``.

    CSV and Excel both call this function, so both formats share the same
    validation, status mapping, duplicate check and error reporting.
    """
    columns = _header_map(headers)
    if 'title' not in columns:
        raise CsvImportError(
            f'The {source} needs a title column. Name it title, summary, name or task.'
        )

    def value_of(row, field):
        column = columns.get(field)
        if not column:
            return ''
        raw = row.get(column)
        return '' if raw is None else str(raw).strip()

    statuses = {choice.value for choice in Task.Status}
    priorities = {choice.value for choice in Task.Priority}
    types = {choice.value for choice in Task.IssueType}

    # Rows that describe a task already in the project are not imported again,
    # so importing the same export twice does not double the backlog.
    existing_tasks = {
        _fingerprint(title, description, due_date)
        for title, description, due_date in Task.objects.filter(
            project=project,
        ).values_list('title', 'description', 'due_date')
    }

    imported = 0
    duplicate_rows = []
    skipped = 0
    errors = []

    for row_number, row in rows:
        title = value_of(row, 'title')
        try:
            if not title:
                raise CsvImportError('title is empty')
            if len(title) > 255:
                raise CsvImportError('title is longer than 255 characters')

            description = value_of(row, 'description')
            due_date = _parse_when(value_of(row, 'due_date'))
            fingerprint = _fingerprint(title, description, due_date)
            if fingerprint in existing_tasks:
                duplicate_rows.append({'row': row_number, 'title': title})
                skipped += 1
                continue

            task = Task.objects.create(
                project=project,
                title=title,
                description=description,
                status=_resolve_status(value_of(row, 'status'), project),
                priority=_choice(value_of(row, 'priority'), PRIORITY_ALIASES, 'priority', priorities) or Task.Priority.MEDIUM,
                issue_type=_choice(value_of(row, 'issue_type'), TYPE_ALIASES, 'issue type', types) or Task.IssueType.TASK,
                due_date=due_date,
                start_date=_parse_when(value_of(row, 'start_date')),
                assigned_to=_resolve_assignee(value_of(row, 'assignee'), actor),
                story_points=_parse_points(value_of(row, 'story_points')),
            )
        except CsvImportError as exc:
            skipped += 1
            errors.append(f'row {row_number}: {exc}')
            continue

        TaskHistory.objects.create(
            task=task,
            status=task.status,
            story_points=task.story_points,
            changed_by=actor,
        )
        existing_tasks.add(fingerprint)
        imported += 1

    return {
        'project': project.id,
        'imported': imported,
        'duplicate_count': len(duplicate_rows),
        'duplicates': duplicate_rows[:MAX_REPORTED_DUPLICATES],
        'skipped': skipped,
        'error_count': len(errors),
        'errors': errors[:MAX_REPORTED_ERRORS],
    }


@transaction.atomic
def import_tasks_from_csv(project, upload, actor):
    """Import the rows of ``upload`` into ``project``. Return a summary dict."""
    if not (getattr(upload, 'name', '') or '').lower().endswith('.csv'):
        raise CsvImportError('Upload a .csv file.')

    raw = upload.read()
    if not raw.strip():
        raise CsvImportError('The CSV file is empty.')

    text = raw.decode('utf-8-sig', errors='replace')
    reader = csv.DictReader(io.StringIO(text, newline=''))
    headers = reader.fieldnames or []
    rows = list(enumerate(reader, start=2))
    if len(rows) > MAX_ROWS:
        raise CsvImportError(f'The file has more than {MAX_ROWS} rows. Split it.')
    return import_tasks_from_rows(project, headers, rows, actor, source='CSV')
