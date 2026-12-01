from rest_framework.test import APITestCase
from rest_framework import status
from users.models import User, Enterprise
from .models import Project, Task


class ProjectAndTaskApiTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='TestOrg', domain='testorg.com')
        self.user = User.objects.create_user(
            username='pm_user', email='pm@testorg.com', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.client.force_authenticate(user=self.user)
        self.proj_a = Project.objects.create(name='Alpha Project', key='ALP', created_by=self.user)
        self.proj_b = Project.objects.create(name='Beta Project', key='BET', created_by=self.user, parent_project=self.proj_a)

    def test_visibility_watch_dependency_and_subprojects(self):
        vis_res = self.client.patch(f'/api/projects/projects/{self.proj_a.id}/set_visibility/', {'visibility': 'PUBLIC'}, format='json')
        self.assertEqual(vis_res.status_code, status.HTTP_200_OK)
        self.proj_a.refresh_from_db()
        self.assertEqual(self.proj_a.visibility, 'PUBLIC')

        watch_res = self.client.post(f'/api/projects/projects/{self.proj_a.id}/toggle_watch/')
        self.assertEqual(watch_res.status_code, status.HTTP_200_OK)
        self.assertTrue(watch_res.data['is_watching'])

        dep_res = self.client.post(f'/api/projects/projects/{self.proj_a.id}/toggle_dependency/', {'target_id': self.proj_b.id, 'action': 'add'}, format='json')
        self.assertEqual(dep_res.status_code, status.HTTP_200_OK)
        self.assertTrue(self.proj_a.dependencies.filter(id=self.proj_b.id).exists())

        sub_res = self.client.get(f'/api/projects/projects/{self.proj_a.id}/subprojects/')
        self.assertEqual(sub_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sub_res.data), 1)
        self.assertEqual(sub_res.data[0]['id'], self.proj_b.id)

    def test_epic_and_task_crud(self):
        epic_res = self.client.post('/api/projects/tasks/', {
            'project': self.proj_a.id,
            'title': 'Platform Migration Epic',
            'issue_type': 'EPIC',
            'priority': 'HIGH',
        }, format='json')
        self.assertEqual(epic_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(epic_res.data['issue_type'], 'EPIC')

        list_res = self.client.get(f'/api/projects/tasks/?project_id={self.proj_a.id}')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 1)
