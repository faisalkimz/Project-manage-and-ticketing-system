"""Bulk edit of task fields: all selected tasks change, or none do."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, Tag, Task
from users.models import Enterprise, User


class BulkFieldEditTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Bulk Co', domain='bulk.test')
        self.other_company = Enterprise.objects.create(
            name='Other Bulk Co', domain='other-bulk.test',
        )
        self.admin = User.objects.create_user(
            username='bulk_admin', email='admin@bulk.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='bulk_colleague', email='colleague@bulk.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='bulk_outsider', email='admin@other-bulk.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Bulk Board', key='BULK', created_by=self.admin,
        )
        self.project.members.add(self.admin, self.colleague)
        self.task_a = Task.objects.create(project=self.project, title='Bulk A')
        self.task_b = Task.objects.create(project=self.project, title='Bulk B')
        self.other_project = Project.objects.create(
            name='Other Board', key='BULKO', created_by=self.outsider,
        )
        self.other_task = Task.objects.create(project=self.other_project, title='Far task')
        self.tag = Tag.objects.create(name='Urgent', enterprise=self.company)
        self.other_tag = Tag.objects.create(name='Foreign', enterprise=self.other_company)
        self.client.force_authenticate(user=self.admin)

    def _bulk_fields(self, ids, fields):
        return self.client.post('/api/projects/tasks/bulk_operation/', {
            'ids': ids, 'operation': 'update_fields', 'fields': fields,
        }, format='json')

    def test_bulk_edit_changes_priority_due_date_assignees_and_labels(self):
        res = self._bulk_fields(
            [self.task_a.id, self.task_b.id],
            {
                'priority': 'HIGH',
                'due_date': '2027-01-15',
                'assignees': [self.colleague.id],
                'add_tags': [self.tag.id],
            },
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        for task in (self.task_a, self.task_b):
            task.refresh_from_db()
            self.assertEqual(task.priority, 'HIGH')
            self.assertIsNotNone(task.due_date)
            self.assertEqual(task.due_date.date().isoformat(), '2027-01-15')
            self.assertEqual(list(task.assignees.values_list('id', flat=True)), [self.colleague.id])
            self.assertTrue(task.tags.filter(pk=self.tag.pk).exists())

    def test_bulk_edit_clears_due_date_and_assignees(self):
        self.task_a.due_date = '2027-02-01T10:00:00Z'
        self.task_a.save()
        self.task_a.assignees.add(self.colleague)
        res = self._bulk_fields(
            [self.task_a.id, self.task_b.id],
            {'due_date': None, 'assignees': []},
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        for task in (self.task_a, self.task_b):
            task.refresh_from_db()
            self.assertIsNone(task.due_date)
            self.assertEqual(task.assignees.count(), 0)

    def test_bulk_edit_refuses_a_person_from_another_company(self):
        res = self._bulk_fields(
            [self.task_a.id, self.task_b.id],
            {'priority': 'LOW', 'assignees': [self.outsider.id]},
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.task_a.refresh_from_db()
        self.task_b.refresh_from_db()
        self.assertEqual(self.task_a.priority, 'MEDIUM')
        self.assertEqual(self.task_b.priority, 'MEDIUM')
        self.assertEqual(self.task_a.assignees.count(), 0)

    def test_bulk_edit_refuses_a_label_from_another_company(self):
        res = self._bulk_fields([self.task_a.id], {'add_tags': [self.other_tag.id]})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.task_a.refresh_from_db()
        self.assertEqual(self.task_a.tags.count(), 0)

    def test_bulk_edit_refuses_an_unknown_field_or_bad_priority(self):
        res = self._bulk_fields([self.task_a.id], {'title': 'Renamed'})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        res = self._bulk_fields([self.task_a.id], {'priority': 'URGENT'})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.task_a.refresh_from_db()
        self.assertEqual(self.task_a.title, 'Bulk A')
        self.assertEqual(self.task_a.priority, 'MEDIUM')

    def test_bulk_edit_only_touches_tasks_of_this_company(self):
        res = self._bulk_fields(
            [self.task_a.id, self.other_task.id], {'priority': 'CRITICAL'},
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.task_a.refresh_from_db()
        self.other_task.refresh_from_db()
        self.assertEqual(self.task_a.priority, 'CRITICAL')
        self.assertEqual(self.other_task.priority, 'MEDIUM')
