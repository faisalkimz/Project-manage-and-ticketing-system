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

    def test_cross_project_dependency_is_allowed_with_project_details(self):
        other_project = Project.objects.create(
            name='Other Board', key='OHER', created_by=self.admin,
        )
        other_project.members.add(self.admin)
        external = Task.objects.create(
            project=other_project, title='External dependency',
        )

        res = self.patch_task(self.a, {'dependencies': [external.id]})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(self.a.dependencies.filter(id=external.id).exists())

        detail = self.client.get(f'/api/projects/tasks/{self.a.id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        dep = detail.data['dependencies_details'][0]
        self.assertEqual(dep['id'], external.id)
        self.assertEqual(dep['project'], other_project.id)
        self.assertEqual(dep['project_name'], 'Other Board')
        self.assertEqual(dep['project_key'], 'OHER')

        external_detail = self.client.get(f'/api/projects/tasks/{external.id}/')
        dependent = external_detail.data['dependents_details'][0]
        self.assertEqual(dependent['id'], self.a.id)
        self.assertEqual(dependent['project'], self.project.id)
        self.assertEqual(dependent['project_name'], 'Deps Board')

        # A loop across two projects is still refused.
        loop = self.patch_task(external, {'dependencies': [self.a.id]})
        self.assertEqual(loop.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(external.dependencies.filter(id=self.a.id).exists())

    def test_linkable_hides_tasks_that_would_close_a_loop(self):
        # A waits on B, and B waits on C. So for C, both A and B would close a loop.
        self.patch_task(self.a, {'dependencies': [self.b.id]})
        self.patch_task(self.b, {'dependencies': [self.c.id]})

        res = self.client.get('/api/projects/tasks/linkable/', {'task_id': self.c.id})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertNotIn(self.a.id, ids)
        self.assertNotIn(self.b.id, ids)
        self.assertNotIn(self.c.id, ids)

        # For A, B is already a dependency and A itself is hidden. C is a valid
        # direct link, because A already waits on C through B.
        res = self.client.get('/api/projects/tasks/linkable/', {'task_id': self.a.id})
        ids = {row['id'] for row in res.data}
        self.assertNotIn(self.a.id, ids)
        self.assertNotIn(self.b.id, ids)
        self.assertIn(self.c.id, ids)

    def test_linkable_searches_all_reachable_projects_and_hides_other_company(self):
        other_project = Project.objects.create(
            name='Other Board', key='OHER', created_by=self.admin,
        )
        other_project.members.add(self.admin)
        external = Task.objects.create(
            project=other_project, title='External dependency',
        )
        self.patch_task(self.a, {'dependencies': [self.b.id]})

        res = self.client.get('/api/projects/tasks/linkable/', {'task_id': self.a.id})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertIn(external.id, ids)
        self.assertIn(self.c.id, ids)
        self.assertNotIn(self.a.id, ids)
        self.assertNotIn(self.b.id, ids)
        row = next(item for item in res.data if item['id'] == external.id)
        self.assertEqual(row['project'], other_project.id)
        self.assertEqual(row['project_name'], 'Other Board')
        self.assertEqual(row['project_key'], 'OHER')

        searched = self.client.get(
            '/api/projects/tasks/linkable/',
            {'task_id': self.a.id, 'search': 'External'},
        )
        self.assertEqual([item['id'] for item in searched.data], [external.id])

        other_project_2 = Project.objects.create(
            name='Secret Board', key='SECR', created_by=self.other_admin,
        )
        other_task = Task.objects.create(
            project=other_project_2, title='External secret',
        )
        res = self.client.get(
            '/api/projects/tasks/linkable/', {'search': 'External'},
        )
        self.assertNotIn(other_task.id, {item['id'] for item in res.data})

        self.client.force_authenticate(user=self.other_admin)
        outsider = self.client.get(
            '/api/projects/tasks/linkable/', {'search': 'External dependency'},
        )
        self.assertEqual(outsider.data, [])
