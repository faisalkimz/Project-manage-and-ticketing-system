import csv
import io

from datetime import datetime, timezone as dt_timezone

from rest_framework.test import APITestCase
from rest_framework import status

from projects.models import Project, ProjectRisk, Task
from timetracking.models import TimeEntry
from users.models import Enterprise, Team, User


class ReportScopeTests(APITestCase):
    """Reports must not reveal a colleague's PRIVATE project."""

    def setUp(self):
        self.company = Enterprise.objects.create(name='Reports Co', domain='reports.test')
        self.owner = User.objects.create_user(
            username='report_owner', email='owner@reports.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='report_colleague', email='colleague@reports.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.team = Team.objects.create(name='Reports Team', enterprise=self.company)
        self.team.members.add(self.owner)
        self.project = Project.objects.create(
            name='Secret Roadmap', key='SCRT', created_by=self.owner,
            visibility='PRIVATE', team=self.team,
        )
        self.project.members.add(self.owner)
        self.public_project = Project.objects.create(
            name='Shared Roadmap', key='SHRD', created_by=self.owner,
            visibility='TEAM_ONLY', team=self.team,
        )
        self.public_project.members.add(self.owner, self.colleague)
        self.client.force_authenticate(user=self.colleague)

    def test_project_health_hides_private_projects(self):
        res = self.client.get('/api/reports/analytics/project_health/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [row['id'] for row in res.data]
        self.assertNotIn(self.project.id, ids)
        self.assertIn(self.public_project.id, ids)

    def test_dashboard_stats_count_only_visible_projects(self):
        res = self.client.get('/api/reports/analytics/dashboard_stats/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['total_projects'], 1)

    def test_csv_export_does_not_include_private_projects(self):
        res = self.client.get('/api/reports/analytics/export_csv/?type=projects')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        body = res.content.decode()
        self.assertNotIn('Secret Roadmap', body)
        self.assertIn('Shared Roadmap', body)

class ReportDateRangeAndRiskTests(APITestCase):
    """Reports accept a date range and include budgets and stored risks."""

    def setUp(self):
        self.company = Enterprise.objects.create(name='Range Co', domain='range.test')
        self.other_company = Enterprise.objects.create(name='Other Range Co', domain='other-range.test')
        self.user = User.objects.create_user(
            username='range_user', email='user@range.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.stranger = User.objects.create_user(
            username='range_stranger', email='user@other-range.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Range Project', key='RANGE', created_by=self.user,
            visibility='TEAM_ONLY', start_date='2026-01-10',
            budget='1000.00', budget_currency='USD', actual_cost='250.00',
        )
        self.project.members.add(self.user)
        self.other_project = Project.objects.create(
            name="Stranger's Project", key='STRG', created_by=self.stranger,
            start_date='2026-01-10',
        )
        self.other_project.members.add(self.stranger)
        self.old_task = Task.objects.create(project=self.project, title='Old task')
        self.new_task = Task.objects.create(project=self.project, title='New task')
        Task.objects.filter(pk=self.old_task.pk).update(
            created_at=datetime(2026, 1, 5, 12, 0, tzinfo=dt_timezone.utc),
        )
        Task.objects.filter(pk=self.new_task.pk).update(
            created_at=datetime(2026, 2, 5, 12, 0, tzinfo=dt_timezone.utc),
        )
        self.risk = ProjectRisk.objects.create(
            project=self.project, title='Late delivery', probability=4, impact=4,
            owner=self.user, created_by=self.user,
        )
        ProjectRisk.objects.filter(pk=self.risk.pk).update(
            created_at=datetime(2026, 1, 20, 9, 0, tzinfo=dt_timezone.utc),
        )
        self.stranger_risk = ProjectRisk.objects.create(
            project=self.other_project, title='Hidden risk', created_by=self.stranger,
        )
        self.client.force_authenticate(user=self.user)

    def test_bad_date_range_is_refused(self):
        for params in (
            '?type=tasks&start_date=not-a-date',
            '?type=tasks&start_date=2026-02-01&end_date=2026-01-01',
        ):
            with self.subTest(params=params):
                res = self.client.get('/api/reports/analytics/export_csv/' + params)
                self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
                res = self.client.get('/api/reports/analytics/dashboard_stats/' + params)
                self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_task_csv_uses_the_created_date_range(self):
        res = self.client.get(
            '/api/reports/analytics/export_csv/?type=tasks'
            '&start_date=2026-01-01&end_date=2026-01-31',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        body = res.content.decode()
        self.assertIn('Old task', body)
        self.assertNotIn('New task', body)

    def test_project_csv_has_budget_columns_and_uses_start_date_range(self):
        inside = self.client.get(
            '/api/reports/analytics/export_csv/?type=projects'
            '&start_date=2026-01-01&end_date=2026-01-31',
        )
        self.assertEqual(inside.status_code, status.HTTP_200_OK)
        rows = list(csv.reader(io.StringIO(inside.content.decode())))
        headers = rows[0]
        self.assertIn('Budget', headers)
        self.assertIn('Actual Cost', headers)
        row = next(r for r in rows[1:] if r[1] == 'Range Project')
        self.assertEqual(row[headers.index('Budget')], '1000.00')
        self.assertEqual(row[headers.index('Actual Cost')], '250.00')
        self.assertEqual(row[headers.index('Currency')], 'USD')

        outside = self.client.get(
            '/api/reports/analytics/export_csv/?type=projects'
            '&start_date=2026-03-01&end_date=2026-03-31',
        )
        self.assertNotIn('Range Project', outside.content.decode())

    def test_project_csv_adds_billable_time_cost(self):
        self.client.patch(
            f'/api/projects/projects/{self.project.id}/',
            {'hourly_rate': '40.00'}, format='json',
        )
        TimeEntry.objects.create(
            project=self.project, user=self.user, duration_minutes=90, is_billable=True,
        )
        res = self.client.get('/api/reports/analytics/export_csv/?type=projects')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        rows = list(csv.reader(io.StringIO(res.content.decode())))
        headers = rows[0]
        row = next(r for r in rows[1:] if r[1] == 'Range Project')
        self.assertEqual(row[headers.index('Hourly Rate')], '40.00')
        self.assertEqual(row[headers.index('Time Cost')], '60.00')
        self.assertEqual(row[headers.index('Other Costs')], '250.00')
        self.assertEqual(row[headers.index('Actual Cost')], '310.00')

    def test_risk_csv_is_scoped_and_uses_the_date_range(self):
        res = self.client.get(
            '/api/reports/analytics/export_csv/?type=risks'
            '&start_date=2026-01-01&end_date=2026-01-31',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        body = res.content.decode()
        self.assertIn('Late delivery', body)
        self.assertIn('16', body)
        self.assertNotIn('Hidden risk', body)

        outside = self.client.get(
            '/api/reports/analytics/export_csv/?type=risks&start_date=2026-03-01',
        )
        self.assertNotIn('Late delivery', outside.content.decode())

    def test_risk_pdf_export_works_for_a_date_range(self):
        res = self.client.get(
            '/api/reports/analytics/export_pdf/?type=risks'
            '&start_date=2026-01-01&end_date=2026-01-31',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res['Content-Type'], 'application/pdf')

    def test_dashboard_stats_use_the_task_date_range(self):
        res = self.client.get(
            '/api/reports/analytics/dashboard_stats/'
            '?start_date=2026-01-01&end_date=2026-01-31',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['total_tasks'], 1)


class CsvFormulaInjectionTests(APITestCase):
    """A user-controlled cell must not run as a formula in a spreadsheet.

    Excel and Sheets execute a cell that starts with "=", so a project name is
    a formula waiting to happen. The export must hand the value over as text.
    """

    PAYLOAD = '=HYPERLINK("http://evil.test","open")'

    def setUp(self):
        self.company = Enterprise.objects.create(name='Formula Co', domain='formula.test')
        self.user = User.objects.create_user(
            username='formula_user', email='formula@formula.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.project = Project.objects.create(
            name=self.PAYLOAD, key='FORM', created_by=self.user,
            visibility='PUBLIC',
        )
        self.project.members.add(self.user)
        self.client.force_authenticate(user=self.user)

    def test_project_name_is_exported_as_text(self):
        res = self.client.get('/api/reports/analytics/export_csv/?type=projects')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        rows = list(csv.reader(io.StringIO(res.content.decode())))
        names = [row[1] for row in rows[1:] if len(row) > 1]
        self.assertIn("'" + self.PAYLOAD, names)
        self.assertNotIn(self.PAYLOAD, names)
