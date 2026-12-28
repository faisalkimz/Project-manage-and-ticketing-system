"""Slack app sync: OAuth token refresh, channels, message events and tasks.

A user connects a Slack app through OAuth. The saved bot token is refreshed
with its refresh token. Sync lists the workspace channels, pulls recent
messages from channels the user turned on, and turns each new message into
one linked task when the channel has a project. Slack Events API callbacks
use the same path, verified by the app signing secret.
"""
import hashlib
import hmac
import time
from datetime import timedelta
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.core import signing
from django.utils import timezone

from .models import SlackChannel, SlackConnection, SlackEvent

SLACK_API = 'https://slack.com/api'
SLACK_AUTHORIZE_URL = 'https://slack.com/oauth/v2/authorize'
SLACK_SCOPES = (
    'channels:read,groups:read,channels:history,groups:history,chat:write'
)
REQUEST_TIMEOUT = 15
MAX_PAGES = 5
SIGNATURE_MAX_AGE = 300
STATE_MAX_AGE = 600
STATE_SALT = 'integrations.slack.oauth'


class SlackSyncError(Exception):
    """Slack could not be reached, or refused the app token."""


def _credentials():
    return (
        getattr(settings, 'SLACK_CLIENT_ID', ''),
        getattr(settings, 'SLACK_CLIENT_SECRET', ''),
    )


def slack_configured():
    client_id, client_secret = _credentials()
    return bool(client_id and client_secret)


def build_authorize_url(user, redirect_uri):
    client_id, _ = _credentials()
    if not client_id:
        raise SlackSyncError('Slack app sign-in is not configured.')
    state = signing.dumps({'user_id': user.pk}, salt=STATE_SALT)
    query = urlencode({
        'client_id': client_id,
        'scope': SLACK_SCOPES,
        'redirect_uri': redirect_uri,
        'state': state,
    })
    return f'{SLACK_AUTHORIZE_URL}?{query}'


def user_from_state(state):
    try:
        data = signing.loads(state, salt=STATE_SALT, max_age=STATE_MAX_AGE)
    except signing.BadSignature:
        return None
    return data.get('user_id')


def _post_access(data):
    try:
        response = requests.post(
            f'{SLACK_API}/oauth.v2.access', data=data, timeout=REQUEST_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise SlackSyncError(f'Could not reach Slack sign-in: {exc}')
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not response.ok or not isinstance(body, dict) or not body.get('ok'):
        error = body.get('error') if isinstance(body, dict) else ''
        raise SlackSyncError(
            f'Slack sign-in failed: {error or f"HTTP {response.status_code}"}'
        )
    return body


def exchange_code(code, redirect_uri):
    client_id, client_secret = _credentials()
    if not client_id or not client_secret:
        raise SlackSyncError('Slack app sign-in is not configured.')
    return _post_access({
        'client_id': client_id,
        'client_secret': client_secret,
        'code': code,
        'redirect_uri': redirect_uri,
    })


def save_oauth_connection(user, body):
    """Store the token data from oauth.v2.access on the user's connection."""
    token = body.get('access_token')
    if not token:
        raise SlackSyncError('Slack returned no app token.')
    team = body.get('team') if isinstance(body.get('team'), dict) else {}
    team_id = (team.get('id') or '')[:64]
    if team_id:
        # One Slack workspace belongs to one company. Refuse a second
        # company's user who tries to attach the same workspace, because
        # Events callbacks are matched by team_id alone.
        conflicts = SlackConnection.objects.filter(team_id=team_id).exclude(user=user)
        if user.enterprise_id:
            conflicts = conflicts.exclude(enterprise_id=user.enterprise_id)
        if conflicts.exists():
            raise SlackSyncError(
                'This Slack workspace is already connected to another company.'
            )
    expires_in = body.get('expires_in')
    expires_at = None
    if expires_in:
        try:
            expires_at = timezone.now() + timedelta(seconds=int(expires_in))
        except (TypeError, ValueError):
            expires_at = None
    connection, _ = SlackConnection.objects.update_or_create(
        user=user,
        defaults={
            'team_id': team_id,
            'team_name': (team.get('name') or '')[:255],
            'bot_user_id': (body.get('bot_user_id') or '')[:64],
            'access_token': token,
            'refresh_token': body.get('refresh_token') or '',
            'token_expires_at': expires_at,
            'scopes': body.get('scope') or '',
            'enterprise': user.enterprise,
        },
    )
    return connection


def _fresh_access_token(connection):
    now = timezone.now()
    expires_at = connection.token_expires_at
    if expires_at is None or expires_at > now + timedelta(seconds=60):
        return connection.access_token
    if not connection.refresh_token:
        raise SlackSyncError('The Slack token expired. Connect the Slack app again.')
    client_id, client_secret = _credentials()
    if not client_id or not client_secret:
        raise SlackSyncError(
            'The Slack token expired, and the Slack app is not configured.'
        )
    body = _post_access({
        'grant_type': 'refresh_token',
        'client_id': client_id,
        'client_secret': client_secret,
        'refresh_token': connection.refresh_token,
    })
    token = body.get('access_token')
    if not token:
        raise SlackSyncError('Slack returned no new app token.')
    connection.access_token = token
    if body.get('refresh_token'):
        connection.refresh_token = body['refresh_token']
    expires_in = body.get('expires_in')
    if expires_in:
        try:
            connection.token_expires_at = now + timedelta(seconds=int(expires_in))
        except (TypeError, ValueError):
            connection.token_expires_at = None
    else:
        connection.token_expires_at = None
    connection.save(update_fields=[
        'access_token', 'refresh_token', 'token_expires_at', 'updated_at',
    ])
    return token


def _slack_call(connection, method, params=None, payload=None):
    token = _fresh_access_token(connection)
    url = f'{SLACK_API}/{method}'
    try:
        if payload is not None:
            response = requests.post(
                url, headers={'Authorization': f'Bearer {token}'},
                json=payload, timeout=REQUEST_TIMEOUT,
            )
        else:
            response = requests.get(
                url, headers={'Authorization': f'Bearer {token}'},
                params=params or {}, timeout=REQUEST_TIMEOUT,
            )
    except requests.RequestException as exc:
        raise SlackSyncError(f'Could not reach Slack: {exc}')
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not isinstance(body, dict) or not body.get('ok'):
        error = body.get('error') if isinstance(body, dict) else ''
        raise SlackSyncError(
            f'Slack refused the request: {error or f"HTTP {response.status_code}"}'
        )
    return body


def sync_channels(connection):
    """List the workspace channels and save them. Returns the count."""
    cursor = ''
    seen = set()
    pages = 0
    while True:
        params = {'types': 'public_channel,private_channel', 'limit': 200}
        if cursor:
            params['cursor'] = cursor
        body = _slack_call(connection, 'conversations.list', params=params)
        for channel in body.get('channels', []):
            channel_id = channel.get('id')
            if not channel_id:
                continue
            seen.add(channel_id)
            SlackChannel.objects.update_or_create(
                connection=connection,
                channel_id=channel_id,
                defaults={
                    'name': (channel.get('name') or channel_id)[:255],
                    'is_private': bool(channel.get('is_private')),
                    'is_archived': bool(channel.get('is_archived')),
                    'is_member': bool(channel.get('is_member')),
                },
            )
        cursor = (body.get('response_metadata') or {}).get('next_cursor') or ''
        pages += 1
        if not cursor or pages >= MAX_PAGES:
            break
    return len(seen)


def _clean_text(text):
    return ' '.join((text or '').split())


def ingest_message(connection, channel, message):
    """Save one Slack message and make its linked task when it is new."""
    if message.get('bot_id') or message.get('subtype') not in (None, 'file_share'):
        return None
    ts = message.get('ts')
    text = _clean_text(message.get('text'))
    if not ts or not text:
        return None
    event, created = SlackEvent.objects.get_or_create(
        connection=connection,
        channel=channel,
        slack_ts=ts,
        defaults={
            'slack_event_id': message.get('client_msg_id') or '',
            'thread_ts': message.get('thread_ts') or '',
            'user_id': (message.get('user') or '')[:64],
            'user_name': (message.get('username') or '')[:255],
            'text': text,
        },
    )
    event.was_created = created
    if not created or not channel.sync_enabled or not channel.project_id:
        return event
    from projects.models import Task
    project = channel.project
    if not project or project.is_archived:
        return event
    title = text[:120] if len(text) > 120 else text
    description = (
        f'{text}\n\n'
        f'From Slack channel #{channel.name} by {event.user_name or event.user_id or "a teammate"}'
    )
    task = Task.objects.create(project=project, title=title, description=description)
    event.task = task
    event.save(update_fields=['task'])
    return event


def sync_messages(connection):
    """Pull recent messages from enabled channels. Returns summary counts."""
    channels = SlackChannel.objects.filter(
        connection=connection, sync_enabled=True, is_archived=False,
    ).select_related('project')
    scanned = 0
    created = 0
    for channel in channels:
        params = {'channel': channel.channel_id, 'limit': 100}
        if channel.last_message_ts:
            params['oldest'] = channel.last_message_ts
        body = _slack_call(connection, 'conversations.history', params=params)
        messages = sorted(
            body.get('messages', []),
            key=lambda item: float(item.get('ts') or 0),
        )
        newest = channel.last_message_ts
        for message in messages:
            event = ingest_message(connection, channel, message)
            if event is None:
                continue
            scanned += 1
            if getattr(event, 'was_created', False) and event.task_id:
                created += 1
            if message.get('ts') and (
                not newest or float(message['ts']) > float(newest)
            ):
                newest = message['ts']
        if newest != channel.last_message_ts:
            channel.last_message_ts = newest
            channel.save(update_fields=['last_message_ts'])
    return {'channels': channels.count(), 'messages': scanned, 'tasks': created}


def sync_slack(connection):
    """Run channel and message sync, and record the result on the connection."""
    try:
        channel_count = sync_channels(connection)
        message_summary = sync_messages(connection)
    except SlackSyncError as exc:
        connection.last_synced_at = timezone.now()
        connection.last_sync_status = SlackConnection.SyncStatus.FAILED
        connection.last_sync_error = str(exc)
        connection.save(update_fields=[
            'last_synced_at', 'last_sync_status', 'last_sync_error', 'updated_at',
        ])
        raise
    summary = {
        'channels': channel_count,
        'synced_channels': message_summary['channels'],
        'messages': message_summary['messages'],
        'tasks_created': message_summary['tasks'],
    }
    connection.last_synced_at = timezone.now()
    connection.last_sync_status = SlackConnection.SyncStatus.SUCCESS
    connection.last_sync_error = ''
    connection.last_sync_summary = summary
    connection.save(update_fields=[
        'last_synced_at', 'last_sync_status', 'last_sync_error',
        'last_sync_summary', 'updated_at',
    ])
    return summary


def verify_slack_signature(headers, body, now=None):
    """Check the Slack request signature against the app signing secret."""
    secret = getattr(settings, 'SLACK_SIGNING_SECRET', '')
    if not secret:
        return False
    timestamp = headers.get('X-Slack-Request-Timestamp') or ''
    signature = headers.get('X-Slack-Signature') or ''
    try:
        sent_at = int(timestamp)
    except (TypeError, ValueError):
        return False
    current = int(time.time()) if now is None else now
    if abs(current - sent_at) > SIGNATURE_MAX_AGE:
        return False
    base = f'v0:{timestamp}:'.encode('utf-8') + (body or b'')
    expected = 'v0=' + hmac.new(
        secret.encode('utf-8'), base, hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


def handle_event_payload(payload):
    """Handle one Slack Events API callback. Returns the channel and event."""
    event = payload.get('event') if isinstance(payload.get('event'), dict) else {}
    if payload.get('type') != 'event_callback' or event.get('type') != 'message':
        return None
    team_id = payload.get('team_id') or ''
    channel_id = event.get('channel') or ''
    if not team_id:
        return None
    connections = list(SlackConnection.objects.filter(
        team_id=team_id, is_active=True,
    ))
    if not connections:
        return None
    # Events carry no company id. Process the event only when every matching
    # connection belongs to the same company, so a shared team_id can never
    # write into another company's channel or project.
    enterprises = {item.enterprise_id for item in connections}
    if len(enterprises) > 1 or (None in enterprises and len(connections) > 1):
        return None
    connection = connections[0]
    channel = SlackChannel.objects.filter(
        connection=connection, channel_id=channel_id,
    ).select_related('project').first()
    if channel is None:
        return None
    saved = ingest_message(connection, channel, event)
    return saved
