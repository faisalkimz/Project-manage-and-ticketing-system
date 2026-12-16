from datetime import datetime, timezone as dt_timezone

from rest_framework.test import APITestCase
from rest_framework import status

from activity.models import AuditLog
from projects.models import Project, Task
from users.models import Enterprise, User
from .models import ResourceHoliday, TimeEntry, Timesheet, WorkSchedule


def at(day, hour, minute=0):
    return datetime(2026, 1, day, hour, minute, tzinfo=dt_timezone.utc)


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


class TimeEntryValidationTests(APITestCase):
    """Time entries cannot overlap or go past the daily capacity."""

    def setUp(self):
        self.org = Enterprise.objects.create(name='Cap Org', domain='cap.test')
        self.user = User.objects.create_user(
            username='cap_user', email='cap@cap.test', password='Password123!',
            role='MEMBER', enterprise=self.org,
        )
        self.client.force_authenticate(user=self.user)

    def _post(self, payload):
        return self.client.post('/api/timetracking/entries/', payload, format='json')

    def test_overlap_and_adjacent_entries(self):
        first = self._post({
            'start_time': '2026-01-05T09:00:00Z', 'duration_minutes': 120,
        })
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)

        overlap = self._post({
            'start_time': '2026-01-05T10:00:00Z', 'duration_minutes': 60,
        })
        self.assertEqual(overlap.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('start_time', overlap.data)

        adjacent = self._post({
            'start_time': '2026-01-05T11:00:00Z', 'duration_minutes': 60,
        })
        self.assertEqual(adjacent.status_code, status.HTTP_201_CREATED, adjacent.data)

        backward = self._post({
            'start_time': '2026-01-06T10:00:00Z',
            'end_time': '2026-01-06T09:00:00Z',
        })
        self.assertEqual(backward.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('end_time', backward.data)

    def test_daily_capacity_is_enforced(self):
        self.assertEqual(self._post({
            'start_time': '2026-01-05T09:00:00Z', 'duration_minutes': 300,
        }).status_code, status.HTTP_201_CREATED)
        over = self._post({
            'start_time': '2026-01-05T14:00:00Z', 'duration_minutes': 240,
        })
        self.assertEqual(over.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('duration_minutes', over.data)


class TimesheetWorkflowTests(APITestCase):
    """Weekly timesheets are submitted by the person and decided by a manager."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Sheet Org A', domain='sheet-a.test')
        self.org_b = Enterprise.objects.create(name='Sheet Org B', domain='sheet-b.test')
        self.manager = User.objects.create_user(
            username='sheet_manager', email='manager@sheet-a.test',
            password='Password123!', role='MANAGER', enterprise=self.org_a,
        )
        self.member = User.objects.create_user(
            username='sheet_member', email='member@sheet-a.test',
            password='Password123!', role='MEMBER', enterprise=self.org_a,
        )
        self.other_member = User.objects.create_user(
            username='sheet_other', email='other@sheet-a.test',
            password='Password123!', role='MEMBER', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='sheet_outsider', email='manager@sheet-b.test',
            password='Password123!', role='MANAGER', enterprise=self.org_b,
        )
        self.url = '/api/timetracking/timesheets/'

    def _entry(self, user, day, hour, minutes):
        return TimeEntry.objects.create(
            user=user, start_time=at(day, hour), duration_minutes=minutes,
        )

    def _submit(self, user, week_start):
        self.client.force_authenticate(user=user)
        return self.client.post(
            f'{self.url}submit/', {'week_start': week_start}, format='json',
        )

    def test_submit_requires_entries_and_checks_weekly_capacity(self):
        empty = self._submit(self.member, '2026-01-05')
        self.assertEqual(empty.status_code, status.HTTP_400_BAD_REQUEST)

        WorkSchedule.objects.create(
            user=self.member, daily_capacity_hours=8, work_days='1,2,3',
        )
        self._entry(self.member, 12, 9, 25 * 60)
        over = self._submit(self.member, '2026-01-12')
        self.assertEqual(over.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('error', over.data)
        self.assertFalse(Timesheet.objects.filter(user=self.member).exists())

        self._entry(self.member, 19, 9, 600)
        ok = self._submit(self.member, '2026-01-19')
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED, ok.data)
        self.assertEqual(ok.data['status'], 'SUBMITTED')
        self.assertEqual(ok.data['week_start'], '2026-01-19')
        self.assertEqual(ok.data['week_end'], '2026-01-25')
        self.assertEqual(ok.data['total_minutes'], 600)
        self.assertEqual(ok.data['entry_count'], 1)

        again = self._submit(self.member, '2026-01-21')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

    def test_manager_approves_week_and_sets_entries_approved(self):
        first = self._entry(self.member, 5, 9, 120)
        second = self._entry(self.member, 6, 9, 180)
        self.assertEqual(self._submit(self.member, '2026-01-05').status_code, 201)
        sheet = Timesheet.objects.get(user=self.member, week_start='2026-01-05')

        self.client.force_authenticate(user=self.member)
        own = self.client.post(f'{self.url}{sheet.id}/approve/', {}, format='json')
        self.assertEqual(own.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.manager)
        res = self.client.post(f'{self.url}{sheet.id}/approve/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['status'], 'APPROVED')
        self.assertEqual(res.data['reviewed_by'], self.manager.id)
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.approval_status, 'APPROVED')
        self.assertEqual(second.approval_status, 'APPROVED')
        self.assertEqual(first.approved_by, self.manager)
        self.assertTrue(
            AuditLog.objects.filter(action='APPROVE_TIMESHEET', object_id=sheet.id).exists()
        )
        self.assertEqual(
            self.client.post(f'{self.url}{sheet.id}/reject/', {}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_reject_records_reason_and_owner_can_submit_again(self):
        entry = self._entry(self.member, 5, 9, 90)
        self._submit(self.member, '2026-01-05')
        sheet = Timesheet.objects.get(user=self.member, week_start='2026-01-05')

        self.client.force_authenticate(user=self.manager)
        rejected = self.client.post(
            f'{self.url}{sheet.id}/reject/', {'reason': 'Add project notes'}, format='json',
        )
        self.assertEqual(rejected.status_code, status.HTTP_200_OK, rejected.data)
        self.assertEqual(rejected.data['status'], 'REJECTED')
        self.assertEqual(rejected.data['rejection_reason'], 'Add project notes')
        entry.refresh_from_db()
        self.assertEqual(entry.approval_status, 'REJECTED')
        self.assertEqual(entry.rejection_reason, 'Add project notes')
        self.assertTrue(
            AuditLog.objects.filter(action='REJECT_TIMESHEET', object_id=sheet.id).exists()
        )

        again = self._submit(self.member, '2026-01-05')
        self.assertEqual(again.status_code, status.HTTP_200_OK, again.data)
        self.assertEqual(again.data['status'], 'SUBMITTED')
        entry.refresh_from_db()
        self.assertEqual(entry.approval_status, 'PENDING')

    def test_company_scope_and_self_review_are_enforced(self):
        self._entry(self.member, 5, 9, 60)
        self._entry(self.other_member, 5, 9, 60)
        self._entry(self.manager, 5, 9, 60)
        self._submit(self.member, '2026-01-05')
        self._submit(self.other_member, '2026-01-05')
        manager_sheet = self._submit(self.manager, '2026-01-05').data
        sheet = Timesheet.objects.get(user=self.member, week_start='2026-01-05')

        self.client.force_authenticate(user=self.member)
        listed = self.client.get(self.url)
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['user'] for row in listed.data], [self.member.id])
        self.assertEqual(
            self.client.post(f'{self.url}{sheet.id}/approve/', {}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(self.url).data, [])
        self.assertEqual(
            self.client.get(f'{self.url}{sheet.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(f'{self.url}{sheet.id}/approve/', {}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        sheet.refresh_from_db()
        self.assertEqual(sheet.status, 'SUBMITTED')

        self.client.force_authenticate(user=self.manager)
        self.assertEqual(len(self.client.get(self.url).data), 3)
        self.assertEqual(
            self.client.post(
                f"{self.url}{manager_sheet['id']}/approve/", {}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(f'{self.url}{sheet.id}/', {'status': 'APPROVED'}, format='json').status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
