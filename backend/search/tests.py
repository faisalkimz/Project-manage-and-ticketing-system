import json

from rest_framework.test import APITestCase
from rest_framework import status
from users.models import User
from projects.models import Project, Task


class SearchApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='searcher', email='s@test.com', password='Password123!')
        self.client.force_authenticate(user=self.user)
        self.proj_a = Project.objects.create(name='Alpha', key='ALP', created_by=self.user)
        self.proj_b = Project.objects.create(name='Beta', key='BET', created_by=self.user)
        Task.objects.create(project=self.proj_a, title='Fix login crash', priority='CRITICAL', status='TODO', assigned_to=self.user)
        Task.objects.create(project=self.proj_b, title='Update docs', priority='LOW', status='DONE', assigned_to=self.user)

    def test_nl_and_project_scoped_search(self):
        res_nl = self.client.get('/api/search/search/?q=urgent+tasks')
        self.assertEqual(res_nl.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_nl.data), 1)
        self.assertEqual(res_nl.data[0]['title'], 'Fix login crash')

        res_scoped = self.client.get(f'/api/search/search/?q=docs&project_id={self.proj_a.id}')
        self.assertEqual(res_scoped.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_scoped.data), 0)


class SearchScopeTests(APITestCase):
    """Search only reaches projects the caller can actually open."""

    def setUp(self):
        from users.models import Enterprise, Team

        self.company = Enterprise.objects.create(name='Search Co', domain='search.test')
        self.owner = User.objects.create_user(
            username='search_owner', email='owner@search.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='search_colleague', email='colleague@search.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.team = Team.objects.create(name='Search Team', enterprise=self.company)
        self.team.members.add(self.owner)
        self.private_project = Project.objects.create(
            name='Secret Launch', key='SLCH', created_by=self.owner,
            visibility='PRIVATE', team=self.team,
        )
        self.private_project.members.add(self.owner)
        self.secret_task = Task.objects.create(
            project=self.private_project, title='Secret launch checklist',
            assigned_to=self.colleague,
        )
        self.client.force_authenticate(user=self.colleague)

    def test_private_project_and_its_tasks_are_not_searchable(self):
        project_res = self.client.get('/api/search/search/?q=Secret&type=projects')
        self.assertEqual(project_res.status_code, status.HTTP_200_OK)
        self.assertEqual(project_res.data, [])

        task_res = self.client.get('/api/search/search/?q=Secret&type=tasks')
        self.assertEqual(task_res.status_code, status.HTTP_200_OK)
        self.assertEqual(task_res.data, [])

    def test_own_project_is_still_searchable(self):
        self.private_project.members.add(self.colleague)
        task_res = self.client.get('/api/search/search/?q=Secret&type=tasks')
        self.assertEqual(
            [row['id'] for row in task_res.data], [self.secret_task.id]
        )


class TaskKeyAndFilterTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='filter_user', email='filter@test.com', password='Password123!',
        )
        self.project = Project.objects.create(
            name='Key Board', key='KEY', created_by=self.user,
        )
        self.project.members.add(self.user)
        self.task = Task.objects.create(
            project=self.project, title='Fix login crash',
            priority='HIGH', status='TODO', assigned_to=self.user,
        )
        self.second = Task.objects.create(
            project=self.project, title='Write docs',
            priority='LOW', status='DONE', assigned_to=self.user,
        )
        self.client.force_authenticate(user=self.user)

    def test_task_keys_are_created_and_can_be_used_as_deep_link(self):
        self.assertEqual(self.task.key, 'KEY-1')
        self.assertEqual(self.second.key, 'KEY-2')

        res = self.client.get('/api/projects/tasks/?key=key-1')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in res.data], [self.task.id])
        self.assertEqual(res.data[0]['key'], 'KEY-1')

        # The key comes from the server and cannot be set by the client.
        res = self.client.post('/api/projects/tasks/', {
            'project': self.project.id, 'title': 'Third task', 'key': 'HACK-99',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['key'], 'KEY-3')

    def test_search_finds_task_by_key_and_returns_deep_link(self):
        res = self.client.get('/api/search/search/?q=KEY-2&type=tasks')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 1)
        self.assertEqual(res.data[0]['id'], self.second.id)
        self.assertEqual(res.data[0]['key'], 'KEY-2')
        self.assertIn('/tasks/KEY-2', res.data[0]['url'])

    def test_multi_condition_filters_with_all_and_any(self):
        conditions = json.dumps([
            {'field': 'priority', 'operator': 'equals', 'value': 'HIGH'},
            {'field': 'status', 'operator': 'equals', 'value': 'TODO'},
        ])
        res = self.client.get('/api/search/search/', {
            'q': '', 'type': 'tasks', 'conditions': conditions,
        })
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual([row['id'] for row in res.data], [self.task.id])

        any_conditions = json.dumps([
            {'field': 'priority', 'operator': 'equals', 'value': 'LOW'},
            {'field': 'status', 'operator': 'equals', 'value': 'TODO'},
        ])
        res = self.client.get('/api/search/search/', {
            'q': '', 'type': 'tasks', 'conditions': any_conditions, 'match': 'any',
        })
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {row['id'] for row in res.data}, {self.task.id, self.second.id}
        )

    def test_text_date_number_and_bad_condition_filters(self):
        conditions = json.dumps([
            {'field': 'title', 'operator': 'contains', 'value': 'login'},
            {'field': 'story_points', 'operator': 'gte', 'value': 0},
            {'field': 'assigned_to', 'operator': 'equals', 'value': 'me'},
        ])
        res = self.client.get('/api/search/search/', {
            'q': '', 'type': 'tasks', 'conditions': conditions,
        })
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in res.data], [self.task.id])

        res = self.client.get('/api/search/search/', {
            'q': '', 'type': 'tasks',
            'conditions': json.dumps([
                {'field': 'unknown_field', 'operator': 'equals', 'value': 'x'},
            ]),
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('detail', res.data)

        res = self.client.get('/api/search/search/', {
            'q': '', 'type': 'tasks', 'conditions': 'not-json',
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
