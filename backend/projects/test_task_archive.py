"""Single-task archive and unarchive, with company and role checks."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task
from users.models import Enterprise, User


class TaskArchiveTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Archive Co', domain='taskarchive.test')
        self.other_company = Enterprise.objects.create(
            name='Other Archive Co', domain='other-taskarchive.test',
        )
        self.admin = User.objects.create_user(
            username='ta_admin', email='admin@taskarchive.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.viewer = User.objects.create_user(
            username='ta_viewer', email='viewer@taskarchive.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='ta_outsider', email='admin@other-taskarchive.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Archive Board', key='TARC', created_by=self.admin,
        )
        self.project.members.add(self.admin, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role=ProjectMember.Role.VIEWER,
        )
        self.task = Task.objects.create(project=self.project, title='Archive me')
        self.client.force_authenticate(user=self.admin)

    def test_archive_hides_from_list_and_unarchive_brings_it_back(self):
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/archive/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(res.data['is_archived'])
        self.task.refresh_from_db()
        self.assertTrue(self.task.is_archived)

        listed = self.client.get(f'/api/projects/tasks/?project_id={self.project.id}')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [])

        with_archived = self.client.get(
            f'/api/projects/tasks/?project_id={self.project.id}&include_archived=1'
        )
        self.assertEqual([row['id'] for row in with_archived.data], [self.task.id])

        # The archived task can still be opened so a user can restore it.
        detail = self.client.get(f'/api/projects/tasks/{self.task.id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)

        res = self.client.post(f'/api/projects/tasks/{self.task.id}/unarchive/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertFalse(res.data['is_archived'])
        listed = self.client.get(f'/api/projects/tasks/?project_id={self.project.id}')
        self.assertEqual([row['id'] for row in listed.data], [self.task.id])

    def test_viewer_cannot_archive_or_unarchive(self):
        self.client.force_authenticate(user=self.viewer)
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/archive/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.task.refresh_from_db()
        self.assertFalse(self.task.is_archived)

        self.task.is_archived = True
        self.task.save(update_fields=['is_archived'])
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/unarchive/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.task.refresh_from_db()
        self.assertTrue(self.task.is_archived)

    def test_other_company_cannot_archive_or_unarchive(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/archive/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.task.refresh_from_db()
        self.assertFalse(self.task.is_archived)
