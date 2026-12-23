"""Team and executive dashboards show scoped, real work data."""
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectRisk, Task
from tickets.models import Ticket
from users.models import Enterprise, Team, User


class RoleDashboardTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Role Dash Co', domain='roledash.test')
        self.other_company = Enterprise.objects.create(
            name='Other Role Dash Co', domain='other-roledash.test',
        )
        self.admin = User.objects.create_user(
            username='roledash_admin', email='admin@roledash.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.manager = User.objects.create_user(
            username='roledash_manager', email='manager@roledash.test',
            password='Password123!', role='MANAGER', enterprise=self.company,
        )
        self.member = User.objects.create_user(
            username='roledash_member', email='member@roledash.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='roledash_out', email='out@other-roledash.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.team = Team.objects.create(name='Delivery Team', enterprise=self.company)
        self.team.members.add(self.admin, self.manager, self.member)

        self.visible = Project.objects.create(
            name='Visible Project', key='VIS', created_by=self.admin,
            visibility='PUBLIC', team=self.team, status='ACTIVE',
            health_status='AT_RISK', budget='1000.00', actual_cost='250.00',
        )
        self.visible.members.add(self.admin, self.manager, self.member)
        self.private = Project.objects.create(
            name='Private Project', key='PRIV', created_by=self.admin,
            visibility='PRIVATE', status='COMPLETED', health_status='HEALTHY',
            budget='500.00', actual_cost='100.00',
        )
        self.private.members.add(self.admin)
        self.other_project = Project.objects.create(
            name='Other Company Project', key='OTH', created_by=self.outsider,
            visibility='PUBLIC', status='ACTIVE', budget='9000.00', actual_cost='8000.00',
        )
        self.other_project.members.add(self.outsider)

        Task.objects.create(
            project=self.visible, title='Overdue work', assigned_to=self.member,
            due_date=timezone.now() - timedelta(days=1),
        )
        Task.objects.create(
            project=self.visible, title='Todo work', assigned_to=self.manager,
            status='TODO',
        )
        Task.objects.create(
            project=self.visible, title='Done work', assigned_to=self.member,
            status='DONE',
        )
        Task.objects.create(project=self.private, title='Private work', assigned_to=self.admin)
        Task.objects.create(
            project=self.other_project, title='Other work', assigned_to=self.outsider,
        )

        Ticket.objects.create(
            title='Open ticket', description='Need help',
            submitted_by=self.member, status='OPEN',
        )
        Ticket.objects.create(
            title='Closed ticket', description='Done',
            submitted_by=self.member, status='CLOSED',
        )
        Ticket.objects.create(
            title='Late ticket', description='SLA risk',
            submitted_by=self.manager, status='IN_PROGRESS', sla_breached=True,
        )
        Ticket.objects.create(
            title='Other company ticket', description='Elsewhere',
            submitted_by=self.outsider, status='OPEN', sla_breached=True,
        )

        self.risk = ProjectRisk.objects.create(
            project=self.visible, title='Visible risk', probability=4, impact=5,
            owner=self.admin, created_by=self.admin,
        )
        ProjectRisk.objects.create(
            project=self.other_project, title='Other risk', probability=5, impact=5,
            owner=self.outsider, created_by=self.outsider,
        )

    def test_team_dashboard_shows_only_accessible_work(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.get('/api/reports/analytics/team_dashboard/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        summary = res.data['summary']
        self.assertEqual(summary['projects'], 1)
        self.assertEqual(summary['active_projects'], 1)
        self.assertEqual(summary['open_tasks'], 2)
        self.assertEqual(summary['overdue_tasks'], 1)
        self.assertEqual(summary['open_tickets'], 2)
        self.assertEqual(summary['sla_breached_tickets'], 1)

        self.assertEqual(
            [row['id'] for row in res.data['project_health']],
            [self.visible.id],
        )
        status_counts = {row['status']: row['count'] for row in res.data['tasks_by_status']}
        self.assertEqual(status_counts, {'TODO': 2, 'DONE': 1})
        workload = {
            row['assigned_to__username']: row for row in res.data['workload']
        }
        self.assertEqual(workload['roledash_member']['open_tasks'], 1)
        self.assertEqual(workload['roledash_member']['total_tasks'], 2)
        self.assertEqual(workload['roledash_manager']['open_tasks'], 1)
        self.assertNotIn('roledash_admin', workload)

    def test_team_dashboard_isolates_another_company(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.get('/api/reports/analytics/team_dashboard/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['summary']['projects'], 1)
        self.assertEqual(res.data['summary']['open_tasks'], 1)
        self.assertEqual(res.data['summary']['open_tickets'], 1)
        self.assertEqual(
            [row['id'] for row in res.data['project_health']],
            [self.other_project.id],
        )

    def test_executive_dashboard_requires_a_manager_role(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.get('/api/reports/analytics/executive_dashboard/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.manager)
        res = self.client.get('/api/reports/analytics/executive_dashboard/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['summary']['total_projects'], 1)

    def test_executive_dashboard_shows_portfolio_summary_and_hides_other_company(self):
        self.client.force_authenticate(user=self.admin)
        res = self.client.get('/api/reports/analytics/executive_dashboard/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        summary = res.data['summary']
        self.assertEqual(summary['total_projects'], 2)
        self.assertEqual(summary['active_projects'], 1)
        self.assertEqual(summary['completed_projects'], 1)
        self.assertEqual(summary['projects_at_risk'], 1)
        self.assertEqual(summary['total_budget'], 1500.0)
        self.assertEqual(summary['total_actual_cost'], 350.0)
        self.assertEqual(summary['total_tasks'], 4)
        self.assertEqual(summary['completed_tasks'], 1)
        self.assertEqual(summary['completion_rate'], 25)
        self.assertEqual(summary['overdue_tasks'], 1)
        self.assertEqual(summary['open_tickets'], 2)
        self.assertEqual(summary['sla_breached_tickets'], 1)
        self.assertEqual(summary['team_members'], 3)

        self.assertEqual(
            [row['id'] for row in res.data['projects_at_risk']],
            [self.visible.id],
        )
        self.assertEqual(
            {row['status']: row['count'] for row in res.data['projects_by_status']},
            {'ACTIVE': 1, 'COMPLETED': 1},
        )
        self.assertEqual(
            [risk['title'] for risk in res.data['top_risks']],
            ['Visible risk'],
        )
        self.assertEqual(res.data['top_risks'][0]['project_id'], self.visible.id)
        self.assertNotIn('Other Company Project', str(res.data))
        self.assertNotIn('Other risk', str(res.data))
