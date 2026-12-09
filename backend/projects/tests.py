from datetime import date, timedelta

from rest_framework.test import APITestCase
from rest_framework import status
from users.models import User, Enterprise
from .models import (
    Milestone, Portfolio, Project, ProjectCategory, Sprint, Tag, Task,
)


class ProjectCreatorRoleTests(APITestCase):
    """Employees may start a project; guests stay read-only."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='RoleOrg', domain='role.org')
        self.employee = User.objects.create_user(
            username='creator_employee', email='employee@role.org', password='Password123!',
            role='EMPLOYEE', enterprise=self.enterprise,
        )
        self.guest = User.objects.create_user(
            username='creator_guest', email='guest@role.org', password='Password123!',
            role='GUEST', enterprise=self.enterprise,
        )

    def test_employee_can_create_a_project_and_joins_it(self):
        self.client.force_authenticate(user=self.employee)
        res = self.client.post(
            '/api/projects/projects/', {'name': 'Employee Project'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        project = Project.objects.get(pk=res.data['id'])
        self.assertEqual(project.created_by, self.employee)
        self.assertTrue(project.members.filter(pk=self.employee.pk).exists())

    def test_guest_cannot_create_a_project(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.post(
            '/api/projects/projects/', {'name': 'Guest Project'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Project.objects.filter(name='Guest Project').exists())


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


class TaxonomyEnterpriseScopeTests(APITestCase):
    """Project categories and tags are shared or owned by one company."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Org A', domain='tax-a.com')
        self.org_b = Enterprise.objects.create(name='Org B', domain='tax-b.com')
        self.admin_a = User.objects.create_user(
            username='tax_admin_a', email='tax@tax-a.com', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.admin_b = User.objects.create_user(
            username='tax_admin_b', email='tax@tax-b.com', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.category_a = ProjectCategory.objects.create(
            name='Org A category', enterprise=self.org_a,
        )
        self.category_b = ProjectCategory.objects.create(
            name='Org B category', enterprise=self.org_b,
        )
        self.shared_category = ProjectCategory.objects.create(name='Shared category')
        self.tag_a = Tag.objects.create(name='tag-a', enterprise=self.org_a)
        self.tag_b = Tag.objects.create(name='tag-b', enterprise=self.org_b)
        self.shared_tag = Tag.objects.create(name='tag-shared')
        self.project = Project.objects.create(
            name='Org A Board', key='TAXA', created_by=self.admin_a,
        )
        self.client.force_authenticate(user=self.admin_a)

    def test_category_list_is_company_scoped(self):
        res = self.client.get('/api/projects/categories/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertIn(self.category_a.id, ids)
        self.assertIn(self.shared_category.id, ids)
        self.assertNotIn(self.category_b.id, ids)

    def test_tag_list_is_company_scoped(self):
        res = self.client.get('/api/projects/tags/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertIn(self.tag_a.id, ids)
        self.assertIn(self.shared_tag.id, ids)
        self.assertNotIn(self.tag_b.id, ids)

    def test_created_taxonomy_belongs_to_the_callers_company(self):
        category = self.client.post('/api/projects/categories/', {
            'name': 'New category',
            # The client cannot pick a company for the row.
            'enterprise': self.org_b.id,
        }, format='json')
        self.assertEqual(category.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            ProjectCategory.objects.get(id=category.data['id']).enterprise_id,
            self.org_a.id,
        )

        tag = self.client.post('/api/projects/tags/', {
            'name': 'new-tag', 'enterprise': self.org_b.id,
        }, format='json')
        self.assertEqual(tag.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Tag.objects.get(id=tag.data['id']).enterprise_id, self.org_a.id)

    def test_foreign_rows_are_invisible_and_shared_rows_are_platform_managed(self):
        foreign = f'/api/projects/categories/{self.category_b.id}/'
        self.assertEqual(self.client.get(foreign).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(foreign, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        shared = f'/api/projects/categories/{self.shared_category.id}/'
        self.assertEqual(self.client.get(shared).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.patch(shared, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(shared).status_code, status.HTTP_403_FORBIDDEN)
        self.shared_category.refresh_from_db()
        self.assertEqual(self.shared_category.name, 'Shared category')

    def test_project_cannot_reference_another_companys_category(self):
        res = self.client.patch(
            f'/api/projects/projects/{self.project.id}/',
            {'category': self.category_b.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.project.refresh_from_db()
        self.assertIsNone(self.project.category)

        ok = self.client.patch(
            f'/api/projects/projects/{self.project.id}/',
            {'category': self.shared_category.id}, format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)

    def test_task_cannot_reference_another_companys_tag(self):
        res = self.client.post('/api/projects/tasks/', {
            'project': self.project.id,
            'title': 'Tagged task',
            'tags': [self.tag_b.id],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Task.objects.filter(title='Tagged task').exists())

        ok = self.client.post('/api/projects/tasks/', {
            'project': self.project.id,
            'title': 'Tagged with shared',
            'tags': [self.shared_tag.id],
        }, format='json')
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)
