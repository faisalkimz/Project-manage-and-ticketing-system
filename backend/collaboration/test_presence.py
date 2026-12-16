import json
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from projects.models import Project
from users.models import Enterprise, User
from .models import UserPresence


class PresenceTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Presence A', domain='presence-a.test')
        self.company_b = Enterprise.objects.create(name='Presence B', domain='presence-b.test')
        self.user_a = User.objects.create_user(
            username='presence_a', email='pa@presence-a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a, first_name='Ada', last_name='A',
        )
        self.teammate_a = User.objects.create_user(
            username='presence_a2', email='pa2@presence-a.test', password='Password123!',
            role='MEMBER', enterprise=self.company_a,
        )
        self.user_b = User.objects.create_user(
            username='presence_b', email='pb@presence-b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.project_a = Project.objects.create(name='Presence Project', key='PRES', created_by=self.user_a)
        self.project_b = Project.objects.create(name='Other Project', key='OTHP', created_by=self.user_b)

    def _heartbeat(self, user, **payload):
        self.client.force_authenticate(user=user)
        return self.client.post('/api/collaboration/presence/', payload, format='json')

    def _snapshot(self, user):
        self.client.force_authenticate(user=user)
        res = self.client.get('/api/collaboration/presence/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        return res.data

    def test_heartbeat_and_snapshot_are_company_scoped(self):
        res = self._heartbeat(
            self.user_a, current_page=f'/projects/{self.project_a.id}',
            context_type='project', context_id=self.project_a.id,
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['self']['status'], 'ONLINE')
        self.assertEqual(res.data['self']['context_type'], 'project')
        self.assertEqual(res.data['self']['context_id'], self.project_a.id)
        self.assertIn('users', res.data)

        seen = self._snapshot(self.teammate_a)
        ids = [row['id'] for row in seen['users']]
        self.assertIn(self.user_a.id, ids)
        row = next(r for r in seen['users'] if r['id'] == self.user_a.id)
        self.assertEqual(row['full_name'], 'Ada A')
        self.assertEqual(row['status'], 'ONLINE')
        self.assertEqual(row['current_page'], f'/projects/{self.project_a.id}')

        # Heartbeat shows the teammate to the first user too.
        self._heartbeat(self.teammate_a, current_page='/assistant')
        seen = self._snapshot(self.user_a)
        self.assertEqual({r['id'] for r in seen['users']}, {self.user_a.id, self.teammate_a.id})
        self.assertEqual(seen['online_count'], 2)

        # Another company never sees these users.
        self._heartbeat(self.user_b, current_page='/projects')
        seen_b = self._snapshot(self.user_b)
        self.assertEqual([r['id'] for r in seen_b['users']], [self.user_b.id])

        # And the first company does not see the other company's user.
        seen_a = self._snapshot(self.user_a)
        self.assertNotIn(self.user_b.id, [r['id'] for r in seen_a['users']])

    def test_stale_presence_is_hidden_and_old_users_are_away(self):
        self._heartbeat(self.user_a, current_page='/')
        UserPresence.objects.filter(user=self.user_a).update(
            last_seen=timezone.now() - timedelta(seconds=120),
        )
        seen = self._snapshot(self.teammate_a)
        row = next(r for r in seen['users'] if r['id'] == self.user_a.id)
        self.assertEqual(row['status'], 'AWAY')

        UserPresence.objects.filter(user=self.user_a).update(
            last_seen=timezone.now() - timedelta(seconds=600),
        )
        seen = self._snapshot(self.teammate_a)
        self.assertNotIn(self.user_a.id, [r['id'] for r in seen['users']])

    def test_typing_is_visible_only_in_same_context_and_company(self):
        self._heartbeat(
            self.user_a, current_page=f'/projects/{self.project_a.id}',
            context_type='project', context_id=self.project_a.id,
        )
        self.client.force_authenticate(user=self.user_a)
        res = self.client.post('/api/collaboration/presence/typing/', {
            'context_type': 'project', 'context_id': self.project_a.id, 'typing': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        row = next(r for r in res.data['users'] if r['id'] == self.user_a.id)
        self.assertTrue(row['is_typing'])
        self.assertEqual(row['typing_context_type'], 'project')
        self.assertEqual(row['typing_context_id'], self.project_a.id)

        seen = self._snapshot(self.teammate_a)
        row = next(r for r in seen['users'] if r['id'] == self.user_a.id)
        self.assertTrue(row['is_typing'])

        # Expired typing state is no longer shown as typing.
        UserPresence.objects.filter(user=self.user_a).update(
            typing_until=timezone.now() - timedelta(seconds=1),
        )
        seen = self._snapshot(self.teammate_a)
        row = next(r for r in seen['users'] if r['id'] == self.user_a.id)
        self.assertFalse(row['is_typing'])

    def test_typing_refuses_other_companies_and_bad_contexts(self):
        self.client.force_authenticate(user=self.user_b)
        res = self.client.post('/api/collaboration/presence/typing/', {
            'context_type': 'project', 'context_id': self.project_a.id, 'typing': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # Another company's user cannot open a typing context on someone else's DM.
        res = self.client.post('/api/collaboration/presence/typing/', {
            'context_type': 'dm', 'context_id': self.teammate_a.id, 'typing': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # A heartbeat with another company's project is also refused.
        res = self._heartbeat(
            self.user_b, current_page='/', context_type='project', context_id=self.project_a.id,
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.user_a)
        res = self.client.post('/api/collaboration/presence/typing/', {
            'context_type': 'something-else', 'context_id': 1, 'typing': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_team_and_dm_typing_contexts(self):
        self.client.force_authenticate(user=self.user_a)
        res = self.client.post('/api/collaboration/presence/typing/', {
            'context_type': 'team', 'context_id': 1, 'typing': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

        res = self.client.post('/api/collaboration/presence/typing/', {
            'context_type': 'dm', 'context_id': self.teammate_a.id, 'typing': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

        res = self.client.post('/api/collaboration/presence/typing/', {
            'context_type': 'dm', 'context_id': self.teammate_a.id, 'typing': False,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        row = next(r for r in res.data['users'] if r['id'] == self.user_a.id)
        self.assertFalse(row['is_typing'])

    def test_sse_pulse_carries_company_presence(self):
        self._heartbeat(self.user_a, current_page='/assistant')
        token = str(RefreshToken.for_user(self.user_a).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        ticket = self.client.post('/api/collaboration/stream-ticket/').data['ticket']
        self.client.credentials()
        res = self.client.get(f'/api/collaboration/stream/?once=1&ticket={ticket}')
        body = b''.join(res.streaming_content).decode('utf-8')
        data = next(line[6:] for line in body.splitlines() if line.startswith('data: '))
        pulse = json.loads(data)
        self.assertEqual(pulse['online_count'], 1)
        self.assertEqual([r['id'] for r in pulse['users']], [self.user_a.id])
        self.assertEqual(pulse['users'][0]['current_page'], '/assistant')

    def test_presence_requires_authentication(self):
        res = self.client.get('/api/collaboration/presence/')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        res = self.client.post('/api/collaboration/presence/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
