"""Project phases: CRUD, project isolation and soft delete."""
from datetime import date

from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, ProjectPhase, Task
from users.models import Enterprise, User


class ProjectPhaseTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Phase Co', domain='phase.test')
        self.other_company = Enterprise.objects.create(
            name='Other Phase Co', domain='other-phase.test',
        )
        self.admin = User.objects.create_user(
            username='phase_admin', email='admin@phase.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.viewer = User.objects.create_user(
            username='phase_viewer', email='viewer@phase.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='phase_outsider', email='admin@other-phase.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Phase Project', key='PHSE', created_by=self.admin,
        )
        self.project.members.add(self.admin, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role=ProjectMember.Role.VIEWER,
        )
        self.other_project = Project.objects.create(
            name='Other Phase Project', key='OPHS', created_by=self.outsider,
        )
        self.other_project.members.add(self.outsider)
        self.client.force_authenticate(user=self.admin)

    def test_create_list_and_update_phase(self):
        res = self.client.post('/api/projects/phases/', {
            'project': self.project.id,
            'name': 'Discovery',
            'description': 'Find the real problem.',
            'start_date': '2026-01-05',
            'end_date': '2026-01-20',
            'status': ProjectPhase.Status.ACTIVE,
            'order': 1,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        phase_id = res.data['id']
        self.assertEqual(res.data['project_name'], 'Phase Project')

        res = self.client.get(f'/api/projects/phases/?project_id={self.project.id}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in res.data], [phase_id])

        res = self.client.patch(f'/api/projects/phases/{phase_id}/', {
            'name': 'Discovery and design',
            'status': ProjectPhase.Status.COMPLETED,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['status'], ProjectPhase.Status.COMPLETED)

    def test_task_phase_must_belong_to_same_project(self):
        phase = ProjectPhase.objects.create(project=self.project, name='Build')
        other_phase = ProjectPhase.objects.create(
            project=self.other_project, name='Their phase',
        )
        res = self.client.post('/api/projects/tasks/', {
            'project': self.project.id,
            'title': 'Write the API',
            'phase': phase.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['phase'], phase.id)
        task_id = res.data['id']

        res = self.client.patch(f'/api/projects/tasks/{task_id}/', {
            'phase': other_phase.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('phase', res.data)

        res = self.client.get(f'/api/projects/tasks/?phase={phase.id}')
        self.assertEqual([row['id'] for row in res.data], [task_id])

    def test_phase_hidden_from_other_company_and_viewer_cannot_write(self):
        phase = ProjectPhase.objects.create(project=self.project, name='Private plan')
        self.client.force_authenticate(user=self.outsider)
        res = self.client.get(f'/api/projects/phases/?project_id={self.project.id}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])
        res = self.client.post('/api/projects/phases/', {
            'project': self.project.id, 'name': 'Not mine',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.viewer)
        res = self.client.patch(f'/api/projects/phases/{phase.id}/', {
            'name': 'Viewer edit',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        res = self.client.delete(f'/api/projects/phases/{phase.id}/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_phase_soft_delete_and_restore(self):
        phase = ProjectPhase.objects.create(
            project=self.project, name='Launch',
            start_date=date(2026, 2, 1),
        )
        res = self.client.delete(f'/api/projects/phases/{phase.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(
            ProjectPhase.all_objects.filter(
                pk=phase.id, deleted_at__isnull=False,
            ).exists()
        )
        res = self.client.get(f'/api/projects/phases/?project_id={self.project.id}')
        self.assertEqual(res.data, [])

        res = self.client.get('/api/projects/phases/deleted/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        row = next(row for row in res.data if row['id'] == phase.id)
        self.assertEqual(row['name'], 'Launch')
        self.assertEqual(row['project_name'], 'Phase Project')
        self.assertTrue(row['can_restore'])
        self.assertEqual(row['deleted_by_name'], self.admin.username)

        res = self.client.post(f'/api/projects/phases/{phase.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertIsNone(ProjectPhase.objects.get(pk=phase.id).deleted_at)
        res = self.client.get(f'/api/projects/phases/?project_id={self.project.id}')
        self.assertEqual([row['id'] for row in res.data], [phase.id])

    def test_deleted_phase_stays_hidden_from_other_company(self):
        phase = ProjectPhase.objects.create(project=self.project, name='Hidden')
        self.client.delete(f'/api/projects/phases/{phase.id}/')
        self.client.force_authenticate(user=self.outsider)
        res = self.client.get('/api/projects/phases/deleted/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn(phase.id, [row['id'] for row in res.data])
        res = self.client.post(f'/api/projects/phases/{phase.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
