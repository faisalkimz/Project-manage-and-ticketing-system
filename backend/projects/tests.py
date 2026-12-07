from datetime import date, timedelta

from rest_framework.test import APITestCase
from rest_framework import status
from users.models import User, Enterprise
from .models import Milestone, Portfolio, Project, Sprint, Task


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


class ProjectObjectAuthorizationTests(APITestCase):
    """Another company's projects, tasks and their relations stay out of reach."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Org A', domain='org-a.com')
        self.org_b = Enterprise.objects.create(name='Org B', domain='org-b.com')
        self.owner = User.objects.create_user(
            username='owner_a', email='owner@org-a.com', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='outsider_b', email='outsider@org-b.com', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.project = Project.objects.create(
            name='Org A Secret', key='SEC', created_by=self.owner,
            visibility='TEAM_ONLY',
        )
        self.project.members.add(self.owner)
        self.task = Task.objects.create(project=self.project, title='Org A secret task')
        self.sprint = Sprint.objects.create(
            project=self.project, name='Sprint 1',
            start_date=date.today(), end_date=date.today() + timedelta(days=14),
        )
        self.milestone = Milestone.objects.create(
            project=self.project, name='M1', due_date=date.today() + timedelta(days=30),
        )
        self.portfolio = Portfolio.objects.create(name='Org A Portfolio', owner=self.owner)
        self.own_project = Project.objects.create(
            name='Org B Board', key='ORGB', created_by=self.outsider,
        )
        self.client.force_authenticate(user=self.outsider)

    def test_other_company_project_is_invisible_and_immutable(self):
        self.assertEqual(
            self.client.get(f'/api/projects/projects/{self.project.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/projects/projects/{self.project.id}/',
                {'name': 'Renamed'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/projects/projects/{self.project.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        listed = self.client.get('/api/projects/projects/')
        self.assertNotIn(self.project.id, [p['id'] for p in listed.data])
        self.project.refresh_from_db()
        self.assertEqual(self.project.name, 'Org A Secret')

    def test_other_company_task_is_invisible_and_immutable(self):
        self.assertEqual(
            self.client.get(f'/api/projects/tasks/{self.task.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/projects/tasks/{self.task.id}/',
                {'title': 'Hijacked'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/projects/tasks/{self.task.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertNotIn(
            self.task.id,
            [t['id'] for t in self.client.get('/api/projects/tasks/').data],
        )
        self.task.refresh_from_db()
        self.assertEqual(self.task.title, 'Org A secret task')

    def test_task_cannot_reference_another_projects_sprint_or_milestone(self):
        create_res = self.client.post('/api/projects/tasks/', {
            'project': self.own_project.id,
            'title': 'Linked task',
            'sprint': self.sprint.id,
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)

        own_task = Task.objects.create(project=self.own_project, title='Own task')
        patch_res = self.client.patch(
            f'/api/projects/tasks/{own_task.id}/',
            {'milestone': self.milestone.id}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)

    def test_project_cannot_point_at_foreign_parent_or_portfolio(self):
        create_res = self.client.post('/api/projects/projects/', {
            'name': 'Nested',
            'parent_project': self.project.id,
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)

        patch_res = self.client.patch(
            f'/api/projects/projects/{self.own_project.id}/',
            {'portfolio': self.portfolio.id}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.get(f'/api/projects/portfolios/{self.portfolio.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_member_of_foreign_project_cannot_be_readded_via_own_projects_tasks(self):
        own_task = Task.objects.create(project=self.own_project, title='Own task')
        res = self.client.post('/api/projects/checklists/', {
            'task': self.task.id, 'text': 'injected',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        item = self.client.post('/api/projects/checklists/', {
            'task': own_task.id, 'text': 'mine',
        }, format='json')
        self.assertEqual(item.status_code, status.HTTP_201_CREATED)
        move = self.client.patch(
            f"/api/projects/checklists/{item.data['id']}/",
            {'task': self.task.id}, format='json',
        )
        self.assertEqual(move.status_code, status.HTTP_403_FORBIDDEN)
