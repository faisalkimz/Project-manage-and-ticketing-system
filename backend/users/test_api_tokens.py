"""Personal API keys: scoped to the owner, revocable, and company-isolated."""
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from projects.models import Project
from users.models import ApiToken, Enterprise, User


class ApiTokenTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Key Co A', domain='key-a.test')
        self.company_b = Enterprise.objects.create(name='Key Co B', domain='key-b.test')
        self.member_a = User.objects.create_user(
            username='key_member_a', email='member@key-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.admin_a = User.objects.create_user(
            username='key_admin_a', email='admin@key-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.member_b = User.objects.create_user(
            username='key_member_b', email='member@key-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.guest_a = User.objects.create_user(
            username='key_guest_a', email='guest@key-a.test',
            password='Password123!', role='GUEST', enterprise=self.company_a,
        )
        self.project_a = Project.objects.create(name='Alpha Project', created_by=self.member_a)
        self.project_b = Project.objects.create(name='Beta Project', created_by=self.member_b)
        self.client.force_authenticate(user=self.member_a)

    def _create_token(self, name='CLI key'):
        res = self.client.post('/api/users/api-tokens/', {'name': name}, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        return res.data

    def _key_client(self, raw, header='X-API-Key'):
        client = APIClient()
        if header == 'X-API-Key':
            client.credentials(HTTP_X_API_KEY=raw)
        else:
            client.credentials(HTTP_AUTHORIZATION=f'Api-Key {raw}')
        return client

    def test_create_returns_the_key_once_and_stores_only_its_hash(self):
        data = self._create_token('Laptop key')
        raw = data['token']
        self.assertTrue(raw.startswith('kmz_'))
        self.assertEqual(data['prefix'], raw[:12])
        token = ApiToken.objects.get(pk=data['id'])
        self.assertEqual(token.key_hash, ApiToken.hash_key(raw))
        self.assertNotEqual(token.key_hash, raw)

        listed = self.client.get('/api/users/api-tokens/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        rows = listed.data['results'] if isinstance(listed.data, dict) else listed.data
        self.assertEqual(len(rows), 1)
        self.assertIsNone(rows[0]['token'])
        self.assertNotIn(raw, str(listed.data))

    def test_key_authenticates_in_both_headers_and_updates_last_used(self):
        raw = self._create_token()['token']
        for header in ('X-API-Key', 'Authorization'):
            res = self._key_client(raw, header).get('/api/users/profile/')
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data['username'], 'key_member_a')
        self.assertIsNotNone(ApiToken.objects.get().last_used_at)

    def test_invalid_and_revoked_keys_are_refused(self):
        res = self._key_client('kmz_not-a-real-key').get('/api/users/profile/')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

        data = self._create_token()
        self.client.delete(f"/api/users/api-tokens/{data['id']}/")
        res = self._key_client(data['token']).get('/api/users/profile/')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_inactive_user_key_is_refused(self):
        raw = self._create_token()['token']
        self.member_a.is_active = False
        self.member_a.save(update_fields=['is_active'])
        res = self._key_client(raw).get('/api/users/profile/')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_key_acts_inside_the_owner_company_only(self):
        raw = self._create_token()['token']
        client = self._key_client(raw)
        listed = client.get('/api/projects/projects/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        rows = listed.data['results'] if isinstance(listed.data, dict) else listed.data
        names = {row['name'] for row in rows}
        self.assertIn('Alpha Project', names)
        self.assertNotIn('Beta Project', names)

        own = client.get(f'/api/projects/projects/{self.project_a.id}/')
        self.assertEqual(own.status_code, status.HTTP_200_OK)
        other = client.get(f'/api/projects/projects/{self.project_b.id}/')
        self.assertIn(other.status_code, (status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND))

    def test_users_cannot_list_or_revoke_another_users_tokens(self):
        data = self._create_token()
        self.client.force_authenticate(user=self.admin_a)
        listed = self.client.get('/api/users/api-tokens/')
        rows = listed.data['results'] if isinstance(listed.data, dict) else listed.data
        self.assertEqual(rows, [])
        res = self.client.delete(f"/api/users/api-tokens/{data['id']}/")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(ApiToken.objects.filter(pk=data['id']).exists())

    def test_other_company_user_cannot_revoke_the_token(self):
        data = self._create_token()
        self.client.force_authenticate(user=self.member_b)
        res = self.client.delete(f"/api/users/api-tokens/{data['id']}/")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(ApiToken.objects.filter(pk=data['id']).exists())

    def test_guest_cannot_create_a_token(self):
        self.client.force_authenticate(user=self.guest_a)
        res = self.client.post('/api/users/api-tokens/', {'name': 'Guest key'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(ApiToken.objects.filter(user=self.guest_a).exists())

    def test_name_is_required(self):
        res = self.client.post('/api/users/api-tokens/', {'name': '   '}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(ApiToken.objects.exists())
