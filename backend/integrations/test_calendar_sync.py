"""Google Calendar and Outlook task sync tests (HTTP calls are mocked)."""
import json
from datetime import timedelta
from unittest import mock

from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, Task
from users.models import Enterprise, User

from .models import CalendarConnection, CalendarEventLink


class FakeResponse:
    def __init__(self, data=None, status_code=200, text=''):
        self._data = data if data is not None else {}
        self.status_code = status_code
        self.text = text or json.dumps(self._data)

    def json(self):
        return self._data


class CalendarSyncTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Cal A', domain='cal-a.test')
        self.company_b = Enterprise.objects.create(name='Cal B', domain='cal-b.test')
        self.owner = User.objects.create_user(
            username='cal_owner', email='owner@cal-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague = User.objects.create_user(
            username='cal_colleague', email='colleague@cal-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='cal_outsider', email='user@cal-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Calendar Board', key='CALB', created_by=self.owner,
            visibility='PRIVATE',
        )
        self.project.members.add(self.owner, self.colleague)
        now = timezone.now()
        self.task = Task.objects.create(
            project=self.project, title='Prepare demo', description='Bring slides',
            assigned_to=self.owner, due_date=now + timedelta(days=2),
        )
        self.later_task = Task.objects.create(
            project=self.project, title='Send report',
            assigned_to=self.owner, due_date=now + timedelta(days=3),
        )
        self.other_task = Task.objects.create(
            project=self.project, title='Colleague task',
            assigned_to=self.colleague, due_date=now + timedelta(days=2),
        )
        self.done_task = Task.objects.create(
            project=self.project, title='Finished task', status='DONE',
            assigned_to=self.owner, due_date=now + timedelta(days=2),
        )
        self.no_due_task = Task.objects.create(
            project=self.project, title='No due date', assigned_to=self.owner,
        )
        self.client.force_authenticate(user=self.owner)

    def _connect(self, provider='GOOGLE', **extra):
        payload = {'provider': provider, 'access_token': 'calendar-secret-token'}
        payload.update(extra)
        res = self.client.post('/api/integrations/calendars/', payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        return res.data['id']

    def _first_sync(self, connection_id):
        with mock.patch(
            'integrations.calendar_sync.requests.request',
            side_effect=[
                FakeResponse({'id': 'evt-1'}),
                FakeResponse({'id': 'evt-2'}),
            ],
        ) as request:
            res = self.client.post(f'/api/integrations/calendars/{connection_id}/sync/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        return res, request

    def test_google_sync_creates_events_for_open_due_tasks(self):
        connection_id = self._connect()
        res, request = self._first_sync(connection_id)
        summary = res.data['summary']
        self.assertEqual(summary['tasks'], 2)
        self.assertEqual(summary['created'], 2)
        self.assertEqual(summary['error_count'], 0)

        linked_task_ids = set(
            CalendarEventLink.objects.filter(
                connection_id=connection_id,
            ).values_list('task_id', flat=True)
        )
        self.assertEqual(linked_task_ids, {self.task.id, self.later_task.id})

        first_call = request.call_args_list[0]
        self.assertEqual(first_call.args[0], 'POST')
        self.assertTrue(
            first_call.args[1].endswith('/calendars/primary/events'),
            first_call.args[1],
        )
        self.assertEqual(
            first_call.kwargs['headers']['Authorization'],
            'Bearer calendar-secret-token',
        )
        body = first_call.kwargs['json']
        self.assertEqual(body['summary'], 'Prepare demo')
        self.assertIn('Bring slides', body['description'])
        self.assertEqual(body['start']['timeZone'], 'UTC')
        self.assertTrue(body['start']['dateTime'].endswith('Z'))
        self.assertIn('end', body)

        second_call = request.call_args_list[1]
        self.assertEqual(second_call.kwargs['json']['summary'], 'Send report')

    def test_second_sync_does_not_repeat_unchanged_events(self):
        connection_id = self._connect()
        self._first_sync(connection_id)
        with mock.patch(
            'integrations.calendar_sync.requests.request',
        ) as request:
            res = self.client.post(
                f'/api/integrations/calendars/{connection_id}/sync/'
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        request.assert_not_called()
        summary = res.data['summary']
        self.assertEqual(summary['created'], 0)
        self.assertEqual(summary['updated'], 0)
        self.assertEqual(summary['unchanged'], 2)

    def test_changed_task_updates_the_same_event(self):
        connection_id = self._connect()
        self._first_sync(connection_id)
        CalendarEventLink.objects.filter(
            connection_id=connection_id, task=self.task,
        ).update(last_synced_at=timezone.now() - timedelta(minutes=5))
        self.task.title = 'Prepare final demo'
        self.task.save()

        with mock.patch(
            'integrations.calendar_sync.requests.request',
            return_value=FakeResponse({'id': 'evt-1'}),
        ) as request:
            res = self.client.post(
                f'/api/integrations/calendars/{connection_id}/sync/'
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['summary']['updated'], 1)
        request.assert_called_once()
        call = request.call_args
        self.assertEqual(call.args[0], 'PATCH')
        self.assertTrue(call.args[1].endswith('/events/evt-1'), call.args[1])
        self.assertEqual(call.kwargs['json']['summary'], 'Prepare final demo')
        self.assertEqual(
            CalendarEventLink.objects.get(
                connection_id=connection_id, task=self.task,
            ).external_event_id,
            'evt-1',
        )

    def test_done_task_event_is_removed(self):
        connection_id = self._connect()
        self._first_sync(connection_id)
        self.task.status = 'DONE'
        self.task.save()
        with mock.patch(
            'integrations.calendar_sync.requests.request',
            return_value=FakeResponse({}, status_code=204),
        ) as request:
            res = self.client.post(
                f'/api/integrations/calendars/{connection_id}/sync/'
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['summary']['deleted'], 1)
        self.assertFalse(
            CalendarEventLink.objects.filter(
                connection_id=connection_id, task=self.task,
            ).exists()
        )
        call = request.call_args
        self.assertEqual(call.args[0], 'DELETE')
        self.assertTrue(call.args[1].endswith('/events/evt-1'), call.args[1])

    def test_outlook_sync_uses_graph_payload(self):
        connection_id = self._connect(provider='OUTLOOK')
        with mock.patch(
            'integrations.calendar_sync.requests.request',
            side_effect=[
                FakeResponse({'id': 'graph-1'}),
                FakeResponse({'id': 'graph-2'}),
            ],
        ) as request:
            res = self.client.post(
                f'/api/integrations/calendars/{connection_id}/sync/'
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['summary']['created'], 2)
        call = request.call_args_list[0]
        self.assertEqual(
            call.args[1], 'https://graph.microsoft.com/v1.0/me/events'
        )
        body = call.kwargs['json']
        self.assertEqual(body['subject'], 'Prepare demo')
        self.assertIn('content', body['body'])
        self.assertEqual(body['start']['timeZone'], 'UTC')
        self.assertRegex(body['start']['dateTime'], r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$')

    def test_one_bad_event_does_not_stop_the_others(self):
        connection_id = self._connect()
        with mock.patch(
            'integrations.calendar_sync.requests.request',
            side_effect=[
                FakeResponse({'error': {'message': 'Calendar is read-only'}}, 500),
                FakeResponse({'id': 'evt-2'}),
            ],
        ):
            res = self.client.post(
                f'/api/integrations/calendars/{connection_id}/sync/'
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        summary = res.data['summary']
        self.assertEqual(summary['created'], 1)
        self.assertEqual(summary['error_count'], 1)
        self.assertIn('Prepare demo', summary['errors'][0])
        self.assertEqual(res.data['connection']['last_sync_status'], 'PARTIAL')
        connection = CalendarConnection.objects.get(pk=connection_id)
        self.assertEqual(connection.last_sync_status, 'PARTIAL')

    @override_settings(
        GOOGLE_CLIENT_ID='google-client-id',
        GOOGLE_CLIENT_SECRET='google-client-secret',
    )
    def test_expired_token_is_renewed_with_the_refresh_token(self):
        connection_id = self._connect(
            refresh_token='refresh-token-1',
            token_expires_at=(timezone.now() - timedelta(minutes=5)).isoformat(),
        )
        with mock.patch(
            'integrations.calendar_sync.requests.request',
            side_effect=[
                FakeResponse({'access_token': 'new-access-token', 'expires_in': 3600}),
                FakeResponse({'id': 'evt-1'}),
                FakeResponse({'id': 'evt-2'}),
            ],
        ) as request:
            res = self.client.post(
                f'/api/integrations/calendars/{connection_id}/sync/'
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        token_call = request.call_args_list[0]
        self.assertEqual(token_call.args[0], 'POST')
        self.assertEqual(token_call.args[1], 'https://oauth2.googleapis.com/token')
        self.assertEqual(token_call.kwargs['data']['grant_type'], 'refresh_token')
        self.assertEqual(token_call.kwargs['data']['refresh_token'], 'refresh-token-1')
        self.assertEqual(token_call.kwargs['data']['client_id'], 'google-client-id')
        event_call = request.call_args_list[1]
        self.assertEqual(
            event_call.kwargs['headers']['Authorization'], 'Bearer new-access-token'
        )
        connection = CalendarConnection.objects.get(pk=connection_id)
        self.assertEqual(connection.access_token, 'new-access-token')
        self.assertGreater(connection.token_expires_at, timezone.now())

    def test_connection_is_personal_and_company_scoped(self):
        connection_id = self._connect()
        url = f'/api/integrations/calendars/{connection_id}/'

        self.client.force_authenticate(user=self.colleague)
        self.assertEqual(self.client.get('/api/integrations/calendars/').data, [])
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.patch(url, {'is_active': False}, format='json')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.post(f'{url}sync/').status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get('/api/integrations/calendars/').data, [])
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.post(f'{url}sync/').status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)

    def test_connection_validation_and_token_is_hidden(self):
        res = self.client.post('/api/integrations/calendars/', {
            'provider': 'GOOGLE',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        res = self.client.post('/api/integrations/calendars/', {
            'provider': 'GOOGLE', 'access_token': 'secret-1',
            'refresh_token': 'refresh-secret',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertNotIn('access_token', res.data)
        self.assertNotIn('refresh_token', res.data)
        self.assertTrue(res.data['has_token'])
        self.assertTrue(res.data['has_refresh_token'])

        res = self.client.post('/api/integrations/calendars/', {
            'provider': 'GOOGLE', 'access_token': 'secret-2',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('provider', res.data)

    def test_paused_connection_is_not_synced(self):
        connection_id = self._connect()
        res = self.client.patch(
            f'/api/integrations/calendars/{connection_id}/',
            {'is_active': False}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        with mock.patch('integrations.calendar_sync.requests.request') as request:
            res = self.client.post(
                f'/api/integrations/calendars/{connection_id}/sync/'
            )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        request.assert_not_called()
