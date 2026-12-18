"""Recurring tasks: next_recurrence drives the schedule, with company isolation."""
from datetime import timedelta
from io import StringIO

from django.core.management import call_command
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectStatus, Task
from projects.recurrence import RECURRENCE_STEPS
from users.models import Enterprise, User


def run_recurring_tasks():
    out = StringIO()
    call_command('run_recurring_tasks', stdout=out)
    return out.getvalue()


class RecurringTaskTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Repeat Co', domain='repeat.test')
        self.other_company = Enterprise.objects.create(
            name='Other Repeat Co', domain='other-repeat.test',
        )
        self.admin = User.objects.create_user(
            username='repeat_admin', email='admin@repeat.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.other_admin = User.objects.create_user(
            username='other_repeat_admin', email='admin@other-repeat.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Repeat Board', key='REPT', created_by=self.admin,
        )
        self.project.members.add(self.admin)
        ProjectStatus.objects.create(project=self.project, name='Backlog', category='TODO', order=0)
        ProjectStatus.objects.create(project=self.project, name='Shipped', category='DONE', order=1)
        self.other_project = Project.objects.create(
            name='Other Repeat Board', key='ORPT', created_by=self.other_admin,
        )
        self.other_project.members.add(self.other_admin)
        self.client.force_authenticate(user=self.admin)

    def make_recurring(self, project=None, rule='DAILY', due=None, title='Daily check'):
        project = project or self.project
        column = project.custom_statuses.order_by('order').first()
        return Task.objects.create(
            project=project,
            title=title,
            status=column.name if column else 'TODO',
            is_recurring=True,
            recurrence_rule=rule,
            due_date=due,
        )

    def test_new_recurring_task_gets_next_recurrence(self):
        due = timezone.now() + timedelta(days=2)
        task = self.make_recurring(rule='DAILY', due=due)
        self.assertEqual(task.next_recurrence, due + RECURRENCE_STEPS['DAILY'])

        weekly = self.make_recurring(rule='weekly', due=due, title='Weekly check')
        self.assertEqual(weekly.recurrence_rule, 'WEEKLY')
        self.assertEqual(weekly.next_recurrence, due + RECURRENCE_STEPS['WEEKLY'])

        monthly = self.make_recurring(rule='MONTHLY', due=due, title='Monthly check')
        self.assertEqual(monthly.next_recurrence, due + RECURRENCE_STEPS['MONTHLY'])

    def test_task_without_due_date_uses_now_as_the_anchor(self):
        before = timezone.now()
        task = self.make_recurring(rule='WEEKLY', due=None)
        after = timezone.now()
        self.assertGreaterEqual(task.next_recurrence, before + timedelta(weeks=1))
        self.assertLessEqual(task.next_recurrence, after + timedelta(weeks=1))

    def test_plain_task_has_no_next_recurrence(self):
        task = Task.objects.create(project=self.project, title='Plain', status='Backlog')
        self.assertFalse(task.is_recurring)
        self.assertIsNone(task.next_recurrence)

    def test_turning_recurrence_off_clears_next_recurrence(self):
        task = self.make_recurring()
        self.assertIsNotNone(task.next_recurrence)
        res = self.client.patch(
            f'/api/projects/tasks/{task.id}/',
            {'is_recurring': False}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        task.refresh_from_db()
        self.assertFalse(task.is_recurring)
        self.assertIsNone(task.next_recurrence)

    def test_api_refuses_missing_or_unknown_rule_for_a_recurring_task(self):
        res = self.client.post(
            '/api/projects/tasks/',
            {'project': self.project.id, 'title': 'Bad', 'is_recurring': True},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('recurrence_rule', res.data)

        res = self.client.post(
            '/api/projects/tasks/',
            {
                'project': self.project.id, 'title': 'Bad', 'is_recurring': True,
                'recurrence_rule': 'YEARLY',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Task.objects.filter(title='Bad').exists())

    def test_api_cannot_set_next_recurrence_directly(self):
        due = timezone.now() + timedelta(days=1)
        res = self.client.post(
            '/api/projects/tasks/',
            {
                'project': self.project.id, 'title': 'Safe', 'is_recurring': True,
                'recurrence_rule': 'DAILY', 'due_date': due.isoformat(),
                'next_recurrence': (timezone.now() - timedelta(days=5)).isoformat(),
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        task = Task.objects.get(pk=res.data['id'])
        self.assertEqual(task.next_recurrence, due + RECURRENCE_STEPS['DAILY'])

    def test_scheduler_creates_next_card_only_when_due(self):
        future_due = timezone.now() + timedelta(days=3)
        future = self.make_recurring(
            rule='DAILY', due=future_due, title='Future check',
        )
        run_recurring_tasks()
        self.assertEqual(
            Task.objects.filter(project=self.project, title='Future check').count(), 1,
        )
        self.assertTrue(Task.objects.get(pk=future.pk).is_recurring)

        due = self.make_recurring(
            rule='WEEKLY', due=timezone.now() - timedelta(days=8), title='Overdue check',
        )
        run_recurring_tasks()
        cards = Task.objects.filter(project=self.project, title='Overdue check')
        self.assertEqual(cards.count(), 2)
        old = cards.get(pk=due.pk)
        self.assertFalse(old.is_recurring)
        self.assertIsNone(old.next_recurrence)
        new = cards.exclude(pk=due.pk).get()
        self.assertTrue(new.is_recurring)
        self.assertEqual(new.recurrence_rule, 'WEEKLY')
        self.assertEqual(new.status, 'Backlog')
        self.assertGreater(new.next_recurrence, timezone.now())

    def test_scheduler_catches_up_a_series_in_one_card_not_a_chain(self):
        task = self.make_recurring(
            rule='DAILY', due=timezone.now() - timedelta(days=10), title='Catch up',
        )
        # Keep the saved next_recurrence in the past, as a stale row would be.
        Task.objects.filter(pk=task.pk).update(
            next_recurrence=timezone.now() - timedelta(days=9),
        )
        run_recurring_tasks()
        cards = Task.objects.filter(project=self.project, title='Catch up')
        self.assertEqual(cards.count(), 2)
        new = cards.exclude(pk=task.pk).get()
        self.assertGreater(new.due_date, timezone.now())
        self.assertGreater(new.next_recurrence, new.due_date)

        # A second run does nothing more.
        run_recurring_tasks()
        self.assertEqual(
            Task.objects.filter(project=self.project, title='Catch up').count(), 2,
        )

    def test_scheduler_sets_the_date_of_an_old_recurring_row(self):
        task = self.make_recurring(
            rule='WEEKLY', due=timezone.now() + timedelta(days=10), title='Old row',
        )
        Task.objects.filter(pk=task.pk).update(next_recurrence=None)
        run_recurring_tasks()
        task.refresh_from_db()
        self.assertEqual(
            task.next_recurrence, task.due_date + RECURRENCE_STEPS['WEEKLY'],
        )
        self.assertEqual(
            Task.objects.filter(project=self.project, title='Old row').count(), 1,
        )

    def test_scheduler_skips_archived_tasks_and_projects(self):
        archived = self.make_recurring(
            rule='DAILY', due=timezone.now() - timedelta(days=2), title='Archived task',
        )
        archived.is_archived = True
        archived.save()

        archived_project = Project.objects.create(
            name='Old Board', key='OLD', created_by=self.admin, is_archived=True,
        )
        archived_project.members.add(self.admin)
        self.make_recurring(
            project=archived_project, rule='DAILY',
            due=timezone.now() - timedelta(days=2), title='Archived project task',
        )
        run_recurring_tasks()
        self.assertEqual(
            Task.objects.filter(project=self.project, title='Archived task').count(), 1,
        )
        self.assertEqual(
            Task.objects.filter(project=archived_project, title='Archived project task').count(), 1,
        )

    def test_mark_done_creates_the_next_card_with_a_schedule(self):
        task = self.make_recurring(
            rule='WEEKLY', due=timezone.now() + timedelta(days=1), title='Mark done',
        )
        res = self.client.post(f'/api/projects/tasks/{task.id}/mark_done/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        cards = Task.objects.filter(project=self.project, title='Mark done')
        self.assertEqual(cards.count(), 2)
        old = cards.get(pk=task.pk)
        self.assertEqual(old.status, 'Shipped')
        self.assertFalse(old.is_recurring)
        new = cards.exclude(pk=task.pk).get()
        self.assertTrue(new.is_recurring)
        self.assertIsNotNone(new.next_recurrence)
        self.assertGreater(new.next_recurrence, new.due_date)

    def test_bulk_done_creates_the_next_card(self):
        task = self.make_recurring(
            rule='DAILY', due=timezone.now(), title='Bulk done',
        )
        res = self.client.post(
            '/api/projects/tasks/bulk_operation/',
            {'ids': [task.id], 'operation': 'update_status', 'value': 'Shipped'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(
            Task.objects.filter(project=self.project, title='Bulk done').count(), 2,
        )

    def test_scheduler_keeps_each_company_in_its_own_project(self):
        due = timezone.now() - timedelta(days=3)
        mine = self.make_recurring(rule='DAILY', due=due, title='Shared title')
        theirs = self.make_recurring(
            project=self.other_project, rule='DAILY', due=due, title='Shared title',
        )

        run_recurring_tasks()

        my_cards = Task.objects.filter(project=self.project, title='Shared title')
        their_cards = Task.objects.filter(project=self.other_project, title='Shared title')
        self.assertEqual(my_cards.count(), 2)
        self.assertEqual(their_cards.count(), 2)
        self.assertFalse(my_cards.exclude(pk=mine.pk).filter(project=self.other_project).exists())
        self.assertFalse(their_cards.exclude(pk=theirs.pk).filter(project=self.project).exists())
        self.assertTrue(my_cards.filter(project__created_by__enterprise=self.company).count(), 2)
        self.assertEqual(
            their_cards.filter(project__created_by__enterprise=self.other_company).count(), 2,
        )

    def test_other_company_user_cannot_turn_on_or_off_recurrence(self):
        their_project = self.other_project
        their_task = Task.objects.create(
            project=their_project, title='Theirs', status='Todo',
        )
        res = self.client.patch(
            f'/api/projects/tasks/{their_task.id}/',
            {'is_recurring': True, 'recurrence_rule': 'DAILY'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        their_task.refresh_from_db()
        self.assertFalse(their_task.is_recurring)
        self.assertIsNone(their_task.next_recurrence)
