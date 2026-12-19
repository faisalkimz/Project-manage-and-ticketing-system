"""Push a user's open tasks with due dates to their Google or Outlook calendar.

Each task gets one calendar event, linked through ``CalendarEventLink``. A
second sync updates the same event instead of making a duplicate. Tasks that
are done, archived, no longer assigned or due outside the sync window have
their event removed. One failed event does not stop the rest of the sync.
"""
from datetime import timedelta, timezone as dt_timezone
from urllib.parse import quote

import requests
from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from projects.access import projects_for
from projects.models import Task, annotate_task_done

from .models import CalendarConnection, CalendarEventLink

REQUEST_TIMEOUT = 15
EVENT_LENGTH = timedelta(minutes=30)
GOOGLE_API = 'https://www.googleapis.com/calendar/v3'
GRAPH_API = 'https://graph.microsoft.com/v1.0'
TOKEN_URLS = {
    CalendarConnection.Provider.GOOGLE: 'https://oauth2.googleapis.com/token',
    CalendarConnection.Provider.OUTLOOK: (
        'https://login.microsoftonline.com/common/oauth2/v2.0/token'
    ),
}


class CalendarSyncError(Exception):
    """The calendar could not be reached, or refused the token."""


def _credentials(connection):
    if connection.provider == CalendarConnection.Provider.GOOGLE:
        return (
            getattr(settings, 'GOOGLE_CLIENT_ID', ''),
            getattr(settings, 'GOOGLE_CLIENT_SECRET', ''),
        )
    return (
        getattr(settings, 'MICROSOFT_CLIENT_ID', ''),
        getattr(settings, 'MICROSOFT_CLIENT_SECRET', ''),
    )


def _error_message(response):
    try:
        body = response.json()
        if isinstance(body, dict):
            error = body.get('error')
            if isinstance(error, dict):
                return str(error.get('message') or error)[:300]
            return str(
                error or body.get('message')
                or body.get('error_description') or response.text[:300]
            )
    except ValueError:
        pass
    return getattr(response, 'text', '')[:300]


def _fresh_access_token(connection):
    """Return a usable access token, renewing it with the refresh token."""
    now = timezone.now()
    expires_at = connection.token_expires_at
    if expires_at is None or expires_at > now + timedelta(seconds=60):
        return connection.access_token
    if not connection.refresh_token:
        raise CalendarSyncError(
            'The calendar token expired. Add a new access token to reconnect.'
        )
    client_id, client_secret = _credentials(connection)
    if not client_id or not client_secret:
        raise CalendarSyncError(
            'The calendar token expired, and the OAuth client is not configured.'
        )
    data = {
        'grant_type': 'refresh_token',
        'client_id': client_id,
        'client_secret': client_secret,
        'refresh_token': connection.refresh_token,
    }
    if connection.provider == CalendarConnection.Provider.OUTLOOK:
        data['scope'] = 'https://graph.microsoft.com/.default offline_access'
    try:
        response = requests.request(
            'POST', TOKEN_URLS[connection.provider], data=data,
            timeout=REQUEST_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise CalendarSyncError(f'Could not renew the calendar token: {exc}')
    if response.status_code >= 400:
        raise CalendarSyncError(
            f'Could not renew the calendar token: HTTP {response.status_code} '
            f'{_error_message(response)}'
        )
    try:
        body = response.json()
    except ValueError:
        body = {}
    token = body.get('access_token') if isinstance(body, dict) else None
    if not token:
        raise CalendarSyncError('The token service returned no access token.')
    connection.access_token = token
    if body.get('refresh_token'):
        connection.refresh_token = body['refresh_token']
    expires_in = body.get('expires_in')
    if expires_in:
        try:
            connection.token_expires_at = now + timedelta(seconds=int(expires_in))
        except (TypeError, ValueError):
            pass
    else:
        connection.token_expires_at = None
    connection.save(update_fields=[
        'access_token', 'refresh_token', 'token_expires_at', 'updated_at',
    ])
    return token


def _request(method, url, connection, payload=None):
    token = _fresh_access_token(connection)
    headers = {'Authorization': f'Bearer {token}'}
    try:
        return requests.request(
            method, url, headers=headers, json=payload, timeout=REQUEST_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise CalendarSyncError(f'Could not reach the calendar: {exc}')


def _events_url(connection):
    if connection.provider == CalendarConnection.Provider.GOOGLE:
        calendar_id = quote(connection.calendar_id or 'primary', safe='@.')
        return f'{GOOGLE_API}/calendars/{calendar_id}/events'
    calendar_id = connection.calendar_id
    if calendar_id and calendar_id != 'primary':
        return f'{GRAPH_API}/me/calendars/{quote(calendar_id, safe="")}/events'
    return f'{GRAPH_API}/me/events'


def _event_payload(connection, task):
    due = task.due_date
    if timezone.is_naive(due):
        due = timezone.make_aware(due, dt_timezone.utc)
    start = due.astimezone(dt_timezone.utc)
    end = start + EVENT_LENGTH
    description = f'{task.project.name}\n{task.description or ""}'.strip()[:1500]
    if connection.provider == CalendarConnection.Provider.GOOGLE:
        return {
            'summary': task.title[:255],
            'description': description,
            'start': {
                'dateTime': start.isoformat().replace('+00:00', 'Z'),
                'timeZone': 'UTC',
            },
            'end': {
                'dateTime': end.isoformat().replace('+00:00', 'Z'),
                'timeZone': 'UTC',
            },
        }
    return {
        'subject': task.title[:255],
        'body': {'contentType': 'text', 'content': description},
        'start': {
            'dateTime': start.strftime('%Y-%m-%dT%H:%M:%S'),
            'timeZone': 'UTC',
        },
        'end': {
            'dateTime': end.strftime('%Y-%m-%dT%H:%M:%S'),
            'timeZone': 'UTC',
        },
    }


def _create_event(connection, task):
    response = _request(
        'POST', _events_url(connection), connection,
        _event_payload(connection, task),
    )
    if response.status_code >= 400:
        raise CalendarSyncError(
            f'HTTP {response.status_code} {_error_message(response)}'
        )
    try:
        body = response.json()
    except ValueError:
        body = {}
    event_id = body.get('id') if isinstance(body, dict) else None
    if not event_id:
        raise CalendarSyncError('The calendar returned no event id.')
    return str(event_id)


def _update_event(connection, event_id, task):
    """Update an event. Return None when the remote event is gone."""
    url = f'{_events_url(connection)}/{quote(str(event_id), safe="")}'
    response = _request(
        'PATCH', url, connection, _event_payload(connection, task),
    )
    if response.status_code in (404, 410):
        return None
    if response.status_code >= 400:
        raise CalendarSyncError(
            f'HTTP {response.status_code} {_error_message(response)}'
        )
    return event_id


def _delete_event(connection, event_id):
    url = f'{_events_url(connection)}/{quote(str(event_id), safe="")}'
    response = _request('DELETE', url, connection)
    if response.status_code in (404, 410):
        return
    if response.status_code >= 400:
        raise CalendarSyncError(
            f'HTTP {response.status_code} {_error_message(response)}'
        )


def _tasks_for(connection):
    user = connection.user
    cutoff = timezone.now() + timedelta(days=connection.sync_window_days)
    queryset = Task.objects.filter(
        Q(assigned_to=user) | Q(assignees=user),
        project__in=projects_for(user),
        due_date__isnull=False,
        due_date__lte=cutoff,
        is_archived=False,
    ).select_related('project').distinct()
    return annotate_task_done(queryset).filter(
        is_done_status=False,
    ).order_by('due_date', 'id')


def sync_calendar(connection, actor=None):
    """Sync one calendar connection. Return a summary dict."""
    now = timezone.now()
    tasks = list(_tasks_for(connection))
    selected = {task.id: task for task in tasks}
    links = {
        link.task_id: link
        for link in CalendarEventLink.objects.filter(connection=connection)
    }
    created = updated = deleted = unchanged = 0
    errors = []

    # Remove events for tasks that were completed, unassigned or moved out.
    for task_id, link in list(links.items()):
        if task_id in selected:
            continue
        try:
            _delete_event(connection, link.external_event_id)
            link.delete()
            deleted += 1
        except Exception as exc:
            errors.append(f'event {link.external_event_id}: {exc}')

    for task in tasks:
        link = links.get(task.id)
        try:
            if link is None:
                event_id = _create_event(connection, task)
                CalendarEventLink.objects.create(
                    connection=connection, task=task,
                    external_event_id=event_id, last_synced_at=timezone.now(),
                )
                created += 1
                continue
            if link.last_synced_at and task.updated_at <= link.last_synced_at:
                unchanged += 1
                continue
            result = _update_event(connection, link.external_event_id, task)
            if result is None:
                link.external_event_id = _create_event(connection, task)
                created += 1
            else:
                updated += 1
            link.last_synced_at = timezone.now()
            link.save(update_fields=['external_event_id', 'last_synced_at'])
        except Exception as exc:
            errors.append(f'{task.title}: {exc}')

    summary = {
        'tasks': len(tasks),
        'created': created,
        'updated': updated,
        'deleted': deleted,
        'unchanged': unchanged,
        'error_count': len(errors),
        'errors': errors[:20],
    }
    if errors and not (created or updated or deleted or unchanged):
        status_value = CalendarConnection.SyncStatus.FAILED
    elif errors:
        status_value = CalendarConnection.SyncStatus.PARTIAL
    else:
        status_value = CalendarConnection.SyncStatus.SUCCESS
    connection.last_synced_at = now
    connection.last_sync_status = status_value
    connection.last_sync_error = '; '.join(errors[:5])[:2000]
    connection.last_sync_summary = summary
    connection.save(update_fields=[
        'last_synced_at', 'last_sync_status', 'last_sync_error',
        'last_sync_summary', 'updated_at',
    ])
    return summary
