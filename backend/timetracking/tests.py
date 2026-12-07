from rest_framework.test import APITestCase
from rest_framework import status

from projects.models import Project
from users.models import Enterprise, User
from .models import ResourceHoliday, TimeEntry, WorkSchedule


class TimeTrackingAuthorizationTests(APITestCase):
    """Time records belong to a person, even inside a shared project."""

    def setUp(self):
        self.org = Enterprise.objects.create(name='Org', domain='org.com')
        self.owner = User.objects.create_user(
            username='owner', email='owner@org.com', password='Password123!',
            role='ADMIN', enterprise=self.org,
        )
        self.teammate = User.objects.create_user(
            username='teammate', email='teammate@org.com', password='Password123!',
            role='MEMBER', enterprise=self.org,
        )
        self.project = Project.objects.create(
            name='Shared Board', key='SHR', created_by=self.owner,
        )
        self.project.members.add(self.owner, self.teammate)
        self.entry = TimeEntry.objects.create(
            user=self.owner, project=self.project, duration_minutes=90,
        )
        self.holiday = ResourceHoliday.objects.create(
            user=self.owner, name='Owner leave', start_date='2026-01-05',
            end_date='2026-01-09',
        )
        self.client.force_authenticate(user=self.teammate)

    def test_teammate_cannot_change_someone_elses_time_entry(self):
        self.assertEqual(
            self.client.patch(
                f'/api/timetracking/entries/{self.entry.id}/',
                {'duration_minutes': 1}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(f'/api/timetracking/entries/{self.entry.id}/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.entry.refresh_from_db()
        self.assertEqual(self.entry.duration_minutes, 90)

    def test_own_time_entry_stays_editable(self):
        own_entry = TimeEntry.objects.create(
            user=self.teammate, project=self.project, duration_minutes=30,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/timetracking/entries/{own_entry.id}/',
                {'duration_minutes': 45}, format='json',
            ).status_code,
            status.HTTP_200_OK,
        )
        own_entry.refresh_from_db()
        self.assertEqual(own_entry.duration_minutes, 45)

    def test_member_cannot_reach_someone_elses_holidays(self):
        listed = self.client.get('/api/timetracking/holidays/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data, [])
        self.assertEqual(
            self.client.patch(
                f'/api/timetracking/holidays/{self.holiday.id}/',
                {'name': 'Hijacked'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/timetracking/holidays/{self.holiday.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.holiday.refresh_from_db()
        self.assertEqual(self.holiday.name, 'Owner leave')

    def test_member_cannot_write_another_users_schedule(self):
        schedule = WorkSchedule.objects.create(user=self.owner, daily_capacity_hours=8)
        res = self.client.patch(
            f'/api/timetracking/schedules/{schedule.id}/',
            {'daily_capacity_hours': 1}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        schedule.refresh_from_db()
        self.assertEqual(float(schedule.daily_capacity_hours), 8.0)

        other = User.objects.create_user(
            username='other', email='other@org.com', password='Password123!',
            role='MEMBER', enterprise=self.org,
        )
        create_res = self.client.post('/api/timetracking/schedules/', {
            'user': other.id, 'daily_capacity_hours': 1,
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(WorkSchedule.objects.filter(user=other).exists())
