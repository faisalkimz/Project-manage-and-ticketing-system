import hashlib
import hmac
import json
import time
from datetime import timedelta
from urllib.parse import parse_qs, urlparse
from unittest import mock

from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task
from users.models import Enterprise, User

from .models import SlackChannel, SlackConnection, SlackEvent


class FakeResponse:
    def __init__(self, data, status_code=200):
        self.status_code = status_code
        self._data = data
        self.text = json.dumps(data)
        self.ok = status_code < 400

    def json(self):
        return self._data


@override_settings(
    SLACK_CLIENT_ID='client-123',
    SLACK_CLIENT_SECRET='secret-456',
    SLACK_SIGNING_SECRET='sign-789',
    SLACK_REDIRECT_URI='http://testserver/api/integrations/slack/connections/callback/',
    FRONTEND_URL='http://localhost:5173',
)
class SlackSyncTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Slack Co', domain='slack.test')
        self.other = Enterprise.objects.create(name='Other Slack Co', domain='other-slack.test')
        self.user = User.objects.create_user(
            username='slack_user', email='slack@slack.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='slack_out', email='out@other-slack.test', password='Password123!',
            role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(name='Slack Board', key='SLK', created_by=self.user)
        self.project.members.add(self.user)
        self.other_project = Project.objects.create(
            name='Other Board', key='OTH', created_by=self.outsider,
        )
        self.other_project.members.add(self.outsider)
        self.client.force_authenticate(user=self.user)

    def _connection(self, **kwargs):
        defaults = {
            'user': self.user,
            'team_id': 'T1',
            'team_name': 'Acme',
            'access_token': 'xoxb-live',
            'refresh_token': 'xoxe-refresh',
            'scopes': 'channels:read,channels:history',
            'enterprise': self.enterprise,
        }
        defaults.update(kwargs)
        return SlackConnection.objects.create(**defaults)

    def _channel(self, connection, **kwargs):
        defaults = {
            'connection': connection,
            'channel_id': 'C1',
            'name': 'general',
            'sync_enabled': True,
            'project': self.project,
        }
        defaults.update(kwargs)
        return SlackChannel.objects.create(**defaults)

    def _signed_post(self, payload, secret='sign-789', timestamp=None):
        body = json.dumps(payload).encode('utf-8')
        ts = str(int(time.time()) if timestamp is None else timestamp)
        base = f'v0:{ts}:'.encode('utf-8') + body
        signature = 'v0=' + hmac.new(
            secret.encode('utf-8'), base, hashlib.sha256,
        ).hexdigest()
        return self.client.post(
            '/api/integrations/slack/events/', data=body,
            content_type='application/json',
            HTTP_X_SLACK_REQUEST_TIMESTAMP=ts,
            HTTP_X_SLACK_SIGNATURE=signature,
        )

    def test_authorize_and_callback_save_connection_without_leaking_token(self):
        res = self.client.get('/api/integrations/slack/connections/authorize/')
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data['configured'])
        query = parse_qs(urlparse(res.data['url']).query)
        self.assertEqual(query['client_id'], ['client-123'])
        state = query['state'][0]

        token_body = {
            'ok': True,
            'access_token': 'xoxb-new',
            'refresh_token': 'xoxe-new',
            'expires_in': 43200,
            'scope': 'channels:read,channels:history',
            'team': {'id': 'T9', 'name': 'Acme Slack'},
            'bot_user_id': 'U9',
        }
        with mock.patch('integrations.slack_sync.requests.post') as post:
            post.return_value = FakeResponse(token_body)
            res = self.client.get(
                '/api/integrations/slack/connections/callback/',
                {'code': 'abc', 'state': state},
            )
            self.assertEqual(res.status_code, 302)
            self.assertIn('slack=connected', res['Location'])
        conn = SlackConnection.objects.get(user=self.user)
        self.assertEqual(conn.team_id, 'T9')
        self.assertEqual(conn.access_token, 'xoxb-new')
        self.assertEqual(conn.refresh_token, 'xoxe-new')
        self.assertIsNotNone(conn.token_expires_at)
        listed = self.client.get('/api/integrations/slack/connections/')
        self.assertEqual(len(listed.data), 1)
        self.assertNotIn('xoxb-new', json.dumps(listed.data))
        self.assertNotIn('access_token', listed.data[0])
        self.assertNotIn('refresh_token', listed.data[0])

    def test_callback_rejects_bad_state(self):
        res = self.client.get(
            '/api/integrations/slack/connections/callback/',
            {'code': 'abc', 'state': 'bad'},
        )
        self.assertEqual(res.status_code, 302)
        self.assertIn('slack=error', res['Location'])
        self.assertFalse(SlackConnection.objects.exists())

    def test_sync_refreshes_token_lists_channels_and_creates_tasks(self):
        conn = self._connection(token_expires_at=timezone.now() - timedelta(minutes=1))

        def fake_get(url, headers=None, params=None, timeout=None):
            if url.endswith('conversations.list'):
                if params.get('cursor') == 'page2':
                    return FakeResponse({
                        'ok': True,
                        'channels': [{'id': 'C2', 'name': 'random', 'is_private': True}],
                        'response_metadata': {'next_cursor': ''},
                    })
                return FakeResponse({
                    'ok': True,
                    'channels': [{'id': 'C1', 'name': 'general', 'is_member': True}],
                    'response_metadata': {'next_cursor': 'page2'},
                })
            if url.endswith('conversations.history'):
                if params.get('channel') == 'C2':
                    return FakeResponse({'ok': True, 'messages': []})
                return FakeResponse({'ok': True, 'messages': [
                    {'ts': '100.2', 'user': 'U1', 'username': 'Ana', 'text': 'Fix login bug'},
                    {'ts': '100.1', 'user': 'U1', 'text': 'Older message'},
                    {'ts': '100.3', 'bot_id': 'B1', 'text': 'Bot note'},
                ]})
            raise AssertionError(url)

        def fake_post(url, data=None, timeout=None):
            return FakeResponse({
                'ok': True,
                'access_token': 'xoxb-renewed',
                'refresh_token': 'xoxe-renewed',
                'expires_in': 43200,
            })

        channel = self._channel(conn, channel_id='C1', sync_enabled=True, project=self.project)
        # C2 gets pulled from the channel list and is off by default.
        with mock.patch('integrations.slack_sync.requests.get', side_effect=fake_get), \
                mock.patch('integrations.slack_sync.requests.post', side_effect=fake_post):
            res = self.client.post(f'/api/integrations/slack/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        conn.refresh_from_db()
        self.assertEqual(conn.access_token, 'xoxb-renewed')
        self.assertEqual(conn.refresh_token, 'xoxe-renewed')
        self.assertEqual(conn.last_sync_status, 'SUCCESS')
        self.assertEqual(res.data['summary']['channels'], 2)
        self.assertEqual(res.data['summary']['messages'], 2)
        self.assertEqual(res.data['summary']['tasks_created'], 2)
        self.assertEqual(SlackChannel.objects.filter(connection=conn).count(), 2)
        c2 = SlackChannel.objects.get(connection=conn, channel_id='C2')
        self.assertTrue(c2.is_private)
        self.assertFalse(c2.sync_enabled)
        self.assertEqual(SlackEvent.objects.filter(connection=conn).count(), 2)
        tasks = list(self.project.tasks.order_by('title'))
        self.assertEqual(len(tasks), 2)
        self.assertIn('Fix login bug', [t.title for t in tasks])
        channel.refresh_from_db()
        self.assertEqual(channel.last_message_ts, '100.2')

    def test_sync_lists_error_from_slack_and_records_failure(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        with mock.patch(
            'integrations.slack_sync.requests.get',
            return_value=FakeResponse({'ok': False, 'error': 'invalid_auth'}),
        ):
            res = self.client.post(f'/api/integrations/slack/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 502)
        conn.refresh_from_db()
        self.assertEqual(conn.last_sync_status, 'FAILED')
        self.assertIn('invalid_auth', conn.last_sync_error)

    def test_channels_are_private_to_owner_and_project_must_be_accessible(self):
        conn = self._connection()
        channel = self._channel(conn)
        self.assertEqual(len(self.client.get('/api/integrations/slack/channels/').data), 1)
        ok = self.client.patch(
            f'/api/integrations/slack/channels/{channel.id}/',
            {'sync_enabled': True, 'project': self.other_project.id}, format='json',
        )
        self.assertEqual(ok.status_code, 400)
        ok = self.client.patch(
            f'/api/integrations/slack/channels/{channel.id}/',
            {'project': self.project.id}, format='json',
        )
        self.assertEqual(ok.status_code, 200)
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get('/api/integrations/slack/channels/').data, [])
        denied = self.client.patch(
            f'/api/integrations/slack/channels/{channel.id}/',
            {'sync_enabled': False}, format='json',
        )
        self.assertEqual(denied.status_code, 404)
        connections = self.client.get('/api/integrations/slack/connections/')
        self.assertEqual(connections.data, [])

    def test_events_webhook_checks_signature_and_creates_one_task(self):
        bad = self._signed_post({'type': 'url_verification', 'challenge': 'abc'}, secret='wrong')
        self.assertEqual(bad.status_code, 403)
        old = self._signed_post(
            {'type': 'url_verification', 'challenge': 'abc'},
            timestamp=int(time.time()) - 1000,
        )
        self.assertEqual(old.status_code, 403)
        verify = self._signed_post({'type': 'url_verification', 'challenge': 'abc'})
        self.assertEqual(verify.status_code, 200)
        self.assertEqual(verify.data['challenge'], 'abc')

        conn = self._connection()
        self._channel(conn)
        payload = {
            'type': 'event_callback',
            'team_id': 'T1',
            'event': {
                'type': 'message', 'channel': 'C1', 'ts': '200.1',
                'user': 'U1', 'username': 'Ana', 'text': 'Ship the release',
            },
        }
        res = self._signed_post(payload)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data['stored'])
        again = self._signed_post(payload)
        self.assertEqual(again.status_code, 200)
        self.assertEqual(SlackEvent.objects.count(), 1)
        self.assertEqual(self.project.tasks.count(), 1)

    def test_events_webhook_ignores_disabled_channel_and_unknown_team(self):
        conn = self._connection()
        self._channel(conn, sync_enabled=False)
        payload = {
            'type': 'event_callback', 'team_id': 'T1',
            'event': {
                'type': 'message', 'channel': 'C1', 'ts': '200.1',
                'user': 'U1', 'text': 'No task please',
            },
        }
        res = self._signed_post(payload)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(SlackEvent.objects.count(), 1)
        self.assertEqual(self.project.tasks.count(), 0)
        unknown = dict(payload, team_id='T-UNKNOWN')
        res = self._signed_post(unknown)
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data['stored'])

    def test_oauth_refuses_workspace_already_used_by_another_company(self):
        self._connection(team_id='T-SHARED')
        body = {
            'ok': True, 'access_token': 'xoxb-other', 'refresh_token': 'xoxe-other',
            'team': {'id': 'T-SHARED', 'name': 'Acme'}, 'bot_user_id': 'U9',
        }
        self.client.force_authenticate(user=self.outsider)
        state_url = self.client.get('/api/integrations/slack/connections/authorize/').data['url']
        state = parse_qs(urlparse(state_url).query)['state'][0]
        self.client.force_authenticate(user=None)
        with mock.patch('integrations.slack_sync.requests.post') as post,                 mock.patch('integrations.slack_sync.exchange_code', return_value=body):
            post.return_value = FakeResponse(body)
            res = self.client.get(
                '/api/integrations/slack/connections/callback/',
                {'code': 'abc', 'state': state},
            )
        self.assertEqual(res.status_code, 302)
        self.assertIn('slack=error', res['Location'])
        self.assertFalse(SlackConnection.objects.filter(user=self.outsider).exists())

    def test_events_ignore_team_id_shared_across_companies(self):
        self._connection(team_id='T-SHARED', user=self.user, enterprise=self.enterprise)
        SlackConnection.objects.create(
            user=self.outsider, team_id='T-SHARED', team_name='Acme copy',
            access_token='xoxb-out', enterprise=self.other,
        )
        SlackChannel.objects.create(
            connection=SlackConnection.objects.get(user=self.user),
            channel_id='C1', name='general', sync_enabled=True, project=self.project,
        )
        SlackChannel.objects.create(
            connection=SlackConnection.objects.get(user=self.outsider),
            channel_id='C1', name='general', sync_enabled=True, project=self.other_project,
        )
        payload = {
            'type': 'event_callback', 'team_id': 'T-SHARED',
            'event': {
                'type': 'message', 'channel': 'C1', 'ts': '300.1',
                'user': 'U1', 'text': 'Should not land anywhere',
            },
        }
        res = self._signed_post(payload)
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data['stored'])
        self.assertEqual(SlackEvent.objects.count(), 0)
        self.assertEqual(Task.objects.count(), 0)
