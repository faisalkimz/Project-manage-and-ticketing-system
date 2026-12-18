"""A read-only project viewer cannot change releases, checklists or fields."""
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import (
    CustomFieldDefinition, Project, ProjectMember, Release, Task,
    TaskChecklistItem,
)
from users.models import Enterprise, User


class ProjectSubresourceRoleTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='SubRole A', domain='subrole-a.test')
        self.company_b = Enterprise.objects.create(name='SubRole B', domain='subrole-b.test')
        self.admin = User.objects.create_user(
            username='sr_admin', email='admin@subrole-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.member = User.objects.create_user(
            username='sr_member', email='member@subrole-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.viewer = User.objects.create_user(
            username='sr_viewer', email='viewer@subrole-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='sr_outsider', email='admin@subrole-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Role Board', key='SRB', created_by=self.admin,
        )
        self.project.members.add(self.admin, self.member, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer,
            role=ProjectMember.Role.VIEWER,
        )
        self.task = Task.objects.create(project=self.project, title='Board work')
        self.release = Release.objects.create(
            project=self.project, name='v1.0',
            release_date=timezone.now().date(),
        )
        self.item = TaskChecklistItem.objects.create(task=self.task, text='Check list')
        self.field = CustomFieldDefinition.objects.create(
            project=self.project, name='Priority note', field_type='TEXT',
        )
        self.client.force_authenticate(user=self.viewer)

    # --- viewer is read-only ---------------------------------------------

    def test_viewer_can_read_all_three_lists(self):
        for url in (
            '/api/projects/releases/',
            '/api/projects/checklists/',
            '/api/projects/custom-fields/',
        ):
            res = self.client.get(url)
            self.assertEqual(res.status_code, status.HTTP_200_OK, url)

    def test_viewer_cannot_change_releases(self):
        res = self.client.post('/api/projects/releases/', {
            'project': self.project.id, 'name': 'v2.0',
            'release_date': '2026-12-20',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        url = f'/api/projects/releases/{self.release.id}/'
        self.assertEqual(
            self.client.patch(url, {'name': 'Renamed'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(url).status_code, status.HTTP_403_FORBIDDEN,
        )
        self.release.refresh_from_db()
        self.assertEqual(self.release.name, 'v1.0')

    def test_viewer_cannot_change_checklist_items(self):
        res = self.client.post('/api/projects/checklists/', {
            'task': self.task.id, 'text': 'New step',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        url = f'/api/projects/checklists/{self.item.id}/'
        self.assertEqual(
            self.client.patch(url, {'text': 'Edited'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(f'{url}toggle/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(url).status_code, status.HTTP_403_FORBIDDEN,
        )
        self.item.refresh_from_db()
        self.assertEqual(self.item.text, 'Check list')
        self.assertFalse(self.item.is_completed)

    def test_viewer_cannot_change_custom_fields(self):
        res = self.client.post('/api/projects/custom-fields/', {
            'project': self.project.id, 'name': 'New field', 'field_type': 'TEXT',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        url = f'/api/projects/custom-fields/{self.field.id}/'
        self.assertEqual(
            self.client.patch(url, {'name': 'Edited'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(url).status_code, status.HTTP_403_FORBIDDEN,
        )
        self.assertTrue(CustomFieldDefinition.objects.filter(pk=self.field.id).exists())

    # --- project writers keep working ------------------------------------

    def test_writer_can_create_update_and_delete_each_item(self):
        self.client.force_authenticate(user=self.member)

        res = self.client.post('/api/projects/releases/', {
            'project': self.project.id, 'name': 'v2.0',
            'release_date': '2026-12-20',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        release_id = res.data['id']
        self.assertEqual(
            self.client.delete(f'/api/projects/releases/{release_id}/').status_code,
            status.HTTP_204_NO_CONTENT,
        )

        res = self.client.post('/api/projects/checklists/', {
            'task': self.task.id, 'text': 'New step',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        item_url = f'/api/projects/checklists/{res.data["id"]}/'
        self.assertEqual(
            self.client.post(f'{item_url}toggle/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.delete(item_url).status_code,
            status.HTTP_204_NO_CONTENT,
        )

        res = self.client.post('/api/projects/custom-fields/', {
            'project': self.project.id, 'name': 'New field', 'field_type': 'TEXT',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(
            self.client.delete(f'/api/projects/custom-fields/{res.data["id"]}/').status_code,
            status.HTTP_204_NO_CONTENT,
        )

    # --- another company stays out ---------------------------------------

    def test_other_company_gets_not_found_for_every_item(self):
        self.client.force_authenticate(user=self.outsider)
        cases = (
            (f'/api/projects/releases/{self.release.id}/', 'patch', {'name': 'X'}),
            (f'/api/projects/releases/{self.release.id}/', 'delete', None),
            (f'/api/projects/checklists/{self.item.id}/', 'patch', {'text': 'X'}),
            (f'/api/projects/checklists/{self.item.id}/', 'delete', None),
            (f'/api/projects/checklists/{self.item.id}/toggle/', 'post', None),
            (f'/api/projects/custom-fields/{self.field.id}/', 'patch', {'name': 'X'}),
            (f'/api/projects/custom-fields/{self.field.id}/', 'delete', None),
        )
        for url, method, data in cases:
            res = getattr(self.client, method)(url, data, format='json') if data else getattr(self.client, method)(url)
            self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND, (url, method))

        self.assertEqual(self.client.get('/api/projects/releases/').data, [])
        self.assertEqual(self.client.get('/api/projects/checklists/').data, [])
        self.assertEqual(self.client.get('/api/projects/custom-fields/').data, [])
        res = self.client.post('/api/projects/checklists/', {
            'task': self.task.id, 'text': 'Injected',
        }, format='json')
        self.assertIn(res.status_code, (status.HTTP_403_FORBIDDEN, status.HTTP_400_BAD_REQUEST))
        self.assertFalse(TaskChecklistItem.objects.filter(text='Injected').exists())
