"""Report and list endpoints accept the same start_date and end_date filters."""
from datetime import date, datetime

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectRisk, Sprint, Task
from timetracking.models import TimeEntry
from users.models import Enterprise, User


class ReportDateFilterTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='FilterOrg', domain='filter.test')
        self.user = User.objects.create_user(
            username='filter_user', email='filter@filter.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.project = Project.objects.create(name='Filter Project', created_by=self.user)
        self.sprint = Sprint.objects.create(
            project=self.project, name='January sprint', status='COMPLETED',
            start_date=date(2026, 1, 1), end_date=date(2026, 1, 10),
        )
        self.task = Task.objects.create(
            project=self.project, title='Done task', status='DONE', story_points=8,
        )
        self.client.force_authenticate(user=self.user)

    def test_velocity_filters_sprints_by_end_date(self):
        res = self.client.get(
            f'/api/reports/analytics/velocity/?project_id={self.project.id}'
            '&start_date=2026-01-05&end_date=2026-01-31',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['sprint'] for row in res.data], ['January sprint'])
        res = self.client.get(
            f'/api/reports/analytics/velocity/?project_id={self.project.id}'
            '&start_date=2026-02-01',
        )
        self.assertEqual(res.data, [])

    def test_burndown_and_burnup_show_only_days_in_range(self):
        res = self.client.get(
            f'/api/reports/analytics/burndown/?sprint_id={self.sprint.id}'
            '&start_date=2026-01-02&end_date=2026-01-04',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [day['day'] for day in res.data['ideal']],
            ['2026-01-02', '2026-01-03', '2026-01-04'],
        )
        self.assertEqual(
            [day['day'] for day in res.data['actual']],
            ['2026-01-02', '2026-01-03', '2026-01-04'],
        )
        res = self.client.get(
            f'/api/reports/analytics/burnup/?sprint_id={self.sprint.id}'
            '&start_date=2026-01-08&end_date=2026-01-10',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [day['day'] for day in res.data],
            ['2026-01-08', '2026-01-09', '2026-01-10'],
        )

    def test_bad_dates_are_refused(self):
        res = self.client.get(
            f'/api/reports/analytics/burndown/?sprint_id={self.sprint.id}&start_date=bad',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        res = self.client.get(
            f'/api/reports/analytics/velocity/?project_id={self.project.id}'
            '&start_date=2026-02-01&end_date=2026-01-01',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_time_entries_filter_by_start_date(self):
        def at(day):
            return timezone.make_aware(datetime(2026, 1, day, 9, 0))

        early = TimeEntry.objects.create(
            user=self.user, project=self.project, start_time=at(2),
            end_time=at(2).replace(hour=10), duration_minutes=60,
        )
        late = TimeEntry.objects.create(
            user=self.user, project=self.project, start_time=at(8),
            end_time=at(8).replace(hour=10), duration_minutes=60,
        )
        res = self.client.get(
            '/api/timetracking/entries/?start_date=2026-01-05&end_date=2026-01-10',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [row['id'] for row in res.data]
        self.assertIn(late.id, ids)
        self.assertNotIn(early.id, ids)
        res = self.client.get('/api/timetracking/entries/?end_date=not-a-date')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_risks_filter_by_created_date(self):
        early = ProjectRisk.objects.create(project=self.project, title='Early risk')
        late = ProjectRisk.objects.create(project=self.project, title='Late risk')
        ProjectRisk.objects.filter(pk=early.pk).update(
            created_at=timezone.make_aware(datetime(2026, 1, 2, 9, 0)),
        )
        ProjectRisk.objects.filter(pk=late.pk).update(
            created_at=timezone.make_aware(datetime(2026, 1, 8, 9, 0)),
        )
        res = self.client.get(
            '/api/projects/risks/?start_date=2026-01-05&end_date=2026-01-10',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['title'] for row in res.data], ['Late risk'])
        res = self.client.get('/api/projects/risks/?start_date=bad')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
