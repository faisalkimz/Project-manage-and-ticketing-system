"""Soft delete and restore for projects and tasks, with company isolation."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task
from users.models import Enterprise, User


class SoftDeleteTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='SoftDel Co', domain='softdel.test')
        self.other_company = Enterprise.objects.create(
            name='Other SoftDel Co', domain='other-softdel.test',
        )
        self.admin = User.objects.create_user(
            username='softdel_admin', email='admin@softdel.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.member = User.objects.create_user(
            username='softdel_member', email='member@softdel.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.viewer = User.objects.create_user(
            username='softdel_viewer', email='viewer@softdel.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='softdel_outsider', email='admin@other-softdel.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Main Board', key='MAIN', created_by=self.admin,
        )
        self.project.members.add(self.admin, self.member, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role=ProjectMember.Role.VIEWER,
        )
        self.task = Task.objects.create(
            project=self.project, title='Keep me',
        )
        self.client.force_authenticate(user=self.admin)

    def delete_task(self, task):
        return self.client.delete(f'/api/projects/tasks/{task.id}/')

    def delete_project(self, project):
        return self.client.delete(f'/api/projects/projects/{project.id}/')

    def test_task_delete_hides_it_and_restore_brings_it_back(self):
        res = self.delete_task(self.task)
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        # The row is kept in the database.
        self.assertTrue(
            Task.all_objects.filter(pk=self.task.id, deleted_at__isnull=False).exists()
        )
        res = self.client.get('/api/projects/tasks/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn(self.task.id, [row['id'] for row in res.data])

        res = self.client.get('/api/projects/tasks/deleted/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in res.data], [self.task.id])
        self.assertEqual(res.data[0]['deleted_by_name'], self.admin.username)
        self.assertTrue(res.data[0]['can_restore'])

        res = self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        task = Task.objects.get(pk=self.task.id)
        self.assertIsNone(task.deleted_at)
        res = self.client.get('/api/projects/tasks/')
        self.assertIn(self.task.id, [row['id'] for row in res.data])

    def test_bulk_delete_hides_tasks_and_restore_brings_them_back(self):
        second = Task.objects.create(
            project=self.project, title='Second',
        )
        res = self.client.post(
            '/api/projects/tasks/bulk_operation/',
            {'ids': [self.task.id, second.id], 'operation': 'delete'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 0)
        self.assertEqual(
            Task.all_objects.filter(project=self.project, deleted_at__isnull=False).count(), 2,
        )
        self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(Task.objects.filter(project=self.project).count(), 1)

    def test_project_delete_hides_project_and_tasks_and_restore_brings_both(self):
        res = self.delete_project(self.project)
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(
            Project.all_objects.filter(
                pk=self.project.id, deleted_at__isnull=False,
            ).exists()
        )
        res = self.client.get(f'/api/projects/projects/{self.project.id}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.get('/api/projects/tasks/')
        self.assertNotIn(self.task.id, [row['id'] for row in res.data])

        res = self.client.get('/api/projects/projects/deleted/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in res.data], [self.project.id])
        self.assertEqual(res.data[0]['deleted_by_name'], self.admin.username)
        self.assertTrue(res.data[0]['can_restore'])

        res = self.client.post(f'/api/projects/projects/{self.project.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertIsNone(Project.objects.get(pk=self.project.id).deleted_at)
        res = self.client.get(f'/api/projects/projects/{self.project.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        res = self.client.get('/api/projects/tasks/')
        self.assertIn(self.task.id, [row['id'] for row in res.data])

    def test_deleted_project_key_is_not_given_to_a_new_project(self):
        self.delete_project(self.project)
        other = Project.objects.create(
            name='Main Board', created_by=self.admin,
        )
        self.assertNotEqual(other.key, 'MAIN')

    def test_other_company_cannot_see_or_restore_project_or_task(self):
        self.delete_task(self.task)
        self.client.force_authenticate(user=self.outsider)
        res = self.client.get('/api/projects/tasks/deleted/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(
            Task.all_objects.filter(pk=self.task.id, deleted_at__isnull=False).exists()
        )

        self.client.force_authenticate(user=self.admin)
        self.delete_project(self.project)
        self.client.force_authenticate(user=self.outsider)
        res = self.client.get('/api/projects/projects/deleted/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])
        res = self.client.post(f'/api/projects/projects/{self.project.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(
            Project.all_objects.filter(
                pk=self.project.id, deleted_at__isnull=False,
            ).exists()
        )

    def test_member_cannot_restore_a_project_but_can_restore_a_task(self):
        # A member may restore a task assigned to them.
        Task.objects.filter(pk=self.task.pk).update(assigned_to=self.member)
        self.delete_task(self.task)
        self.delete_project(self.project)
        self.client.force_authenticate(user=self.member)

        # The project is deleted, so its tasks are not reachable yet.
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

        res = self.client.post(f'/api/projects/projects/{self.project.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        self.client.post(f'/api/projects/projects/{self.project.id}/restore/')
        self.client.force_authenticate(user=self.member)
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(Task.objects.filter(pk=self.task.id).exists())

    def test_project_viewer_cannot_restore_a_task(self):
        self.delete_task(self.task)
        self.client.force_authenticate(user=self.viewer)
        listed = self.client.get('/api/projects/tasks/deleted/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(len(listed.data), 1)
        self.assertFalse(listed.data[0]['can_restore'])
        self.assertEqual(listed.data[0]['deleted_by_name'], self.admin.username)
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(
            Task.all_objects.filter(pk=self.task.id, deleted_at__isnull=False).exists()
        )

    def test_cannot_restore_an_active_project_or_task(self):
        res = self.client.post(f'/api/projects/projects/{self.project.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
