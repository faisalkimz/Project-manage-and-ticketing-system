"""A read-only project viewer cannot run task actions or project changes."""
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task, TaskTemplate
from users.models import Enterprise, User


class TaskActionRoleTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Action A', domain='action-a.test')
        self.company_b = Enterprise.objects.create(name='Action B', domain='action-b.test')
        self.admin = User.objects.create_user(
            username='act_admin', email='admin@action-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.member = User.objects.create_user(
            username='act_member', email='member@action-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.viewer = User.objects.create_user(
            username='act_viewer', email='viewer@action-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='act_outsider', email='admin@action-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Action Board', key='ACTB', created_by=self.admin,
            visibility='PRIVATE',
        )
        self.project.members.add(self.admin, self.member, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer,
            role=ProjectMember.Role.VIEWER,
        )
        self.task = Task.objects.create(
            project=self.project, title='Action card', status='TODO',
        )
        self.template = TaskTemplate.objects.create(
            name='Checklist template', created_by=self.admin,
        )

    def _csv(self):
        return SimpleUploadedFile(
            'tasks.csv', b'title,status,priority\nImported card,TODO,HIGH\n',
            content_type='text/csv',
        )

    def _import(self):
        return self.client.post('/api/projects/tasks/import-csv/', {
            'project': self.project.id, 'file': self._csv(),
        }, format='multipart')

    def test_viewer_cannot_run_task_actions(self):
        self.client.force_authenticate(user=self.viewer)
        task_url = f'/api/projects/tasks/{self.task.id}'
        cases = (
            (f'{task_url}/acknowledge/', {}, None),
            (f'{task_url}/snooze/', {'duration': 1, 'unit': 'days'}, None),
            (f'{task_url}/mark_done/', {}, None),
            (f'{task_url}/duplicate/', {}, None),
        )
        for url, payload, _ in cases:
            res = self.client.post(url, payload, format='json')
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN, url)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'TODO')
        self.assertIsNone(self.task.due_date)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 1)

        res = self._import()
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 1)

        res = self.client.post(
            f'/api/projects/task-templates/{self.template.id}/apply/',
            {'project': self.project.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 1)

    def test_viewer_cannot_change_project_visibility(self):
        self.client.force_authenticate(user=self.viewer)
        res = self.client.patch(
            f'/api/projects/projects/{self.project.id}/set_visibility/',
            {'visibility': 'PUBLIC'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.project.refresh_from_db()
        self.assertEqual(self.project.visibility, 'PRIVATE')

    def test_writer_can_run_task_actions(self):
        self.client.force_authenticate(user=self.member)
        task_url = f'/api/projects/tasks/{self.task.id}'
        self.assertEqual(
            self.client.post(f'{task_url}/acknowledge/', {}, format='json').status_code,
            status.HTTP_200_OK,
        )
        res = self.client.post(f'{task_url}/snooze/', {'duration': 2, 'unit': 'days'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        res = self.client.post(f'{task_url}/duplicate/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            self.client.post(f'{task_url}/mark_done/', {}, format='json').status_code,
            status.HTTP_200_OK,
        )

        res = self._import()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertTrue(Task.objects.filter(project=self.project, title='Imported card').exists())

        res = self.client.post(
            f'/api/projects/task-templates/{self.template.id}/apply/',
            {'project': self.project.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        res = self.client.patch(
            f'/api/projects/projects/{self.project.id}/set_visibility/',
            {'visibility': 'TEAM_ONLY'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.project.refresh_from_db()
        self.assertEqual(self.project.visibility, 'TEAM_ONLY')

    def test_other_company_cannot_use_the_actions(self):
        self.client.force_authenticate(user=self.outsider)
        task_url = f'/api/projects/tasks/{self.task.id}'
        for url in (
            f'{task_url}/acknowledge/',
            f'{task_url}/snooze/',
            f'{task_url}/mark_done/',
            f'{task_url}/duplicate/',
        ):
            res = self.client.post(url, {'duration': 1, 'unit': 'days'}, format='json')
            self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND, url)

        res = self.client.patch(
            f'/api/projects/projects/{self.project.id}/set_visibility/',
            {'visibility': 'PUBLIC'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.post(
            f'/api/projects/task-templates/{self.template.id}/apply/',
            {'project': self.project.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self._import()
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.project.refresh_from_db()
        self.assertEqual(self.project.visibility, 'PRIVATE')
        self.assertEqual(Task.objects.filter(project=self.project).count(), 1)
