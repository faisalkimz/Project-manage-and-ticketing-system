"""Critical path planning: durations, slack, done columns and company isolation."""
from datetime import datetime, timezone as dt_timezone

from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectStatus, Task
from users.models import Enterprise, User


class CriticalPathTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Plan Co', domain='plan.test')
        self.other_company = Enterprise.objects.create(name='Other Plan Co', domain='other-plan.test')
        self.owner = User.objects.create_user(
            username='plan_owner', email='owner@plan.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='plan_outsider', email='outsider@other-plan.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Plan Board', key='PLAN', created_by=self.owner,
        )
        self.project.members.add(self.owner)
        self.client.force_authenticate(user=self.owner)

    def make_task(self, title, hours=None, **extra):
        return Task.objects.create(
            project=self.project,
            title=title,
            estimated_hours=hours,
            **extra,
        )

    def get_report(self, project=None):
        project = project or self.project
        return self.client.get(f'/api/projects/projects/{project.id}/critical-path/')

    def test_chain_sets_critical_path_and_parallel_slack(self):
        # A(2d) -> B(3d) -> C(1d) is the longest path. D(2d) depends on A.
        a = self.make_task('A', 16)
        b = self.make_task('B', 24)
        c = self.make_task('C', 8)
        d = self.make_task('D', 16)
        b.dependencies.add(a)
        c.dependencies.add(b)
        d.dependencies.add(a)

        res = self.get_report()
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['total_duration_days'], 6)
        self.assertEqual(
            [item['id'] for item in res.data['critical_path']],
            [a.id, b.id, c.id],
        )
        self.assertEqual(res.data['critical_edges'], [[a.id, b.id], [b.id, c.id]])
        self.assertEqual(set(res.data['critical_task_ids']), {a.id, b.id, c.id})

        rows = {row['id']: row for row in res.data['tasks']}
        self.assertEqual(rows[a.id]['duration_days'], 2)
        self.assertEqual(rows[a.id]['slack_days'], 0)
        self.assertEqual(rows[b.id]['earliest_start_day'], 2)
        self.assertEqual(rows[b.id]['earliest_finish_day'], 5)
        self.assertEqual(rows[c.id]['earliest_finish_day'], 6)
        self.assertFalse(rows[d.id]['is_critical'])
        self.assertEqual(rows[d.id]['slack_days'], 2)
        self.assertEqual(rows[d.id]['dependencies'], [a.id])
        self.assertEqual(res.data['anchor_date'], res.data['anchor_date'])

    def test_date_range_and_default_one_day_duration(self):
        start = datetime(2026, 2, 1, 9, 0, tzinfo=dt_timezone.utc)
        due = datetime(2026, 2, 4, 17, 0, tzinfo=dt_timezone.utc)
        first = self.make_task('Dated', start_date=start, due_date=due)
        second = self.make_task('Plain')
        second.dependencies.add(first)

        res = self.get_report()
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        rows = {row['id']: row for row in res.data['tasks']}
        self.assertEqual(rows[first.id]['duration_days'], 4)
        self.assertEqual(rows[second.id]['duration_days'], 1)
        self.assertEqual(res.data['total_duration_days'], 5)
        self.assertEqual(
            [item['id'] for item in res.data['critical_path']],
            [first.id, second.id],
        )

    def test_done_custom_column_and_archived_tasks_are_not_in_plan(self):
        ProjectStatus.objects.create(
            project=self.project, name='Shipped', category='DONE', order=3,
        )
        a = self.make_task('A', 16)
        b = self.make_task('B', 24)
        done = self.make_task('Shipped task', 40, status='Shipped')
        archived = self.make_task('Archived task', 80, is_archived=True)
        b.dependencies.add(a, done)

        res = self.get_report()
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        task_ids = {row['id'] for row in res.data['tasks']}
        self.assertEqual(task_ids, {a.id, b.id})
        self.assertNotIn(done.id, task_ids)
        self.assertNotIn(archived.id, task_ids)
        self.assertEqual(res.data['total_duration_days'], 5)
        self.assertEqual(
            [item['id'] for item in res.data['critical_path']],
            [a.id, b.id],
        )

    def test_other_company_cannot_read_critical_path(self):
        self.make_task('Private', 8)
        self.client.force_authenticate(user=self.outsider)
        res = self.get_report()
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
