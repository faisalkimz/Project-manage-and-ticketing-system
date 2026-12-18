"""Task delete permission: managers, admins and the assignee only."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task
from users.models import Enterprise, User


class TaskDeletePermissionTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='TaskPerm Co', domain='taskperm.test')
        self.other_company = Enterprise.objects.create(
            name='Other TaskPerm Co', domain='other-taskperm.test',
        )
        self.admin = User.objects.create_user(
            username='tp_admin', email='admin@taskperm.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.manager = User.objects.create_user(
            username='tp_manager', email='manager@taskperm.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.member = User.objects.create_user(
            username='tp_member', email='member@taskperm.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.other_member = User.objects.create_user(
            username='tp_other', email='other@taskperm.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='tp_outsider', email='admin@other-taskperm.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Perm Board', key='PERM', created_by=self.admin,
        )
        self.project.members.add(
            self.admin, self.manager, self.member, self.other_member,
        )
        ProjectMember.objects.create(
            project=self.project, user=self.manager, role=ProjectMember.Role.MANAGER,
        )
        self.task = Task.objects.create(
            project=self.project, title='Shared task',
            assigned_to=self.member,
        )
        self.client.force_authenticate(user=self.member)

    def test_unassigned_member_cannot_delete_a_task(self):
        self.client.force_authenticate(user=self.other_member)
        res = self.client.delete(f'/api/projects/tasks/{self.task.id}/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Task.objects.filter(pk=self.task.id).exists())

    def test_assignee_can_delete_a_task(self):
        res = self.client.delete(f'/api/projects/tasks/{self.task.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Task.objects.filter(pk=self.task.id).exists())

    def test_multi_assignee_can_delete_a_task(self):
        second = Task.objects.create(
            project=self.project, title='Many owners',
        )
        second.assignees.add(self.other_member)
        self.client.force_authenticate(user=self.other_member)
        res = self.client.delete(f'/api/projects/tasks/{second.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Task.objects.filter(pk=second.id).exists())

    def test_project_manager_and_admin_can_delete_any_task(self):
        self.client.force_authenticate(user=self.manager)
        res = self.client.delete(f'/api/projects/tasks/{self.task.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)

        second = Task.objects.create(project=self.project, title='Another')
        self.client.force_authenticate(user=self.admin)
        res = self.client.delete(f'/api/projects/tasks/{second.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)

    def test_bulk_delete_refuses_tasks_the_caller_cannot_delete(self):
        mine = Task.objects.create(
            project=self.project, title='Mine', assigned_to=self.member,
        )
        theirs = Task.objects.create(
            project=self.project, title='Theirs', assigned_to=self.other_member,
        )
        self.client.force_authenticate(user=self.member)
        res = self.client.post(
            '/api/projects/tasks/bulk_operation/',
            {'ids': [mine.id, theirs.id], 'operation': 'delete'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        # Nothing is deleted, not even the caller's own task.
        self.assertTrue(Task.objects.filter(pk=mine.id).exists())
        self.assertTrue(Task.objects.filter(pk=theirs.id).exists())

        res = self.client.post(
            '/api/projects/tasks/bulk_operation/',
            {'ids': [mine.id], 'operation': 'delete'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertFalse(Task.objects.filter(pk=mine.id).exists())

    def test_other_company_cannot_delete_or_restore_a_task(self):
        self.client.delete(f'/api/projects/tasks/{self.task.id}/')
        self.client.force_authenticate(user=self.outsider)
        res = self.client.delete(f'/api/projects/tasks/{self.task.id}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(
            Task.all_objects.filter(pk=self.task.id, deleted_at__isnull=False).exists()
        )

    def test_unassigned_member_cannot_restore_a_task(self):
        self.client.delete(f'/api/projects/tasks/{self.task.id}/')
        self.client.force_authenticate(user=self.other_member)
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(
            Task.all_objects.filter(pk=self.task.id, deleted_at__isnull=False).exists()
        )
