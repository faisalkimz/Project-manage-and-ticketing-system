"""Custom dashboard layouts accept presets and configurable widgets."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Report
from users.models import Enterprise, User


class CustomDashboardLayoutTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Dash Org', domain='dash-org.test')
        self.admin = User.objects.create_user(
            username='dash_admin', email='admin@dash-org.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='dash_colleague', email='colleague@dash-org.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.client.force_authenticate(user=self.admin)
        self.url = '/api/projects/reports/'

    def _payload(self, config):
        return {
            'name': 'Ops dashboard',
            'report_type': 'DASHBOARD',
            'description': 'Custom widgets for operations',
            'config': config,
        }

    def test_saves_preset_and_custom_widgets(self):
        config = {
            'widgets': ['task_status', 'time_summary'],
            'custom_widgets': [
                {
                    'id': 'custom-1', 'title': 'Tickets by status',
                    'metric': 'tickets_by_status', 'chart_type': 'donut',
                    'color': 'emerald',
                },
                {
                    'id': 'custom-2', 'title': 'Open tickets',
                    'metric': 'open_tickets', 'chart_type': 'number',
                    'color': 'indigo',
                },
            ],
        }
        res = self.client.post(self.url, self._payload(config), format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        report = Report.objects.get(pk=res.data['id'])
        self.assertEqual(report.created_by, self.admin)
        self.assertEqual(report.config, config)

        listed = self.client.get(self.url)
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [report.id])

        self.client.force_authenticate(user=self.colleague)
        self.assertEqual(self.client.get(self.url).data, [])
        self.assertEqual(
            self.client.get(f'{self.url}{report.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_patch_updates_widget_setup(self):
        created = self.client.post(
            self.url, self._payload({'widgets': ['task_status']}), format='json',
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        config = {
            'widgets': ['task_status'],
            'custom_widgets': [{
                'id': 'custom-1', 'title': 'Projects by status',
                'metric': 'projects_by_status', 'chart_type': 'bar',
                'color': 'sky',
            }],
        }
        res = self.client.patch(
            f"{self.url}{created.data['id']}/", {'config': config}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(Report.objects.get(pk=created.data['id']).config, config)

    def test_rejects_unknown_or_malformed_widget_setup(self):
        bad_configs = [
            {'widgets': ['not_a_widget']},
            {'widgets': 'task_status'},
            {'widgets': [], 'custom_widgets': 'bad'},
            {'widgets': [], 'custom_widgets': ['bad']},
            {'widgets': [], 'custom_widgets': [{'title': 'No metric'}]},
            {'widgets': [], 'custom_widgets': [{
                'title': 'Bad metric', 'metric': 'nope', 'chart_type': 'bar', 'color': 'indigo',
            }]},
            {'widgets': [], 'custom_widgets': [{
                'title': 'Bad chart', 'metric': 'tasks_by_status', 'chart_type': 'radar', 'color': 'indigo',
            }]},
            {'widgets': [], 'custom_widgets': [{
                'title': 'Bad color', 'metric': 'tasks_by_status', 'chart_type': 'bar', 'color': 'black',
            }]},
            {'widgets': [], 'custom_widgets': [{
                'title': ' ', 'metric': 'tasks_by_status', 'chart_type': 'bar', 'color': 'indigo',
            }]},
        ]
        for config in bad_configs:
            with self.subTest(config=config):
                res = self.client.post(self.url, self._payload(config), format='json')
                self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, res.data)
                self.assertIn('config', res.data)
        self.assertEqual(Report.objects.count(), 0)
