"""Workspace archive and recovery: owner only, hidden from the normal list."""
from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Enterprise, User, Workspace


class WorkspaceArchiveTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Archive A', domain='archive-a.test')
        self.company_b = Enterprise.objects.create(name='Archive B', domain='archive-b.test')
        self.owner = User.objects.create_user(
            username='arch_owner', email='owner@archive-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.member = User.objects.create_user(
            username='arch_member', email='member@archive-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='arch_outsider', email='owner@archive-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.workspace = Workspace.objects.create(
            name='Archive Workspace', slug='archive-workspace',
            owner=self.owner, enterprise=self.company_a,
        )
        self.workspace.members.add(self.owner, self.member)

    def test_owner_archives_and_restores_the_workspace(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.post(f'/api/users/workspaces/{self.workspace.id}/archive/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(res.data['is_archived'])
        self.assertIsNotNone(res.data['archived_at'])
        self.workspace.refresh_from_db()
        self.assertTrue(self.workspace.is_archived)

        listed = self.client.get('/api/users/workspaces/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data, [])
        listed_all = self.client.get('/api/users/workspaces/?include_archived=1')
        self.assertEqual([row['id'] for row in listed_all.data], [self.workspace.id])
        self.assertTrue(listed_all.data[0]['is_archived'])

        # The archived workspace can still be opened so the owner can restore it.
        detail = self.client.get(f'/api/users/workspaces/{self.workspace.id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)

        res = self.client.post(f'/api/users/workspaces/{self.workspace.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertFalse(res.data['is_archived'])
        self.assertIsNone(res.data['archived_at'])
        listed = self.client.get('/api/users/workspaces/')
        self.assertEqual([row['id'] for row in listed.data], [self.workspace.id])

    def test_member_cannot_archive_or_restore(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.post(f'/api/users/workspaces/{self.workspace.id}/archive/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.workspace.refresh_from_db()
        self.assertFalse(self.workspace.is_archived)

        self.workspace.is_archived = True
        self.workspace.save(update_fields=['is_archived'])
        res = self.client.post(f'/api/users/workspaces/{self.workspace.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.workspace.refresh_from_db()
        self.assertTrue(self.workspace.is_archived)

    def test_other_company_cannot_archive_or_restore(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.post(f'/api/users/workspaces/{self.workspace.id}/archive/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.workspace.is_archived = True
        self.workspace.save(update_fields=['is_archived'])
        res = self.client.post(f'/api/users/workspaces/{self.workspace.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.workspace.refresh_from_db()
        self.assertTrue(self.workspace.is_archived)
