from datetime import datetime, time, timedelta, timezone as dt_timezone

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, Task
from users.models import Enterprise, User
from .models import ResourceHoliday, TimeEntry, Timesheet, WorkSchedule


def at(day, hour):
    return datetime(2026, 1, day, hour, tzinfo=dt_timezone.utc)


class HolidayTimesheetCapacityTests(APITestCase):
    def setUp(self):
        self.org = Enterprise.objects.create(name='Holiday Org', domain='holiday.test')
        self.member = User.objects.create_user(
            username='holiday_member', email='member@holiday.test',
            password='Password123!', role='MEMBER', enterprise=self.org,
        )
        WorkSchedule.objects.create(
            user=self.member, daily_capacity_hours=8, work_days='0,1,2,3,4',
        )

    def _submit(self, week_start):
        self.client.force_authenticate(user=self.member)
        return self.client.post(
            '/api/timetracking/timesheets/submit/',
            {'week_start': week_start}, format='json',
        )

    def test_holidays_reduce_weekly_timesheet_capacity(self):
        ResourceHoliday.objects.create(
            user=self.member, name='Leave',
            start_date='2026-01-05', end_date='2026-01-06',
        )
        entry = TimeEntry.objects.create(
            user=self.member, start_time=at(7, 9),
            duration_minutes=24 * 60 + 1,
        )
        over = self._submit('2026-01-05')
        self.assertEqual(over.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('24 hours', over.data['error'])
        self.assertFalse(Timesheet.objects.filter(user=self.member).exists())

        entry.duration_minutes = 24 * 60
        entry.save()
        ok = self._submit('2026-01-05')
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED, ok.data)

    def test_holiday_on_non_working_day_keeps_capacity(self):
        ResourceHoliday.objects.create(
            user=self.member, name='Weekend',
            start_date='2026-01-10', end_date='2026-01-11',
        )
        TimeEntry.objects.create(
            user=self.member, start_time=at(7, 9), duration_minutes=40 * 60,
        )
        res = self._submit('2026-01-05')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)


class WorkloadHolidayCapacityTests(APITestCase):
    def setUp(self):
        self.org = Enterprise.objects.create(name='Workload Org', domain='workload.test')
        self.owner = User.objects.create_user(
            username='workload_owner', email='owner@workload.test',
            password='Password123!', role='ADMIN', enterprise=self.org,
        )
        self.member = User.objects.create_user(
            username='workload_member', email='member@workload.test',
            password='Password123!', role='MEMBER', enterprise=self.org,
        )
        self.idle = User.objects.create_user(
            username='workload_idle', email='idle@workload.test',
            password='Password123!', role='MEMBER', enterprise=self.org,
        )
        self.project = Project.objects.create(
            name='Workload Project', key='WLP', created_by=self.owner,
        )
        self.project.members.add(self.owner, self.member, self.idle)
        Task.objects.create(
            project=self.project, title='Assigned work', assigned_to=self.member,
        )
        today = timezone.localdate()
        monday = today - timedelta(days=today.weekday())
        for user in (self.member, self.idle):
            WorkSchedule.objects.create(
                user=user, daily_capacity_hours=8, work_days='0,1,2,3,4',
            )
            ResourceHoliday.objects.create(
                user=user, name='Leave',
                start_date=monday, end_date=monday + timedelta(days=1),
            )
        self.client.force_authenticate(user=self.owner)

    def test_workload_api_reports_capacity_after_holidays(self):
        res = self.client.get('/api/reports/analytics/workload/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        row = next(
            item for item in res.data if item['assigned_to__id'] == self.member.id
        )
        self.assertEqual(row['capacity_hours'], 24.0)
        self.assertEqual(row['scheduled_hours'], 40.0)
        self.assertEqual(row['holiday_days'], 2)

    def test_project_workload_includes_members_without_tasks(self):
        res = self.client.get(
            f'/api/reports/analytics/workload/?project_id={self.project.id}'
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        row = next(
            item for item in res.data if item['assigned_to__id'] == self.idle.id
        )
        self.assertEqual(row['total_tasks'], 0)
        self.assertEqual(row['capacity_hours'], 24.0)
        self.assertEqual(row['scheduled_hours'], 40.0)
        self.assertEqual(row['holiday_days'], 2)

    def test_workload_api_flags_over_allocation(self):
        TimeEntry.objects.create(
            user=self.member,
            start_time=timezone.make_aware(
                datetime.combine(timezone.localdate(), time(9, 0))
            ),
            duration_minutes=25 * 60,
        )
        res = self.client.get('/api/reports/analytics/workload/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        row = next(
            item for item in res.data if item['assigned_to__id'] == self.member.id
        )
        self.assertEqual(row['logged_hours'], 25.0)
        self.assertEqual(row['utilization'], 104)
        self.assertTrue(row['over_allocated'])

    def test_workload_csv_includes_holiday_capacity(self):
        res = self.client.get('/api/reports/analytics/export_csv/?type=workload')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        text = res.content.decode('utf-8')
        self.assertIn('Capacity Hours', text)
        self.assertIn('Holiday Days', text)
        self.assertIn('24.0', text)
