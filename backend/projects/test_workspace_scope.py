"""Projects belong to a workspace, and the project list filters by it."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project
from users.models import Enterprise, User, Workspace


class ProjectWorkspaceScopeTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Scope Co', domain='scope.test')
        self.other_company = Enterprise.objects.create(name='Other Co', domain='other.test')
        self.owner = User.objects.create_user(
            username='scope_owner', email='owner@scope.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='scope_colleague', email='colleague@scope.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='scope_outsider', email='owner@other.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.ws_a = Workspace.objects.create(
            name='Alpha', slug='scope-alpha', owner=self.owner, enterprise=self.company,
        )
        self.ws_a.members.add(self.owner, self.colleague)
        self.ws_b = Workspace.objects.create(
            name='Beta', slug='scope-beta', owner=self.owner, enterprise=self.company,
        )
        self.ws_b.members.add(self.owner)
        self.foreign_ws = Workspace.objects.create(
            name='Foreign', slug='scope-foreign', owner=self.outsider,
            enterprise=self.other_company,
        )
        self.foreign_ws.members.add(self.outsider)
        self.client.force_authenticate(user=self.owner)

    def _create(self, name, **extra):
        return self.client.post(
            '/api/projects/projects/', {'name': name, **extra}, format='json',
        )

    def test_create_project_uses_requested_workspace(self):
        res = self._create('Alpha Board', workspace=self.ws_a.id)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        project = Project.objects.get(pk=res.data['id'])
        self.assertEqual(project.workspace_id, self.ws_a.id)
        self.assertEqual(res.data['workspace_name'], 'Alpha')

    def test_create_project_without_workspace_gets_default_workspace(self):
        solo = User.objects.create_user(
            username='scope_solo', email='solo@scope.test',
            password='Password123!', role='ADMIN',
        )
        self.client.force_authenticate(user=solo)
        res = self._create('Solo Board')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        project = Project.objects.get(pk=res.data['id'])
        self.assertIsNotNone(project.workspace_id)
        self.assertEqual(project.workspace.owner_id, solo.id)
        self.assertTrue(project.workspace.members.filter(pk=solo.pk).exists())

    def test_create_project_refuses_foreign_workspace(self):
        res = self._create('Leaky Board', workspace=self.foreign_ws.id)
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN, res.data)
        self.assertFalse(Project.objects.filter(name='Leaky Board').exists())

    def test_list_filters_by_workspace(self):
        in_a = Project.objects.create(
            name='In Alpha', key='ALPH', created_by=self.owner, workspace=self.ws_a,
        )
        in_b = Project.objects.create(
            name='In Beta', key='BETA', created_by=self.owner, workspace=self.ws_b,
        )
        res = self.client.get(f'/api/projects/projects/?workspace={self.ws_a.id}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in res.data], [in_a.id])
        res = self.client.get(f'/api/projects/projects/?workspace={self.ws_b.id}')
        self.assertEqual([row['id'] for row in res.data], [in_b.id])
        res = self.client.get('/api/projects/projects/')
        self.assertEqual(
            sorted(row['id'] for row in res.data), sorted([in_a.id, in_b.id]),
        )

    def test_colleague_sees_workspace_member_projects_only_through_access_rules(self):
        shared = Project.objects.create(
            name='Team Board', key='TEAMB', created_by=self.owner,
            workspace=self.ws_a, visibility='TEAM_ONLY',
        )
        shared.members.add(self.owner, self.colleague)
        secret = Project.objects.create(
            name='Secret Board', key='SECB', created_by=self.owner,
            workspace=self.ws_a, visibility='PRIVATE',
        )
        secret.members.add(self.owner)

        self.client.force_authenticate(user=self.colleague)
        res = self.client.get(f'/api/projects/projects/?workspace={self.ws_a.id}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [row['id'] for row in res.data]
        self.assertIn(shared.id, ids)
        self.assertNotIn(secret.id, ids)

    def test_foreign_user_gets_no_projects_from_another_workspace(self):
        Project.objects.create(
            name='Hidden Board', key='HIDB', created_by=self.owner,
            workspace=self.ws_a, visibility='PUBLIC',
        )
        self.client.force_authenticate(user=self.outsider)
        res = self.client.get(f'/api/projects/projects/?workspace={self.ws_a.id}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])

    def test_update_can_move_project_between_workspaces(self):
        project = Project.objects.create(
            name='Move Board', key='MOVB', created_by=self.owner, workspace=self.ws_a,
        )
        project.members.add(self.owner)
        res = self.client.patch(
            f'/api/projects/projects/{project.id}/',
            {'workspace': self.ws_b.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        project.refresh_from_db()
        self.assertEqual(project.workspace_id, self.ws_b.id)

        res = self.client.patch(
            f'/api/projects/projects/{project.id}/',
            {'workspace': self.foreign_ws.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN, res.data)
        project.refresh_from_db()
        self.assertEqual(project.workspace_id, self.ws_b.id)

    def test_workspace_lists_its_project_count(self):
        Project.objects.create(
            name='Counted Board', key='CNTB', created_by=self.owner, workspace=self.ws_a,
        )
        res = self.client.get(f'/api/users/workspaces/{self.ws_a.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['project_count'], 1)

    def test_duplicate_project_stays_in_the_same_workspace(self):
        project = Project.objects.create(
            name='Copy Source', key='CPSR', created_by=self.owner, workspace=self.ws_a,
        )
        project.members.add(self.owner)
        res = self.client.post(f'/api/projects/projects/{project.id}/duplicate/')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        copy = Project.objects.get(pk=res.data['id'])
        self.assertEqual(copy.workspace_id, self.ws_a.id)
