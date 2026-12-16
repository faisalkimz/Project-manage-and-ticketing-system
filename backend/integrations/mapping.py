"""Small mapping helpers shared by repository sync and board imports."""
from datetime import datetime, time as dt_time

from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime

from projects.models import Task


def _label_names(labels):
    names = []
    if not isinstance(labels, (list, tuple)):
        return names
    for label in labels:
        if isinstance(label, dict):
            name = label.get('name') or label.get('title') or ''
        else:
            name = str(label or '')
        name = str(name).strip()
        if name:
            names.append(name)
    return names


def priority_from_labels(labels):
    text = ' '.join(_label_names(labels)).lower()
    if any(word in text for word in ('critical', 'blocker', 'p0', 'highest')):
        return Task.Priority.CRITICAL
    if any(word in text for word in ('high', 'urgent', 'major', 'p1')):
        return Task.Priority.HIGH
    if any(word in text for word in ('low', 'minor', 'lowest', 'p3')):
        return Task.Priority.LOW
    return Task.Priority.MEDIUM


def issue_type_from_labels(labels):
    text = ' '.join(_label_names(labels)).lower()
    if any(word in text for word in ('bug', 'defect', 'error', 'regression')):
        return Task.IssueType.BUG
    if any(word in text for word in ('feature', 'enhancement', 'new')):
        return Task.IssueType.FEATURE
    if any(word in text for word in ('epic',)):
        return Task.IssueType.EPIC
    if any(word in text for word in ('story', 'user story')):
        return Task.IssueType.STORY
    return Task.IssueType.TASK


def parse_due_value(value):
    """Turn a provider date string into an aware datetime, or return None."""
    if not value:
        return None
    if isinstance(value, datetime):
        parsed = value
    else:
        text = str(value).strip()
        if not text:
            return None
        parsed = parse_datetime(text)
        if parsed is None:
            day = parse_date(text)
            if day is None:
                return None
            parsed = datetime.combine(day, dt_time.min)
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed
