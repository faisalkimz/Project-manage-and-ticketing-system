"""Project dependencies: no loops and no links to projects the caller cannot open."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember
from users.models import Enterprise, User


class ProjectDependencyTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='ProjDeps Co', domain='projdeps.test')
        self.other_company = Enterprise.objects.create(
            name='Other ProjDeps Co', domain='other-projdeps.test',
        )
        self.admin = User.objects.create_user(
            username='projdeps_admin', email='admin@projdeps.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='projdeps_colleague', email='colleague@projdeps.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='projdeps_outsider', email='admin@other-projdeps.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.a = self.make_project('Alpha', 'ALPHA', self.admin)
        self.b = self.make_project('Beta', 'BETA', self.admin)
        self.c = self.make_project('Gamma', 'GAMMA', self.admin)
        self.client.force_authenticate(user=self.admin)

    def make_project(self, name, key, owner, **extra):
        project = Project.objects.create(
            name=name, key=key, created_by=owner, **extra,
        )
        project.members.add(owner)
        return project

    def add_dependency(self, project, target):
        return self.client.post(
            f'/api/projects/projects/{project.id}/toggle_dependency/',
            {'target_id': target.id, 'action': 'add'}, format='json',
        )

    def test_self_dependency_is_refused(self):
        res = self.add_dependency(self.a, self.a)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(self.a.dependencies.exists())

    def test_direct_two_project_loop_is_refused(self):
        res = self.add_dependency(self.a, self.b)
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

        res = self.add_dependency(self.b, self.a)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(self.b.dependencies.exists())

    def test_indirect_project_loop_is_refused(self):
        self.add_dependency(self.a, self.b)
        self.add_dependency(self.b, self.c)

        res = self.add_dependency(self.c, self.a)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('error', res.data)
        self.assertFalse(self.c.dependencies.exists())

        res = self.add_dependency(self.c, self.b)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(self.c.dependencies.exists())

    def test_valid_chain_is_allowed_and_a_link_can_be_removed(self):
        self.assertEqual(self.add_dependency(self.a, self.b).status_code, 200)
        self.assertEqual(self.add_dependency(self.b, self.c).status_code, 200)
        # Saving an existing link again is not a loop.
        self.assertEqual(self.add_dependency(self.a, self.b).status_code, 200)
        self.assertEqual(
            set(self.a.dependencies.values_list('id', flat=True)), {self.b.id},
        )

        res = self.client.post(
            f'/api/projects/projects/{self.a.id}/toggle_dependency/',
            {'target_id': self.b.id, 'action': 'remove'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertFalse(self.a.dependencies.exists())

    def test_serializer_patch_refuses_loop_and_saves_no_link(self):
        self.a.dependencies.add(self.b)
        self.b.dependencies.add(self.c)

        res = self.client.patch(
            f'/api/projects/projects/{self.c.id}/',
            {'dependencies': [self.a.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, res.data)
        self.assertIn('dependencies', res.data)
        self.assertFalse(self.c.dependencies.exists())

    def test_serializer_patch_refuses_self_dependency(self):
        res = self.client.patch(
            f'/api/projects/projects/{self.a.id}/',
            {'dependencies': [self.a.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, res.data)
        self.assertFalse(self.a.dependencies.exists())

    def test_serializer_patch_accepts_a_valid_dependency(self):
        res = self.client.patch(
            f'/api/projects/projects/{self.a.id}/',
            {'dependencies': [self.b.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(
            set(self.a.dependencies.values_list('id', flat=True)), {self.b.id},
        )

    def test_another_company_cannot_be_linked_or_discovered(self):
        their_project = self.make_project('Theirs', 'THEIR', self.outsider)
        self.a.dependencies.add(self.b)

        # Their admin cannot point their project at ours through the serializer.
        self.client.force_authenticate(user=self.outsider)
        res = self.client.patch(
            f'/api/projects/projects/{their_project.id}/',
            {'dependencies': [self.a.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(their_project.dependencies.exists())

        # Their admin cannot point it at ours through toggle_dependency.
        res = self.add_dependency(their_project, self.a)
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(their_project.dependencies.exists())

        # Their admin cannot open our project.
        res = self.client.get(f'/api/projects/projects/{self.a.id}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

        self.client.force_authenticate(user=self.admin)
        detail = self.client.get(f'/api/projects/projects/{self.a.id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        ids = [row['id'] for row in detail.data['dependencies_details']]
        self.assertEqual(ids, [self.b.id])
        self.assertNotIn(their_project.id, ids)

        # Our admin cannot link to their project either.
        res = self.client.patch(
            f'/api/projects/projects/{self.a.id}/',
            {'dependencies': [their_project.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        res = self.add_dependency(self.a, their_project)
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_private_project_of_a_colleague_cannot_be_linked(self):
        private = self.make_project(
            'Secret', 'SEC', self.admin, visibility='PRIVATE',
        )
        # The colleague is in the company but is not a member of this project.
        self.client.force_authenticate(user=self.colleague)
        self.colleague_project = self.make_project(
            'Colleague Board', 'COL', self.colleague,
        )

        res = self.client.patch(
            f'/api/projects/projects/{self.colleague_project.id}/',
            {'dependencies': [private.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(self.colleague_project.dependencies.exists())

        res = self.add_dependency(self.colleague_project, private)
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(self.colleague_project.dependencies.exists())

    def test_project_viewer_cannot_change_dependencies(self):
        self.a.members.add(self.colleague)
        ProjectMember.objects.create(
            project=self.a, user=self.colleague, role=ProjectMember.Role.VIEWER,
        )
        self.client.force_authenticate(user=self.colleague)

        res = self.add_dependency(self.a, self.b)
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(self.a.dependencies.exists())
