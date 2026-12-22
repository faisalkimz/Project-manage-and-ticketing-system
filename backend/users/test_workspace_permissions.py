"""Only a workspace owner changes it, and members stay inside the company."""
from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Enterprise, User, Workspace


class WorkspacePermissionTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='WS A', domain='ws-a.test')
        self.company_b = Enterprise.objects.create(name='WS B', domain='ws-b.test')
        self.owner = User.objects.create_user(
            username='ws_owner', email='owner@ws-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.member = User.objects.create_user(
            username='ws_member', email='member@ws-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague = User.objects.create_user(
            username='ws_colleague', email='colleague@ws-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='ws_outsider', email='owner@ws-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.workspace = Workspace.objects.create(
            name='Alpha Workspace', slug='alpha-workspace',
            owner=self.owner, enterprise=self.company_a,
        )
        self.workspace.members.add(self.owner, self.member)

    def test_member_can_read_but_not_change_or_delete(self):
        self.client.force_authenticate(user=self.member)
        listed = self.client.get('/api/users/workspaces/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['slug'] for row in listed.data], ['alpha-workspace'])
        detail = self.client.get(f'/api/users/workspaces/{self.workspace.id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)

        res = self.client.patch(
            f'/api/users/workspaces/{self.workspace.id}/',
            {'name': 'Renamed by member'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        res = self.client.delete(f'/api/users/workspaces/{self.workspace.id}/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.workspace.refresh_from_db()
        self.assertEqual(self.workspace.name, 'Alpha Workspace')
        self.assertTrue(Workspace.objects.filter(pk=self.workspace.pk).exists())

    def test_owner_can_update_but_not_add_another_company(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.patch(
            f'/api/users/workspaces/{self.workspace.id}/',
            {'name': 'Renamed Workspace'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.workspace.refresh_from_db()
        self.assertEqual(self.workspace.name, 'Renamed Workspace')

        res = self.client.patch(
            f'/api/users/workspaces/{self.workspace.id}/',
            {'members': [self.owner.id, self.colleague.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(self.workspace.members.filter(pk=self.colleague.pk).exists())

        res = self.client.patch(
            f'/api/users/workspaces/{self.workspace.id}/',
            {'members': [self.owner.id, self.outsider.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(self.workspace.members.filter(pk=self.outsider.pk).exists())

        res = self.client.post('/api/users/workspaces/', {
            'name': 'Leaky Workspace', 'slug': 'leaky-workspace',
            'members': [self.outsider.id],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Workspace.objects.filter(slug='leaky-workspace').exists())

    def test_owner_can_update_settings_and_owner_stays_a_member(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.patch(
            f'/api/users/workspaces/{self.workspace.id}/',
            {
                'name': 'Field Ops',
                'description': 'Updated settings',
                'slug': 'field-ops',
                'members': [self.member.id],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.workspace.refresh_from_db()
        self.assertEqual(self.workspace.name, 'Field Ops')
        self.assertEqual(self.workspace.description, 'Updated settings')
        self.assertEqual(self.workspace.slug, 'field-ops')
        self.assertTrue(self.workspace.members.filter(pk=self.owner.pk).exists())
        self.assertTrue(self.workspace.members.filter(pk=self.member.pk).exists())

    def test_list_includes_member_and_owner_details(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.get('/api/users/workspaces/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        row = res.data[0]
        self.assertEqual(row['member_count'], 2)
        self.assertTrue(row['is_owner'])
        self.assertEqual(row['owner_details']['username'], 'ws_owner')
        self.assertEqual(
            sorted(m['username'] for m in row['members_details']),
            ['ws_member', 'ws_owner'],
        )

    def test_create_without_slug_makes_unique_slugs(self):
        self.client.force_authenticate(user=self.owner)
        first = self.client.post(
            '/api/users/workspaces/', {'name': 'Field Ops'}, format='json',
        )
        second = self.client.post(
            '/api/users/workspaces/', {'name': 'Field Ops'}, format='json',
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED, second.data)
        self.assertEqual(first.data['slug'], 'field-ops')
        self.assertEqual(second.data['slug'], 'field-ops-2')
        self.assertEqual(first.data['owner_details']['username'], 'ws_owner')

    def test_owner_can_delete_the_workspace(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.delete(f'/api/users/workspaces/{self.workspace.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Workspace.objects.filter(pk=self.workspace.pk).exists())

    def test_other_company_cannot_reach_the_workspace(self):
        self.client.force_authenticate(user=self.outsider)
        listed = self.client.get('/api/users/workspaces/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data, [])
        detail = self.client.get(f'/api/users/workspaces/{self.workspace.id}/')
        self.assertEqual(detail.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.patch(
            f'/api/users/workspaces/{self.workspace.id}/',
            {'name': 'Stolen'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.delete(f'/api/users/workspaces/{self.workspace.id}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.workspace.refresh_from_db()
        self.assertEqual(self.workspace.name, 'Alpha Workspace')
