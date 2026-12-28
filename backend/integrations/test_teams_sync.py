import base64
import json
from datetime import timedelta
from io import StringIO
from unittest import mock
from urllib.parse import parse_qs, urlparse

from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from projects.models import Project, Task
from users.models import Enterprise, User

from .models import TeamsChannel, TeamsConnection, TeamsEvent


class FakeResponse:
    def __init__(self, data, status_code=200):
        self.status_code = status_code
        self._data = data
        self.text = json.dumps(data)
        self.ok = status_code < 400

    def json(self):
        return self._data


def make_id_token(claims):
    payload = base64.urlsafe_b64encode(
        json.dumps(claims).encode('utf-8')
    ).decode('ascii').rstrip('=')
    return f'header.{payload}.signature'


@override_settings(
    TEAMS_CLIENT_ID='client-123',
    TEAMS_CLIENT_SECRET='secret-456',
    TEAMS_TENANT_ID='common',
    TEAMS_WEBHOOK_SECRET='state-789',
    TEAMS_WEBHOOK_URL='',
    TEAMS_REDIRECT_URI='http://testserver/api/integrations/teams/connections/callback/',
    FRONTEND_URL='http://localhost:5173',
)
class TeamsSyncTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Teams Co', domain='teams.test')
        self.other = Enterprise.objects.create(name='Other Teams Co', domain='other-teams.test')
        self.user = User.objects.create_user(
            username='teams_user', email='teams@teams.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='teams_out', email='out@other-teams.test', password='Password123!',
            role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(name='Teams Board', key='TMS', created_by=self.user)
        self.project.members.add(self.user)
        self.other_project = Project.objects.create(
            name='Other Board', key='OTH', created_by=self.outsider,
        )
        self.other_project.members.add(self.outsider)
        self.client.force_authenticate(user=self.user)

    def _connection(self, **kwargs):
        defaults = {
            'user': self.user,
            'tenant_id': 'TEN1',
            'account_id': 'OID1',
            'account_name': 'Contoso User',
            'access_token': 'ms-live',
            'refresh_token': 'ms-refresh',
            'scopes': 'offline_access ChannelMessage.Read.All',
            'enterprise': self.enterprise,
        }
        defaults.update(kwargs)
        return TeamsConnection.objects.create(**defaults)

    def _channel(self, connection, **kwargs):
        defaults = {
            'connection': connection,
            'team_id': 'TEAM1',
            'team_name': 'Engineering',
            'channel_id': 'CH1',
            'name': 'General',
            'sync_enabled': True,
            'project': self.project,
        }
        defaults.update(kwargs)
        return TeamsChannel.objects.create(**defaults)

    def _message(self, message_id='MSG1', content='<p>Ship the release</p>', **kwargs):
        data = {
            'id': message_id,
            'messageType': 'message',
            'createdDateTime': '2026-12-28T10:00:00Z',
            'body': {'contentType': 'html', 'content': content},
            'from': {'user': {'id': 'U1', 'displayName': 'Ana'}},
        }
        data.update(kwargs)
        return data

    def _notification(self, **kwargs):
        item = {
            'subscriptionId': 'SUB1',
            'changeType': 'created',
            'tenantId': 'TEN1',
            'clientState': 'state-789',
            'resource': 'teams/TEAM1/channels/CH1/messages/MSG1',
        }
        item.update(kwargs)
        return {'value': [item]}

    def test_authorize_and_callback_save_connection_without_leaking_token(self):
        res = self.client.get('/api/integrations/teams/connections/authorize/')
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data['configured'])
        query = parse_qs(urlparse(res.data['url']).query)
        self.assertEqual(query['client_id'], ['client-123'])
        self.assertEqual(query['response_type'], ['code'])
        state = query['state'][0]

        token_body = {
            'access_token': 'ms-new',
            'refresh_token': 'ms-new-refresh',
            'expires_in': 3600,
            'scope': 'offline_access ChannelMessage.Read.All',
            'id_token': make_id_token({
                'tid': 'TEN9', 'oid': 'OID9', 'name': 'Ana Teams',
            }),
        }
        with mock.patch('integrations.teams_sync.requests.post') as post:
            post.return_value = FakeResponse(token_body)
            res = self.client.get(
                '/api/integrations/teams/connections/callback/',
                {'code': 'abc', 'state': state},
            )
            self.assertEqual(res.status_code, 302)
            self.assertIn('teams=connected', res['Location'])
        conn = TeamsConnection.objects.get(user=self.user)
        self.assertEqual(conn.tenant_id, 'TEN9')
        self.assertEqual(conn.account_name, 'Ana Teams')
        self.assertEqual(conn.access_token, 'ms-new')
        self.assertEqual(conn.refresh_token, 'ms-new-refresh')
        self.assertIsNotNone(conn.token_expires_at)
        listed = self.client.get('/api/integrations/teams/connections/')
        self.assertEqual(len(listed.data), 1)
        self.assertNotIn('ms-new', json.dumps(listed.data))
        self.assertNotIn('access_token', listed.data[0])
        self.assertNotIn('refresh_token', listed.data[0])

    def test_callback_rejects_bad_state(self):
        res = self.client.get(
            '/api/integrations/teams/connections/callback/',
            {'code': 'abc', 'state': 'bad'},
        )
        self.assertEqual(res.status_code, 302)
        self.assertIn('teams=error', res['Location'])
        self.assertFalse(TeamsConnection.objects.exists())

    def test_sync_refreshes_token_lists_channels_and_creates_tasks(self):
        conn = self._connection(token_expires_at=timezone.now() - timedelta(minutes=1))

        def fake_get(url, headers=None, params=None, timeout=None):
            if url.endswith('me/joinedTeams'):
                return FakeResponse({'value': [
                    {'id': 'TEAM1', 'displayName': 'Engineering'},
                ]})
            if url.endswith('teams/TEAM1/channels'):
                return FakeResponse({'value': [
                    {'id': 'CH1', 'displayName': 'General', 'membershipType': 'standard'},
                    {'id': 'CH2', 'displayName': 'Random', 'membershipType': 'private'},
                ]})
            if url.endswith('teams/TEAM1/channels/CH1/messages'):
                return FakeResponse({'value': [
                    self._message(
                        'MSG2', '<p>Older message</p>',
                        createdDateTime='2026-12-28T10:01:00Z',
                    ),
                    self._message('MSG1', '<p>Fix login bug</p>'),
                    self._message(
                        'MSG3', '<p>Bot note</p>', messageType='system',
                    ),
                ]})
            if url.endswith('teams/TEAM1/channels/CH2/messages'):
                return FakeResponse({'value': []})
            raise AssertionError(url)

        created_subscriptions = []

        def fake_post(url, data=None, timeout=None, headers=None, json=None):
            if url.endswith('subscriptions'):
                created_subscriptions.append(json)
                return FakeResponse({
                    'id': 'SUB-CH1',
                    'expirationDateTime': '2026-12-28T12:00:00Z',
                })
            return FakeResponse({
                'access_token': 'ms-renewed',
                'refresh_token': 'ms-renewed-refresh',
                'expires_in': 3600,
            })

        channel = self._channel(conn, channel_id='CH1', sync_enabled=True, project=self.project)
        # CH2 gets pulled from the channel list and is off by default.
        with mock.patch('integrations.teams_sync.requests.get', side_effect=fake_get), \
                mock.patch('integrations.teams_sync.requests.post', side_effect=fake_post):
            res = self.client.post(f'/api/integrations/teams/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        conn.refresh_from_db()
        self.assertEqual(conn.access_token, 'ms-renewed')
        self.assertEqual(conn.refresh_token, 'ms-renewed-refresh')
        self.assertEqual(conn.last_sync_status, 'SUCCESS')
        self.assertEqual(res.data['summary']['channels'], 2)
        self.assertEqual(res.data['summary']['messages'], 2)
        self.assertEqual(res.data['summary']['tasks_created'], 2)
        self.assertEqual(TeamsChannel.objects.filter(connection=conn).count(), 2)
        c2 = TeamsChannel.objects.get(connection=conn, channel_id='CH2')
        self.assertTrue(c2.is_private)
        self.assertFalse(c2.sync_enabled)
        self.assertEqual(c2.team_name, 'Engineering')
        self.assertEqual(TeamsEvent.objects.filter(connection=conn).count(), 2)
        tasks = list(self.project.tasks.order_by('title'))
        self.assertEqual(len(tasks), 2)
        self.assertIn('Fix login bug', [t.title for t in tasks])
        self.assertIn('Older message', [t.title for t in tasks])
        self.assertTrue(channel.events.exists())
        self.assertEqual(res.data['summary']['subscriptions_created'], 1)
        self.assertEqual(res.data['summary']['subscriptions_renewed'], 0)
        self.assertEqual(len(created_subscriptions), 1)
        body = created_subscriptions[0]
        self.assertEqual(body['changeType'], 'created')
        self.assertEqual(body['resource'], 'teams/TEAM1/channels/CH1/messages')
        self.assertEqual(body['clientState'], 'state-789')
        self.assertEqual(
            body['notificationUrl'],
            'http://testserver/api/integrations/teams/events/',
        )
        channel.refresh_from_db()
        self.assertEqual(channel.subscription_id, 'SUB-CH1')
        self.assertIsNotNone(channel.subscription_expires_at)

    def _sync_graph(self):
        def fake_get(url, headers=None, params=None, timeout=None):
            if url.endswith('me/joinedTeams'):
                return FakeResponse({'value': [
                    {'id': 'TEAM1', 'displayName': 'Engineering'},
                ]})
            if url.endswith('teams/TEAM1/channels'):
                return FakeResponse({'value': [
                    {'id': 'CH1', 'displayName': 'General'},
                ]})
            if url.endswith('teams/TEAM1/channels/CH1/messages'):
                return FakeResponse({'value': []})
            raise AssertionError(url)
        return mock.patch('integrations.teams_sync.requests.get', side_effect=fake_get)

    def test_sync_renews_subscription_that_is_due(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        old_expiry = timezone.now() + timedelta(minutes=5)
        channel = self._channel(
            conn, subscription_id='SUB1', subscription_expires_at=old_expiry,
        )
        new_expiry = (timezone.now() + timedelta(minutes=55)).isoformat().replace('+00:00', 'Z')
        with self._sync_graph(), \
                mock.patch(
                    'integrations.teams_sync.requests.patch',
                    return_value=FakeResponse({
                        'id': 'SUB1', 'expirationDateTime': new_expiry,
                    }),
                ) as patch_call, \
                mock.patch('integrations.teams_sync.requests.post') as post_call:
            res = self.client.post(f'/api/integrations/teams/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['subscriptions_created'], 0)
        self.assertEqual(res.data['summary']['subscriptions_renewed'], 1)
        self.assertTrue(patch_call.call_args.args[0].endswith('subscriptions/SUB1'))
        self.assertIn('expirationDateTime', patch_call.call_args.kwargs['json'])
        post_call.assert_not_called()
        channel.refresh_from_db()
        self.assertEqual(channel.subscription_id, 'SUB1')
        self.assertGreater(channel.subscription_expires_at, timezone.now() + timedelta(minutes=30))

    def test_sync_recreates_subscription_when_renew_fails(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        channel = self._channel(
            conn, subscription_id='SUB-GONE',
            subscription_expires_at=timezone.now() + timedelta(minutes=5),
        )
        with self._sync_graph(), \
                mock.patch(
                    'integrations.teams_sync.requests.patch',
                    return_value=FakeResponse(
                        {'error': {'message': 'Subscription not found'}},
                        status_code=404,
                    ),
                ), \
                mock.patch(
                    'integrations.teams_sync.requests.post',
                    return_value=FakeResponse({
                        'id': 'SUB-NEW',
                        'expirationDateTime': '2026-12-28T12:00:00Z',
                    }),
                ): \
            res = self.client.post(f'/api/integrations/teams/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['subscriptions_renewed'], 1)
        channel.refresh_from_db()
        self.assertEqual(channel.subscription_id, 'SUB-NEW')

    def test_sync_removes_subscription_for_disabled_channel(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        channel = self._channel(
            conn, sync_enabled=False, subscription_id='SUB1',
            subscription_expires_at=timezone.now() + timedelta(minutes=30),
        )
        with self._sync_graph(), \
                mock.patch(
                    'integrations.teams_sync.requests.delete',
                    return_value=FakeResponse({}, status_code=204),
                ) as delete_call, \
                mock.patch('integrations.teams_sync.requests.post') as post_call:
            res = self.client.post(f'/api/integrations/teams/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertTrue(delete_call.call_args.args[0].endswith('subscriptions/SUB1'))
        post_call.assert_not_called()
        channel.refresh_from_db()
        self.assertEqual(channel.subscription_id, '')
        self.assertIsNone(channel.subscription_expires_at)

    def test_scheduler_command_renews_due_subscriptions(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        channel = self._channel(
            conn, subscription_id='SUB1',
            subscription_expires_at=timezone.now() + timedelta(minutes=5),
        )
        out = StringIO()
        with override_settings(
            TEAMS_WEBHOOK_URL='https://example.test/api/integrations/teams/events/',
        ), mock.patch(
            'integrations.teams_sync.requests.patch',
            return_value=FakeResponse({
                'id': 'SUB1',
                'expirationDateTime': '2026-12-28T12:00:00Z',
            }),
        ) as patch_call:
            call_command('renew_teams_subscriptions', stdout=out)
        self.assertIn('1 renewed', out.getvalue())
        self.assertTrue(patch_call.call_args.args[0].endswith('subscriptions/SUB1'))
        channel.refresh_from_db()
        self.assertIsNotNone(channel.subscription_expires_at)

    def test_sync_graph_error_records_failure(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        with mock.patch(
            'integrations.teams_sync.requests.get',
            return_value=FakeResponse(
                {'error': {'message': 'Access denied'}}, status_code=403,
            ),
        ):
            res = self.client.post(f'/api/integrations/teams/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 502)
        conn.refresh_from_db()
        self.assertEqual(conn.last_sync_status, 'FAILED')
        self.assertIn('Access denied', conn.last_sync_error)

    def test_channels_are_private_to_owner_and_project_must_be_accessible(self):
        conn = self._connection()
        channel = self._channel(conn)
        self.assertEqual(len(self.client.get('/api/integrations/teams/channels/').data), 1)
        denied = self.client.patch(
            f'/api/integrations/teams/channels/{channel.id}/',
            {'sync_enabled': True, 'project': self.other_project.id}, format='json',
        )
        self.assertEqual(denied.status_code, 400)
        ok = self.client.patch(
            f'/api/integrations/teams/channels/{channel.id}/',
            {'project': self.project.id}, format='json',
        )
        self.assertEqual(ok.status_code, 200)
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get('/api/integrations/teams/channels/').data, [])
        denied = self.client.patch(
            f'/api/integrations/teams/channels/{channel.id}/',
            {'sync_enabled': False}, format='json',
        )
        self.assertEqual(denied.status_code, 404)
        connections = self.client.get('/api/integrations/teams/connections/')
        self.assertEqual(connections.data, [])

    def test_notification_webhook_checks_state_and_creates_one_task(self):
        res = self.client.post('/api/integrations/teams/events/?validationToken=abc')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.content, b'abc')

        conn = self._connection()
        self._channel(conn)
        bad = self._notification(clientState='wrong')
        res = self.client.post(
            '/api/integrations/teams/events/', bad, format='json',
        )
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data['stored'])
        self.assertEqual(TeamsEvent.objects.count(), 0)

        with mock.patch(
            'integrations.teams_sync.requests.get',
            return_value=FakeResponse(self._message('MSG1', '<p>Ship the release</p>')),
        ):
            payload = self._notification()
            res = self.client.post(
                '/api/integrations/teams/events/', payload, format='json',
            )
            self.assertEqual(res.status_code, 200)
            self.assertTrue(res.data['stored'])
            again = self.client.post(
                '/api/integrations/teams/events/', payload, format='json',
            )
            self.assertEqual(again.status_code, 200)
        self.assertEqual(TeamsEvent.objects.count(), 1)
        self.assertEqual(self.project.tasks.count(), 1)

    def test_notification_ignores_disabled_channel_and_unknown_tenant(self):
        conn = self._connection()
        self._channel(conn, sync_enabled=False)
        with mock.patch(
            'integrations.teams_sync.requests.get',
            return_value=FakeResponse(self._message()),
        ):
            res = self.client.post(
                '/api/integrations/teams/events/', self._notification(), format='json',
            )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(TeamsEvent.objects.count(), 1)
        self.assertEqual(self.project.tasks.count(), 0)
        unknown = self._notification(tenantId='TEN-UNKNOWN')
        res = self.client.post(
            '/api/integrations/teams/events/', unknown, format='json',
        )
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data['stored'])

    def test_oauth_refuses_tenant_already_used_by_another_company(self):
        self._connection(tenant_id='TEN-SHARED')
        body = {
            'access_token': 'ms-other',
            'refresh_token': 'ms-other-refresh',
            'id_token': make_id_token({'tid': 'TEN-SHARED', 'oid': 'OID9', 'name': 'Outsider'}),
        }
        self.client.force_authenticate(user=self.outsider)
        state_url = self.client.get('/api/integrations/teams/connections/authorize/').data['url']
        state = parse_qs(urlparse(state_url).query)['state'][0]
        self.client.force_authenticate(user=None)
        with mock.patch(
            'integrations.teams_sync.exchange_code', return_value=body,
        ):
            res = self.client.get(
                '/api/integrations/teams/connections/callback/',
                {'code': 'abc', 'state': state},
            )
        self.assertEqual(res.status_code, 302)
        self.assertIn('teams=error', res['Location'])
        self.assertFalse(TeamsConnection.objects.filter(user=self.outsider).exists())

    def test_notifications_ignore_tenant_shared_across_companies(self):
        self._connection(tenant_id='TEN-SHARED', user=self.user, enterprise=self.enterprise)
        TeamsConnection.objects.create(
            user=self.outsider, tenant_id='TEN-SHARED', account_name='Contoso copy',
            access_token='ms-out', enterprise=self.other,
        )
        TeamsChannel.objects.create(
            connection=TeamsConnection.objects.get(user=self.user),
            team_id='TEAM1', team_name='Engineering', channel_id='CH1', name='General',
            sync_enabled=True, project=self.project,
        )
        TeamsChannel.objects.create(
            connection=TeamsConnection.objects.get(user=self.outsider),
            team_id='TEAM1', team_name='Engineering', channel_id='CH1', name='General',
            sync_enabled=True, project=self.other_project,
        )
        payload = self._notification(tenantId='TEN-SHARED')
        res = self.client.post(
            '/api/integrations/teams/events/', payload, format='json',
        )
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data['stored'])
        self.assertEqual(TeamsEvent.objects.count(), 0)
        self.assertEqual(Task.objects.count(), 0)
