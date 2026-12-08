from rest_framework.test import APITestCase
from rest_framework import status

from projects.models import Project, Task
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

    def test_member_cannot_set_approval_fields_through_normal_payloads(self):
        create_res = self.client.post('/api/timetracking/entries/', {
            'project': self.project.id,
            'duration_minutes': 30,
            'approval_status': 'APPROVED',
            'approved_by': self.owner.id,
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(TimeEntry.objects.filter(user=self.teammate).exists())

        own_entry = TimeEntry.objects.create(
            user=self.teammate, project=self.project, duration_minutes=20,
        )
        patch_res = self.client.patch(
            f'/api/timetracking/entries/{own_entry.id}/',
            {'approved_at': '2026-01-01T00:00:00Z'}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)
        own_entry.refresh_from_db()
        self.assertIsNone(own_entry.approved_at)
        self.assertEqual(own_entry.approval_status, 'PENDING')

        # The approve action remains the manager path.
        self.client.force_authenticate(user=self.owner)
        approve_res = self.client.post(
            f'/api/timetracking/entries/{own_entry.id}/approve/', {}, format='json',
        )
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
        own_entry.refresh_from_db()
        self.assertEqual(own_entry.approval_status, 'APPROVED')

    def test_cannot_log_time_against_another_companys_task(self):
        other_org = Enterprise.objects.create(name='Other Org', domain='other.com')
        outsider = User.objects.create_user(
            username='outsider', email='outsider@other.com', password='Password123!',
            role='ADMIN', enterprise=other_org,
        )
        foreign_project = Project.objects.create(
            name='Other Board', key='OTH', created_by=outsider,
        )
        foreign_task = Task.objects.create(
            project=foreign_project, title='Other company task',
        )

        res = self.client.post('/api/timetracking/entries/', {
            'task': foreign_task.id, 'duration_minutes': 30,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(TimeEntry.objects.filter(task=foreign_task).exists())

        own_entry = TimeEntry.objects.create(
            user=self.teammate, project=self.project, duration_minutes=15,
        )
        move_res = self.client.patch(
            f'/api/timetracking/entries/{own_entry.id}/',
            {'task': foreign_task.id}, format='json',
        )
        self.assertEqual(move_res.status_code, status.HTTP_403_FORBIDDEN)
        own_entry.refresh_from_db()
        self.assertIsNone(own_entry.task)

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
