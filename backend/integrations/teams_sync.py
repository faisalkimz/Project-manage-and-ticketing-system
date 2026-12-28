"""Microsoft Teams app sync: OAuth, token refresh, channels, messages and tasks.

A user connects a Microsoft account through OAuth. The saved access token is
refreshed with its refresh token. Sync lists the joined Teams and their
channels, pulls recent messages from channels the user turned on, and turns
each new message into one linked task when the channel has a project.
Enabled channels get a Microsoft Graph change-notification subscription, which
sync creates and renews before it expires. Notifications are matched by the
shared client state secret.
"""
import base64
import hmac
import html
import json
import re
from datetime import timedelta
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.core import signing
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .models import TeamsChannel, TeamsConnection, TeamsEvent

GRAPH_API = 'https://graph.microsoft.com/v1.0'
AUTHORIZE_URL = 'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize'
TOKEN_URL = 'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token'
TEAMS_SCOPES = (
    'offline_access User.Read Team.ReadBasic.All '
    'Channel.ReadBasic.All ChannelMessage.Read.All'
)
REQUEST_TIMEOUT = 15
MAX_TEAMS = 50
STATE_MAX_AGE = 600
STATE_SALT = 'integrations.teams.oauth'
SUBSCRIPTION_LIFETIME = timedelta(minutes=55)
SUBSCRIPTION_RENEW_WINDOW = timedelta(minutes=10)
RESOURCE_RE = re.compile(
    r'teams/([^/]+)/channels/([^/]+)/messages/([^/]+)', re.IGNORECASE,
)
TAG_RE = re.compile(r'<[^>]+>')


class TeamsSyncError(Exception):
    """Microsoft Teams could not be reached, or refused the app token."""


def _credentials():
    return (
        getattr(settings, 'TEAMS_CLIENT_ID', ''),
        getattr(settings, 'TEAMS_CLIENT_SECRET', ''),
        getattr(settings, 'TEAMS_TENANT_ID', '') or 'common',
    )


def teams_configured():
    client_id, client_secret, _ = _credentials()
    return bool(client_id and client_secret)


def build_authorize_url(user, redirect_uri):
    client_id, _, tenant = _credentials()
    if not client_id:
        raise TeamsSyncError('Microsoft Teams app sign-in is not configured.')
    state = signing.dumps({'user_id': user.pk}, salt=STATE_SALT)
    query = urlencode({
        'client_id': client_id,
        'response_type': 'code',
        'response_mode': 'query',
        'redirect_uri': redirect_uri,
        'scope': TEAMS_SCOPES,
        'state': state,
    })
    return f'{AUTHORIZE_URL.format(tenant=tenant)}?{query}'


def user_from_state(state):
    try:
        data = signing.loads(state, salt=STATE_SALT, max_age=STATE_MAX_AGE)
    except signing.BadSignature:
        return None
    return data.get('user_id')


def _decode_id_token(token):
    """Read the claims from the id_token the token endpoint just returned."""
    try:
        payload = (token or '').split('.')[1]
        payload += '=' * (-len(payload) % 4)
        data = json.loads(base64.urlsafe_b64decode(payload.encode('utf-8')))
    except (IndexError, ValueError, TypeError):
        return {}
    return data if isinstance(data, dict) else {}


def _post_token(data):
    _, _, tenant = _credentials()
    try:
        response = requests.post(
            TOKEN_URL.format(tenant=tenant), data=data, timeout=REQUEST_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise TeamsSyncError(f'Could not reach Microsoft sign-in: {exc}')
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not response.ok or not isinstance(body, dict) or not body.get('access_token'):
        error = ''
        if isinstance(body, dict):
            error = body.get('error_description') or body.get('error') or ''
        raise TeamsSyncError(
            f'Microsoft sign-in failed: {error or f"HTTP {response.status_code}"}'
        )
    return body


def exchange_code(code, redirect_uri):
    client_id, client_secret, _ = _credentials()
    if not client_id or not client_secret:
        raise TeamsSyncError('Microsoft Teams app sign-in is not configured.')
    return _post_token({
        'client_id': client_id,
        'client_secret': client_secret,
        'grant_type': 'authorization_code',
        'code': code,
        'redirect_uri': redirect_uri,
        'scope': TEAMS_SCOPES,
    })


def save_oauth_connection(user, body):
    """Store the token data from the token endpoint on the user's connection."""
    token = body.get('access_token')
    if not token:
        raise TeamsSyncError('Microsoft returned no app token.')
    claims = _decode_id_token(body.get('id_token') or '')
    tenant_id = (claims.get('tid') or '')[:64]
    if tenant_id:
        # One Microsoft tenant belongs to one company. Refuse a second
        # company's user who tries to attach the same tenant, because Graph
        # notifications are matched by tenant id alone.
        conflicts = TeamsConnection.objects.filter(tenant_id=tenant_id).exclude(user=user)
        if user.enterprise_id:
            conflicts = conflicts.exclude(enterprise_id=user.enterprise_id)
        if conflicts.exists():
            raise TeamsSyncError(
                'This Microsoft Teams account is already connected to another company.'
            )
    expires_at = None
    if body.get('expires_in'):
        try:
            expires_at = timezone.now() + timedelta(seconds=int(body['expires_in']))
        except (TypeError, ValueError):
            expires_at = None
    connection, _ = TeamsConnection.objects.update_or_create(
        user=user,
        defaults={
            'tenant_id': tenant_id,
            'account_id': (claims.get('oid') or '')[:64],
            'account_name': (claims.get('name') or claims.get('preferred_username') or '')[:255],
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
        raise TeamsSyncError('The Teams token expired. Connect Microsoft Teams again.')
    client_id, client_secret, _ = _credentials()
    if not client_id or not client_secret:
        raise TeamsSyncError(
            'The Teams token expired, and the Teams app is not configured.'
        )
    body = _post_token({
        'grant_type': 'refresh_token',
        'client_id': client_id,
        'client_secret': client_secret,
        'refresh_token': connection.refresh_token,
        'scope': TEAMS_SCOPES,
    })
    connection.access_token = body['access_token']
    if body.get('refresh_token'):
        connection.refresh_token = body['refresh_token']
    connection.token_expires_at = None
    if body.get('expires_in'):
        try:
            connection.token_expires_at = now + timedelta(seconds=int(body['expires_in']))
        except (TypeError, ValueError):
            pass
    connection.save(update_fields=[
        'access_token', 'refresh_token', 'token_expires_at', 'updated_at',
    ])
    return connection.access_token


def _graph_call(connection, path, params=None, method='get', payload=None):
    """Call Microsoft Graph with the fresh token. Raises TeamsSyncError."""
    token = _fresh_access_token(connection)
    url = f'{GRAPH_API}/{path.lstrip("/")}'
    headers = {'Authorization': f'Bearer {token}'}
    try:
        if method == 'post':
            response = requests.post(url, headers=headers, json=payload, timeout=REQUEST_TIMEOUT)
        elif method == 'patch':
            response = requests.patch(url, headers=headers, json=payload, timeout=REQUEST_TIMEOUT)
        elif method == 'delete':
            response = requests.delete(url, headers=headers, timeout=REQUEST_TIMEOUT)
        else:
            response = requests.get(
                url, headers=headers, params=params or {}, timeout=REQUEST_TIMEOUT,
            )
    except requests.RequestException as exc:
        raise TeamsSyncError(f'Could not reach Microsoft Teams: {exc}')
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not response.ok:
        error = ''
        if isinstance(body, dict):
            raw = body.get('error')
            error = (raw.get('message') if isinstance(raw, dict) else raw) or ''
        raise TeamsSyncError(
            f'Microsoft Teams refused the request: {error or f"HTTP {response.status_code}"}'
        )
    return body if isinstance(body, dict) else {}


def _parse_iso(value):
    if not value:
        return None
    parsed = parse_datetime(str(value))
    if parsed is None:
        return None
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed)
    return parsed


def _iso(value):
    return value.isoformat().replace('+00:00', 'Z')


def _save_channel_subscription(channel, subscription_id, expires_at):
    channel.subscription_id = subscription_id
    channel.subscription_expires_at = expires_at
    channel.save(update_fields=['subscription_id', 'subscription_expires_at', 'updated_at'])


def _create_subscription(connection, channel, notification_url):
    expires = timezone.now() + SUBSCRIPTION_LIFETIME
    body = _graph_call(connection, 'subscriptions', method='post', payload={
        'changeType': 'created',
        'notificationUrl': notification_url,
        'resource': f'teams/{channel.team_id}/channels/{channel.channel_id}/messages',
        'expirationDateTime': _iso(expires),
        'clientState': settings.TEAMS_WEBHOOK_SECRET,
    })
    subscription_id = (body.get('id') or '')[:128]
    if not subscription_id:
        raise TeamsSyncError('Microsoft Teams returned no subscription id.')
    _save_channel_subscription(
        channel, subscription_id, _parse_iso(body.get('expirationDateTime')) or expires,
    )


def _renew_subscription(connection, channel, notification_url):
    expires = timezone.now() + SUBSCRIPTION_LIFETIME
    try:
        body = _graph_call(
            connection, f'subscriptions/{channel.subscription_id}', method='patch',
            payload={'expirationDateTime': _iso(expires)},
        )
    except TeamsSyncError:
        # The saved subscription is gone. Make a new one for the same channel.
        _create_subscription(connection, channel, notification_url)
        return
    channel.subscription_expires_at = _parse_iso(body.get('expirationDateTime')) or expires
    channel.save(update_fields=['subscription_expires_at', 'updated_at'])


def _delete_subscription(connection, channel):
    try:
        _graph_call(connection, f'subscriptions/{channel.subscription_id}', method='delete')
    except TeamsSyncError:
        pass
    _save_channel_subscription(channel, '', None)


def ensure_subscriptions(connection, notification_url, now=None):
    """Create or renew subscriptions for enabled channels. Returns counts."""
    counts = {'created': 0, 'renewed': 0, 'removed': 0}
    if not notification_url or not getattr(settings, 'TEAMS_WEBHOOK_SECRET', ''):
        return counts
    now = now or timezone.now()
    channels = TeamsChannel.objects.filter(connection=connection, is_archived=False)
    for channel in channels:
        if not channel.sync_enabled:
            if channel.subscription_id:
                _delete_subscription(connection, channel)
                counts['removed'] += 1
            continue
        if not channel.subscription_id:
            _create_subscription(connection, channel, notification_url)
            counts['created'] += 1
        elif (
            channel.subscription_expires_at is None
            or channel.subscription_expires_at <= now + SUBSCRIPTION_RENEW_WINDOW
        ):
            _renew_subscription(connection, channel, notification_url)
            counts['renewed'] += 1
    return counts


def renew_due_subscriptions(notification_url=''):
    """Renew due subscriptions for every active connection. Used by the scheduler."""
    totals = {'created': 0, 'renewed': 0, 'removed': 0, 'failed': 0}
    notification_url = notification_url or getattr(settings, 'TEAMS_WEBHOOK_URL', '')
    if not notification_url or not getattr(settings, 'TEAMS_WEBHOOK_SECRET', ''):
        return totals
    for connection in TeamsConnection.objects.filter(is_active=True):
        try:
            result = ensure_subscriptions(connection, notification_url)
        except TeamsSyncError:
            totals['failed'] += 1
            continue
        for key in ('created', 'renewed', 'removed'):
            totals[key] += result[key]
    return totals


def sync_channels(connection):
    """List the joined Teams and their channels and save them. Returns the count."""
    teams = _graph_call(connection, 'me/joinedTeams').get('value', [])
    seen = set()
    for team in teams[:MAX_TEAMS]:
        team_id = team.get('id')
        if not team_id:
            continue
        team_name = (team.get('displayName') or '')[:255]
        channels = _graph_call(
            connection, f'teams/{team_id}/channels',
        ).get('value', [])
        for channel in channels:
            channel_id = channel.get('id')
            if not channel_id:
                continue
            seen.add(channel_id)
            TeamsChannel.objects.update_or_create(
                connection=connection,
                channel_id=channel_id,
                defaults={
                    'team_id': team_id[:128],
                    'team_name': team_name,
                    'name': (channel.get('displayName') or channel_id)[:255],
                    'is_private': channel.get('membershipType') == 'private',
                },
            )
    return len(seen)


def _clean_text(text):
    plain = html.unescape(TAG_RE.sub(' ', text or ''))
    return ' '.join(plain.split())


def ingest_message(connection, channel, message):
    """Save one Teams message and make its linked task when it is new."""
    message_type = message.get('messageType')
    if message_type not in (None, 'message') or message.get('deletedDateTime'):
        return None
    message_id = (message.get('id') or '')[:255]
    body = message.get('body') if isinstance(message.get('body'), dict) else {}
    text = _clean_text(body.get('content'))
    if not message_id or not text:
        return None
    sender = message.get('from') if isinstance(message.get('from'), dict) else {}
    user = sender.get('user') if isinstance(sender.get('user'), dict) else {}
    event, created = TeamsEvent.objects.get_or_create(
        connection=connection,
        channel=channel,
        message_id=message_id,
        defaults={
            'user_id': (user.get('id') or '')[:128],
            'user_name': (user.get('displayName') or '')[:255],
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
        f'From Teams channel {channel.team_name} / {channel.name} '
        f'by {event.user_name or event.user_id or "a teammate"}'
    )
    task = Task.objects.create(project=project, title=title, description=description)
    event.task = task
    event.save(update_fields=['task'])
    return event


def sync_messages(connection):
    """Pull recent messages from enabled channels. Returns summary counts."""
    channels = TeamsChannel.objects.filter(
        connection=connection, sync_enabled=True, is_archived=False,
    ).select_related('project')
    messages = 0
    created = 0
    for channel in channels:
        body = _graph_call(
            connection,
            f'teams/{channel.team_id}/channels/{channel.channel_id}/messages',
            params={'$top': 50},
        )
        rows = sorted(
            body.get('value', []),
            key=lambda item: item.get('createdDateTime') or '',
        )
        for message in rows:
            event = ingest_message(connection, channel, message)
            if event is None:
                continue
            if getattr(event, 'was_created', False):
                messages += 1
                if event.task_id:
                    created += 1
    return {'channels': channels.count(), 'messages': messages, 'tasks': created}


def _record_sync(connection, status, error='', summary=None):
    connection.last_synced_at = timezone.now()
    connection.last_sync_status = status
    connection.last_sync_error = error
    fields = ['last_synced_at', 'last_sync_status', 'last_sync_error', 'updated_at']
    if summary is not None:
        connection.last_sync_summary = summary
        fields.append('last_sync_summary')
    connection.save(update_fields=fields)


def sync_teams(connection, notification_url=''):
    """Run channel, message and subscription sync, and record the result."""
    try:
        channel_count = sync_channels(connection)
        message_summary = sync_messages(connection)
        subscription_summary = ensure_subscriptions(connection, notification_url)
    except TeamsSyncError as exc:
        _record_sync(connection, TeamsConnection.SyncStatus.FAILED, str(exc))
        raise
    summary = {
        'channels': channel_count,
        'synced_channels': message_summary['channels'],
        'messages': message_summary['messages'],
        'tasks_created': message_summary['tasks'],
        'subscriptions_created': subscription_summary['created'],
        'subscriptions_renewed': subscription_summary['renewed'],
    }
    _record_sync(connection, TeamsConnection.SyncStatus.SUCCESS, '', summary)
    return summary


def verify_client_state(state):
    """Check the Graph notification client state against the shared secret."""
    secret = getattr(settings, 'TEAMS_WEBHOOK_SECRET', '')
    if not secret or not isinstance(state, str):
        return False
    return hmac.compare_digest(secret, state)


def _connection_for_tenant(tenant_id):
    connections = list(TeamsConnection.objects.filter(
        tenant_id=tenant_id, is_active=True,
    ))
    if not connections:
        return None
    # Notifications carry no company id. Use the tenant only when every
    # matching connection belongs to the same company, so a shared tenant can
    # never write into another company's channel or project.
    enterprises = {conn.enterprise_id for conn in connections}
    if len(enterprises) > 1 or (None in enterprises and len(connections) > 1):
        return None
    return connections[0]


def _handle_notification_item(item):
    if not verify_client_state(item.get('clientState') or ''):
        return None
    if item.get('changeType') != 'created':
        return None
    match = RESOURCE_RE.search(item.get('resource') or '')
    tenant_id = item.get('tenantId') or ''
    if not match or not tenant_id:
        return None
    team_id, channel_id, message_id = match.groups()
    connection = _connection_for_tenant(tenant_id)
    if connection is None:
        return None
    channel = TeamsChannel.objects.filter(
        connection=connection, team_id=team_id, channel_id=channel_id,
    ).select_related('project').first()
    if channel is None:
        return None
    try:
        message = _graph_call(
            connection,
            f'teams/{team_id}/channels/{channel_id}/messages/{message_id}',
        )
    except TeamsSyncError:
        return None
    return ingest_message(connection, channel, message)


def handle_notification(payload):
    """Handle one Microsoft Graph change notification. Returns the saved event."""
    notifications = payload.get('value') if isinstance(payload, dict) else None
    if not isinstance(notifications, list):
        return None
    saved = None
    for item in notifications:
        if not isinstance(item, dict):
            continue
        event = _handle_notification_item(item)
        if event is not None:
            saved = event
    return saved
