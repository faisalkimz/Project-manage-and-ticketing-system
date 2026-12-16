"""Import tasks from a Jira CSV export or a Trello board JSON export."""
import json

from django.db import transaction
from django.utils import timezone

from projects.csv_import import CsvImportError, import_tasks_from_csv
from projects.models import (
    ProjectStatus, Tag, Task, TaskHistory, new_card_status, resolve_task_status,
)

from .mapping import issue_type_from_labels, parse_due_value, priority_from_labels

MAX_IMPORT_ROWS = 2000
MAX_JSON_BYTES = 5 * 1024 * 1024
STATUS_CATEGORIES = {
    'TODO': 'TODO',
    'IN_PROGRESS': 'IN_PROGRESS',
    'REVIEW': 'REVIEW',
    'DONE': 'DONE',
}


class ImportValidationError(ValueError):
    """The uploaded file cannot be imported."""


def _fingerprint(title, description, due_date):
    return (
        ' '.join(title.casefold().split()),
        ' '.join((description or '').casefold().split()),
        due_date.date().isoformat() if due_date else '',
    )


def _guess_category(name, closed=False):
    text = (name or '').lower()
    if closed or any(word in text for word in (
        'done', 'complete', 'completed', 'closed', 'shipped', 'finished', 'resolved',
    )):
        return ProjectStatus.Category.DONE
    if any(word in text for word in ('review', 'qa', 'test', 'verify')):
        return ProjectStatus.Category.REVIEW
    if any(word in text for word in ('progress', 'doing', 'started', 'active', 'dev')):
        return ProjectStatus.Category.IN_PROGRESS
    return ProjectStatus.Category.TODO


def _viewer_status(project, list_name, list_closed, cache):
    key = (list_name or '').strip()
    if not key:
        return new_card_status(project)
    lower = key.casefold()
    if lower in cache:
        return cache[lower]

    existing = project.custom_statuses.filter(name__iexact=key).first()
    if existing is not None:
        cache[lower] = existing.name
        return existing.name

    category = _guess_category(key, list_closed)
    if project.custom_statuses.exists():
        same_kind = project.custom_statuses.filter(category=category).order_by('order', 'id').first()
        if same_kind is not None:
            cache[lower] = same_kind.name
            return same_kind.name
        resolved = resolve_task_status(project, key)
        if resolved:
            cache[lower] = resolved
            return resolved
        return new_card_status(project)

    resolved = resolve_task_status(project, key)
    if resolved:
        cache[lower] = resolved
        return resolved
    built_in = resolve_task_status(project, STATUS_CATEGORIES[category])
    if built_in:
        cache[lower] = built_in
        return built_in
    return new_card_status(project)


def _task_tags(project, actor, labels):
    names = []
    for label in labels or []:
        if not isinstance(label, dict):
            continue
        name = str(label.get('name') or '').strip()
        if name:
            names.append(name[:50])
    if not names:
        return []
    tenant = getattr(actor, 'enterprise_id', None)
    if not tenant and project.team_id:
        tenant = getattr(project.team, 'enterprise_id', None)
    if not tenant:
        return []
    tags = []
    for name in names:
        existing = Tag.objects.filter(enterprise_id=tenant, name__iexact=name).first()
        if existing is None:
            existing = Tag.objects.create(enterprise_id=tenant, name=name)
        tags.append(existing)
    return tags


@transaction.atomic
def import_trello_board(project, upload, actor):
    """Import the cards of a Trello board JSON export into ``project``."""
    name = getattr(upload, 'name', '') or ''
    if not name.lower().endswith('.json'):
        raise ImportValidationError('Upload a Trello board .json export.')
    raw = upload.read(MAX_JSON_BYTES + 1)
    if len(raw) > MAX_JSON_BYTES:
        raise ImportValidationError('The Trello export is larger than 5 MB.')
    try:
        data = json.loads(raw.decode('utf-8-sig'))
    except (UnicodeDecodeError, ValueError):
        raise ImportValidationError('The file is not valid JSON.')
    if not isinstance(data, dict) or not isinstance(data.get('cards'), list):
        raise ImportValidationError('This JSON is not a Trello board export (no cards list).')
    cards = data['cards']
    if len(cards) > MAX_IMPORT_ROWS:
        raise ImportValidationError(
            f'The board has more than {MAX_IMPORT_ROWS} cards. Split it.'
        )

    lists = {
        row.get('id'): row for row in (data.get('lists') or [])
        if isinstance(row, dict)
    }
    labels_by_id = {
        row.get('id'): row for row in (data.get('labels') or [])
        if isinstance(row, dict)
    }
    status_cache = {}
    existing_tasks = {
        _fingerprint(title, description, due_date)
        for title, description, due_date in Task.objects.filter(project=project)
        .values_list('title', 'description', 'due_date')
    }

    imported = 0
    skipped = 0
    duplicates = []
    errors = []

    for index, card in enumerate(cards, start=1):
        if not isinstance(card, dict):
            skipped += 1
            errors.append(f'card {index}: not an object')
            continue
        title = str(card.get('name') or '').strip()
        if not title:
            skipped += 1
            errors.append(f'card {index}: title is empty')
            continue
        description = str(card.get('desc') or '')
        due_date = parse_due_value(card.get('due'))
        fingerprint = _fingerprint(title, description, due_date)
        if fingerprint in existing_tasks:
            skipped += 1
            duplicates.append({'row': index, 'title': title[:255]})
            continue

        trello_list = lists.get(card.get('idList')) or {}
        list_name = trello_list.get('name') or ''
        list_closed = bool(trello_list.get('closed')) or bool(card.get('closed'))
        status = _viewer_status(project, list_name, list_closed, status_cache)

        card_labels = []
        for label_id in card.get('idLabels') or []:
            label = labels_by_id.get(label_id)
            if isinstance(label, dict):
                card_labels.append(label)
        task = Task.objects.create(
            project=project,
            title=title[:255],
            description=description,
            status=status,
            priority=priority_from_labels(card_labels),
            issue_type=issue_type_from_labels(card_labels),
            due_date=due_date,
        )
        tags = _task_tags(project, actor, card_labels)
        if tags:
            task.tags.set(tags)
        TaskHistory.objects.create(
            task=task, status=task.status, story_points=task.story_points,
            changed_by=actor,
        )
        existing_tasks.add(fingerprint)
        imported += 1

    return {
        'project': project.id,
        'provider': 'TRELLO',
        'imported': imported,
        'duplicate_count': len(duplicates),
        'duplicates': duplicates[:100],
        'skipped': skipped,
        'error_count': len(errors),
        'errors': errors[:50],
    }


def import_jira_csv(project, upload, actor):
    """Import a Jira CSV export through the shared CSV task importer."""
    try:
        summary = import_tasks_from_csv(project, upload, actor)
    except CsvImportError as exc:
        raise ImportValidationError(str(exc))
    summary['provider'] = 'JIRA'
    return summary
