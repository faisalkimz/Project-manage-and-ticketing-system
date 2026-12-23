"""Saved views are private or shared inside the owner's company only."""
from rest_framework import status
from rest_framework.test import APITestCase

from knowledge.models import SavedView
from users.models import Enterprise, User


class SavedViewIsolationTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Views A', domain='views-a.test')
        self.company_b = Enterprise.objects.create(name='Views B', domain='views-b.test')
        self.owner_a = User.objects.create_user(
            username='sv_owner_a', email='owner@views-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague_a = User.objects.create_user(
            username='sv_colleague_a', email='colleague@views-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='sv_outsider_b', email='outsider@views-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.shared = SavedView.objects.create(
            user=self.owner_a, name='Team high priority', view_type='task',
            filters={'priority': 'HIGH'}, is_shared=True,
        )
        self.private = SavedView.objects.create(
            user=self.owner_a, name='My private filter', view_type='task',
            filters={'status': 'TODO'}, is_shared=False,
        )
        self.client.force_authenticate(user=self.owner_a)

    def test_owner_sees_shared_and_private_views(self):
        res = self.client.get('/api/knowledge/saved-views/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertEqual(ids, {self.shared.id, self.private.id})

    def test_colleague_sees_shared_view_but_not_private_view(self):
        self.client.force_authenticate(user=self.colleague_a)
        res = self.client.get('/api/knowledge/saved-views/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertEqual(ids, {self.shared.id})
        self.assertEqual(
            self.client.get(f'/api/knowledge/saved-views/{self.shared.id}/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(f'/api/knowledge/saved-views/{self.private.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_colleague_cannot_change_or_delete_a_shared_view(self):
        self.client.force_authenticate(user=self.colleague_a)
        url = f'/api/knowledge/saved-views/{self.shared.id}/'
        res = self.client.patch(url, {'name': 'Hijacked'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        res = self.client.delete(url)
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        res = self.client.post(f'{url}set_default/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.shared.refresh_from_db()
        self.assertEqual(self.shared.name, 'Team high priority')
        self.assertFalse(self.shared.is_default)

    def test_other_company_cannot_see_shared_view(self):
        self.client.force_authenticate(user=self.outsider_b)
        res = self.client.get('/api/knowledge/saved-views/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])
        url = f'/api/knowledge/saved-views/{self.shared.id}/'
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(url, {'name': 'Stolen'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.post(f'{url}set_default/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.shared.refresh_from_db()
        self.assertEqual(self.shared.name, 'Team high priority')

    def test_other_company_cannot_see_private_view(self):
        self.client.force_authenticate(user=self.outsider_b)
        url = f'/api/knowledge/saved-views/{self.private.id}/'
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)

    def test_view_type_filter_keeps_company_scope(self):
        project_view = SavedView.objects.create(
            user=self.owner_a, name='Board high priority', view_type='project_7',
            filters={'view': 'board', 'priority': 'HIGH'}, is_shared=True,
        )
        SavedView.objects.create(
            user=self.owner_a, name='Table bug view', view_type='project_8',
            filters={'view': 'table'}, is_shared=True,
        )
        res = self.client.get('/api/knowledge/saved-views/?view_type=project_7')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in res.data], [project_view.id])

        self.client.force_authenticate(user=self.colleague_a)
        res = self.client.get('/api/knowledge/saved-views/?view_type=project_7')
        self.assertEqual([row['id'] for row in res.data], [project_view.id])

        self.client.force_authenticate(user=self.outsider_b)
        res = self.client.get('/api/knowledge/saved-views/?view_type=project_7')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])

    def test_platform_user_does_not_see_company_shared_view(self):
        platform = User.objects.create_user(
            username='sv_platform', email='platform@views.test',
            password='Password123!', role='MEMBER',
        )
        platform_shared = SavedView.objects.create(
            user=platform, name='Platform shared', view_type='task',
            is_shared=True,
        )
        self.client.force_authenticate(user=platform)
        res = self.client.get('/api/knowledge/saved-views/')
        ids = {row['id'] for row in res.data}
        self.assertEqual(ids, {platform_shared.id})
        self.client.force_authenticate(user=self.owner_a)
        res = self.client.get('/api/knowledge/saved-views/')
        ids = {row['id'] for row in res.data}
        self.assertNotIn(platform_shared.id, ids)
