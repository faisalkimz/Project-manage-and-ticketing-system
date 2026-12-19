"""Reports and reminders treat a custom done column as done, not only DONE."""
import csv
import io
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from notifications.tasks import check_due_date_reminders
from projects.models import Project, ProjectStatus, Task
from users.models import Enterprise, Team, User


class CustomStatusCountTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Count A', domain='count-a.test')
        self.company_b = Enterprise.objects.create(name='Count B', domain='count-b.test')
        self.user = User.objects.create_user(
            username='count_admin', email='admin@count-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='count_outsider', email='admin@count-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Count Board', key='CNTB', created_by=self.user,
            visibility='PRIVATE',
        )
        self.project.members.add(self.user)
        ProjectStatus.objects.create(
            project=self.project, name='Building', category='IN_PROGRESS', order=1,
        )
        ProjectStatus.objects.create(
            project=self.project, name='Shipped', category='DONE', order=2,
        )
        past = timezone.now() - timedelta(days=2)
        self.todo = Task.objects.create(
            project=self.project, title='To do card', status='TODO',
            assigned_to=self.user, story_points=2, due_date=past,
        )
        self.building = Task.objects.create(
            project=self.project, title='Building card', status='Building',
            assigned_to=self.user, story_points=3, due_date=past,
        )
        self.shipped = Task.objects.create(
            project=self.project, title='Shipped card', status='Shipped',
            assigned_to=self.user, story_points=5, due_date=past,
        )
        self.other_project = Project.objects.create(
            name='Other Board', key='OTHB', created_by=self.outsider,
            visibility='PRIVATE',
        )
        self.other_project.members.add(self.outsider)
        Task.objects.create(
            project=self.other_project, title='Other open card', status='TODO',
            assigned_to=self.outsider, due_date=past,
        )
        self.client.force_authenticate(user=self.user)

    def test_dashboard_open_tasks_use_custom_columns(self):
        res = self.client.get('/api/reports/analytics/dashboard_stats/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['total_tasks'], 3)
        self.assertEqual(res.data['my_open_tasks'], 2)

    def test_project_health_counts_custom_done_and_overdue(self):
        res = self.client.get('/api/reports/analytics/project_health/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        rows = {row['id']: row for row in res.data}
        self.assertNotIn(self.other_project.id, rows)
        row = rows[self.project.id]
        self.assertEqual(row['completed_tasks'], 1)
        self.assertEqual(row['overdue_tasks'], 2)
        self.assertEqual(row['progress'], 33)

    def test_workload_open_counts_skip_custom_done_column(self):
        res = self.client.get('/api/reports/analytics/workload/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        rows = {row['assigned_to__username']: row for row in res.data}
        self.assertNotIn('count_outsider', rows)
        row = rows['count_admin']
        self.assertEqual(row['total_tasks'], 3)
        self.assertEqual(row['open_tasks'], 2)
        self.assertEqual(row['total_points'], 10)
        self.assertEqual(row['open_points'], 5)

    def test_workload_csv_open_counts_skip_custom_done_column(self):
        res = self.client.get('/api/reports/analytics/export_csv/?type=workload')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        rows = list(csv.reader(io.StringIO(res.content.decode())))
        headers = rows[0]
        row = next(r for r in rows[1:] if r[0] == 'count_admin')
        self.assertEqual(row[headers.index('Total Tasks')], '3')
        self.assertEqual(row[headers.index('Open Tasks')], '2')
        self.assertEqual(row[headers.index('Total Story Points')], '10')
        self.assertFalse(any(r and r[0] == 'count_outsider' for r in rows))

    def test_team_workload_open_counts_skip_custom_done_column(self):
        team = Team.objects.create(name='Count Team', enterprise=self.company_a)
        team.members.add(self.user)
        res = self.client.get(f'/api/users/teams/{team.id}/workload/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        row = next(r for r in res.data if r['user_id'] == self.user.id)
        self.assertEqual(row['total_tasks'], 3)
        self.assertEqual(row['open_tasks'], 2)
        self.assertEqual(row['open_points'], 5)

    def test_due_date_reminder_uses_custom_done_column(self):
        soon = timezone.now() + timedelta(hours=2)
        Task.objects.create(
            project=self.project, title='Open custom due', status='Building',
            assigned_to=self.user, due_date=soon,
        )
        Task.objects.create(
            project=self.project, title='Done custom due', status='Shipped',
            assigned_to=self.user, due_date=soon,
        )
        result = check_due_date_reminders()
        self.assertIn('Processed 1 tasks due soon', result)
        self.assertIn('Sent 1 reminders', result)
