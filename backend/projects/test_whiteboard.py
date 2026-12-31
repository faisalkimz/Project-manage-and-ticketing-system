"""Project whiteboard: saved shapes, access rules and validation."""
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import AuditLog
from projects.models import Project, ProjectMember, Whiteboard
from users.models import Enterprise, User


class ProjectWhiteboardTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Board Co', domain='board.test')
        self.other_company = Enterprise.objects.create(name='Other Co', domain='other.test')
        self.admin = User.objects.create_user(
            username='board_admin', email='admin@board.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.viewer = User.objects.create_user(
            username='board_viewer', email='viewer@board.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='board_outsider', email='admin@other.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Whiteboard Board', key='WBRD', created_by=self.admin,
        )
        self.project.members.add(self.admin, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role=ProjectMember.Role.VIEWER,
        )
        self.client.force_authenticate(user=self.admin)

    def url(self):
        return f'/api/projects/projects/{self.project.id}/whiteboard/'

    def shapes(self):
        return [
            {
                'id': 'shape_a', 'type': 'rect', 'x': 40, 'y': 60,
                'w': 200, 'h': 100, 'color': '#3B54D6', 'strokeWidth': 2,
            },
            {
                'id': 'shape_b', 'type': 'note', 'x': 300, 'y': 80,
                'w': 180, 'h': 110, 'text': 'Next step',
            },
            {
                'id': 'shape_c', 'type': 'pen',
                'points': [[10, 10], [20, 25], [35, 18]],
            },
            {
                'id': 'shape_d', 'type': 'text', 'x': 80, 'y': 200,
                'text': 'Plan', 'fontSize': 24,
            },
            {
                'id': 'shape_e', 'type': 'arrow', 'x': 10, 'y': 10,
                'w': 80, 'h': 40,
            },
            {
                'id': 'shape_f', 'type': 'ellipse', 'x': 120, 'y': 120,
                'w': 90, 'h': 60,
            },
        ]

    def test_empty_board_returns_no_shapes(self):
        res = self.client.get(self.url())
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['shapes'], [])
        self.assertTrue(res.data['can_edit'])
        self.assertEqual(res.data['updated_by_username'], '')

    def test_put_saves_shapes_and_get_returns_them(self):
        res = self.client.put(self.url(), {'shapes': self.shapes()}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['updated_by_username'], 'board_admin')
        self.assertTrue(res.data['updated_at'])
        saved = Whiteboard.objects.get(project=self.project)
        self.assertEqual(len(saved.shapes), 6)
        self.assertEqual(saved.shapes[0]['color'], '#3b54d6')
        self.assertEqual(saved.shapes[1]['color'], '#FDE68A')
        self.assertEqual(saved.shapes[2]['points'][1], [20, 25])
        self.assertTrue(
            AuditLog.objects.filter(
                action='UPDATE_WHITEBOARD', details__project=self.project.id,
            ).exists()
        )

        res = self.client.get(self.url())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data['shapes']), 6)
        self.assertEqual(res.data['shapes'][3]['text'], 'Plan')
        self.assertEqual(res.data['shapes'][5]['type'], 'ellipse')

    def test_second_save_replaces_shapes_on_same_board(self):
        self.client.put(self.url(), {'shapes': self.shapes()}, format='json')
        res = self.client.put(
            self.url(), {'shapes': [self.shapes()[0]]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(Whiteboard.objects.filter(project=self.project).count(), 1)
        self.assertEqual(len(res.data['shapes']), 1)

    def test_viewer_can_read_but_not_save(self):
        self.client.force_authenticate(user=self.viewer)
        res = self.client.get(self.url())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data['can_edit'])
        res = self.client.put(self.url(), {'shapes': self.shapes()}, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Whiteboard.objects.filter(project=self.project).exists())

    def test_other_company_cannot_read_or_save(self):
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(self.url()).status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.put(self.url(), {'shapes': self.shapes()}, format='json')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_bad_shapes_are_refused(self):
        bad_payloads = [
            {'other': []},
            {'shapes': 'not a list'},
            {'shapes': [{'type': 'unknown'}]},
            {'shapes': [{'type': 'pen', 'points': [[1, 2]]}]},
            {'shapes': [{'type': 'pen', 'points': [[1, 'x'], [2, 3]]}]},
            {'shapes': [{'type': 'rect', 'x': 'left', 'y': 0, 'w': 10, 'h': 10}]},
            {'shapes': [{'type': 'text', 'x': 0, 'y': 0, 'text': 'ok', 'fontSize': 500}]},
            {'shapes': [{'id': 'a', 'type': 'rect', 'x': 0, 'y': 0, 'w': 10, 'h': 10}] * 501},
        ]
        for payload in bad_payloads:
            res = self.client.put(self.url(), payload, format='json')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, payload)
            self.assertIn('shapes', res.data)
        self.assertFalse(Whiteboard.objects.filter(project=self.project).exists())
