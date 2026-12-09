import csv
import io

from rest_framework.test import APITestCase
from rest_framework import status

from projects.models import Project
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
