"""Baseline schedules: snapshots, comparison, permissions and company isolation."""
from datetime import datetime, timezone as dt_timezone

from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task
from users.models import Enterprise, User


class BaselineScheduleTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Base Co', domain='base.test')
        self.other_company = Enterprise.objects.create(name='Other Base Co', domain='other-base.test')
        self.owner = User.objects.create_user(
            username='base_owner', email='owner@base.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.viewer = User.objects.create_user(
            username='base_viewer', email='viewer@base.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='base_outsider', email='outsider@other-base.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Base Board', key='BASE', created_by=self.owner,
        )
        self.project.members.add(self.owner, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role='VIEWER',
        )
        self.task_a = Task.objects.create(
            project=self.project,
            title='Task A',
            start_date=datetime(2026, 3, 1, 9, 0, tzinfo=dt_timezone.utc),
            due_date=datetime(2026, 3, 5, 17, 0, tzinfo=dt_timezone.utc),
            estimated_hours=16,
        )
        self.task_b = Task.objects.create(
            project=self.project,
            title='Task B',
            start_date=datetime(2026, 3, 6, 9, 0, tzinfo=dt_timezone.utc),
            due_date=datetime(2026, 3, 10, 17, 0, tzinfo=dt_timezone.utc),
            estimated_hours=24,
        )
        self.client.force_authenticate(user=self.owner)

    def baselines_url(self, project=None):
        project = project or self.project
        return f'/api/projects/projects/{project.id}/baselines/'

    def detail_url(self, baseline_id, project=None):
        project = project or self.project
        return f'/api/projects/projects/{project.id}/baselines/{baseline_id}/'

    def create_baseline(self, name='Plan v1', note=''):
        return self.client.post(
            self.baselines_url(),
            {'name': name, 'note': note},
            format='json',
        )

    def test_create_snapshot_and_compare_changes(self):
        res = self.create_baseline()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        baseline_id = res.data['id']
        self.assertEqual(res.data['name'], 'Plan v1')
        self.assertEqual(res.data['task_count'], 2)
        self.assertEqual(res.data['created_by']['username'], 'base_owner')

        listed = self.client.get(self.baselines_url())
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [baseline_id])

        # Move Task A two days later, add Task C, and remove Task B.
        self.task_a.due_date = datetime(2026, 3, 7, 17, 0, tzinfo=dt_timezone.utc)
        self.task_a.save()
        task_c = Task.objects.create(
            project=self.project,
            title='Task C',
            start_date=datetime(2026, 3, 12, 9, 0, tzinfo=dt_timezone.utc),
            due_date=datetime(2026, 3, 14, 17, 0, tzinfo=dt_timezone.utc),
        )
        self.task_b.delete()

        detail = self.client.get(self.detail_url(baseline_id))
        self.assertEqual(detail.status_code, status.HTTP_200_OK, detail.data)
        summary = detail.data['summary']
        self.assertEqual(summary['baseline_task_count'], 2)
        self.assertEqual(summary['current_task_count'], 2)
        self.assertEqual(summary['changed_tasks'], 1)
        self.assertEqual(summary['added_tasks'], 1)
        self.assertEqual(summary['removed_tasks'], 1)
        self.assertEqual(summary['unchanged_tasks'], 0)
        self.assertEqual(summary['delayed_tasks'], 1)

        rows = {row['task_key']: row for row in detail.data['tasks']}
        changed = rows[self.task_a.key]
        self.assertEqual(changed['change'], 'CHANGED')
        self.assertEqual(changed['due_variance_days'], 2)
        self.assertEqual(changed['baseline']['due_date'], '2026-03-05T17:00:00+00:00')
        self.assertEqual(changed['current']['due_date'], '2026-03-07T17:00:00+00:00')

        added = rows[task_c.key]
        self.assertEqual(added['change'], 'ADDED')
        self.assertIsNone(added['baseline'])

        removed = rows[self.task_b.key]
        self.assertEqual(removed['change'], 'REMOVED')
        self.assertIsNone(removed['current'])
        self.assertIsNone(removed['task_id'])

    def test_default_name_and_multiple_baselines_stay_unchanged(self):
        first = self.create_baseline(name='')
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first.data['name'], 'Baseline 1')

        self.task_a.title = 'Task A renamed'
        self.task_a.estimated_hours = 32
        self.task_a.save()
        second = self.create_baseline(name='')
        self.assertEqual(second.data['name'], 'Baseline 2')

        first_detail = self.client.get(self.detail_url(first.data['id']))
        self.assertEqual(
            next(
                row for row in first_detail.data['tasks']
                if row['task_key'] == self.task_a.key
            )['baseline']['estimated_hours'],
            16.0,
        )
        second_detail = self.client.get(self.detail_url(second.data['id']))
        self.assertEqual(
            next(
                row for row in second_detail.data['tasks']
                if row['task_key'] == self.task_a.key
            )['baseline']['estimated_hours'],
            32.0,
        )

    def test_delete_baseline(self):
        created = self.create_baseline()
        res = self.client.delete(self.detail_url(created.data['id']))
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        listed = self.client.get(self.baselines_url())
        self.assertEqual(listed.data, [])

    def test_viewer_can_read_but_cannot_create_or_delete(self):
        created = self.create_baseline()
        self.client.force_authenticate(user=self.viewer)

        listed = self.client.get(self.baselines_url())
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        detail = self.client.get(self.detail_url(created.data['id']))
        self.assertEqual(detail.status_code, status.HTTP_200_OK)

        blocked_create = self.create_baseline(name='Viewer plan')
        self.assertEqual(blocked_create.status_code, status.HTTP_403_FORBIDDEN)
        blocked_delete = self.client.delete(self.detail_url(created.data['id']))
        self.assertEqual(blocked_delete.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(self.project.baselines.filter(pk=created.data['id']).exists())

    def test_other_company_cannot_read_or_change_baselines(self):
        created = self.create_baseline()
        self.client.force_authenticate(user=self.outsider)

        listed = self.client.get(self.baselines_url())
        self.assertEqual(listed.status_code, status.HTTP_404_NOT_FOUND)
        detail = self.client.get(self.detail_url(created.data['id']))
        self.assertEqual(detail.status_code, status.HTTP_404_NOT_FOUND)
        created_res = self.create_baseline()
        self.assertEqual(created_res.status_code, status.HTTP_404_NOT_FOUND)
        blocked_delete = self.client.delete(self.detail_url(created.data['id']))
        self.assertEqual(blocked_delete.status_code, status.HTTP_404_NOT_FOUND)
