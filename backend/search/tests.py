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
