"""Task dependencies: no loops, a blocked state, and company isolation."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectStatus, Task
from users.models import Enterprise, User


class TaskDependencyTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Deps Co', domain='deps.test')
        self.other_company = Enterprise.objects.create(name='Other Co', domain='other.test')
        self.admin = User.objects.create_user(
            username='deps_admin', email='admin@deps.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.other_admin = User.objects.create_user(
            username='other_admin', email='admin@other.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Deps Board', key='DEPS', created_by=self.admin,
        )
        self.project.members.add(self.admin)
        self.a = Task.objects.create(project=self.project, title='Task A')
        self.b = Task.objects.create(project=self.project, title='Task B')
        self.c = Task.objects.create(project=self.project, title='Task C')
        self.client.force_authenticate(user=self.admin)

    def patch_task(self, task, payload):
        return self.client.patch(
            f'/api/projects/tasks/{task.id}/', payload, format='json',
        )

    def test_self_dependency_is_refused(self):
        res = self.patch_task(self.a, {'dependencies': [self.a.id]})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('dependencies', res.data)
        self.assertFalse(self.a.dependencies.exists())

    def test_direct_two_task_loop_is_refused(self):
        res = self.patch_task(self.a, {'dependencies': [self.b.id]})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

        res = self.patch_task(self.b, {'dependencies': [self.a.id]})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('dependencies', res.data)
        self.assertFalse(self.b.dependencies.exists())

    def test_indirect_loop_is_refused(self):
        self.patch_task(self.a, {'dependencies': [self.b.id]})
        self.patch_task(self.b, {'dependencies': [self.c.id]})

        res = self.patch_task(self.c, {'dependencies': [self.a.id]})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('dependencies', res.data)
        self.assertFalse(self.c.dependencies.exists())

        res = self.patch_task(self.c, {'dependencies': [self.b.id]})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(self.c.dependencies.exists())

    def test_valid_chain_is_allowed(self):
        res = self.patch_task(self.a, {'dependencies': [self.b.id, self.c.id]})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(
            set(self.a.dependencies.values_list('id', flat=True)),
            {self.b.id, self.c.id},
        )
        self.patch_task(self.b, {'dependencies': [self.c.id]})
        # Saving the same dependencies again is not a loop.
        res = self.patch_task(self.a, {'dependencies': [self.b.id, self.c.id]})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

    def test_blocked_state_follows_built_in_and_custom_done_status(self):
        self.patch_task(self.a, {'dependencies': [self.b.id]})

        detail = self.client.get(f'/api/projects/tasks/{self.a.id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertTrue(detail.data['is_blocked'])

        listed = self.client.get('/api/projects/tasks/', {'project_id': self.project.id})
        rows = {row['id']: row for row in listed.data}
        self.assertTrue(rows[self.a.id]['is_blocked'])
        self.assertFalse(rows[self.b.id]['is_blocked'])

        self.patch_task(self.b, {'status': 'DONE'})
        detail = self.client.get(f'/api/projects/tasks/{self.a.id}/')
        self.assertFalse(detail.data['is_blocked'])

        ProjectStatus.objects.create(
            project=self.project, name='Backlog', category='TODO', order=0,
        )
        ProjectStatus.objects.create(
            project=self.project, name='Shipped', category='DONE', order=2,
        )
        res = self.patch_task(self.b, {'status': 'Shipped'})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        detail = self.client.get(f'/api/projects/tasks/{self.a.id}/')
        self.assertFalse(detail.data['is_blocked'])

        res = self.patch_task(self.b, {'status': 'Backlog'})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        detail = self.client.get(f'/api/projects/tasks/{self.a.id}/')
        self.assertTrue(detail.data['is_blocked'])

    def test_blocked_waits_for_every_dependency(self):
        self.patch_task(self.a, {'dependencies': [self.b.id, self.c.id]})
        self.patch_task(self.b, {'status': 'DONE'})
        detail = self.client.get(f'/api/projects/tasks/{self.a.id}/')
        self.assertTrue(detail.data['is_blocked'])

        self.patch_task(self.c, {'status': 'DONE'})
        detail = self.client.get(f'/api/projects/tasks/{self.a.id}/')
        self.assertFalse(detail.data['is_blocked'])

    def test_other_company_task_cannot_be_a_dependency(self):
        other_project = Project.objects.create(
            name='Other Board', key='OTHR', created_by=self.other_admin,
        )
        other_task = Task.objects.create(project=other_project, title='Private')

        res = self.patch_task(self.a, {'dependencies': [other_task.id]})
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(self.a.dependencies.exists())

    def test_other_company_cannot_read_or_change_this_board(self):
        self.patch_task(self.a, {'dependencies': [self.b.id]})
        self.client.force_authenticate(user=self.other_admin)

        listed = self.client.get('/api/projects/tasks/', {'project_id': self.project.id})
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data, [])

        res = self.patch_task(self.a, {'dependencies': []})
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(self.a.dependencies.filter(id=self.b.id).exists())
