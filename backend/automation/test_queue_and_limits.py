"""Automation runs from a queue, not inside the request, and has limits."""
from io import StringIO

from django.contrib.contenttypes.models import ContentType
from django.core.management import call_command
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import Comment
from collaboration.models import Notification
from projects.models import Project, Task
from users.models import Enterprise, User

from .models import AutomationJob, WorkflowExecution, WorkflowRule
from .utils import execute_workflow_rule


def run_jobs():
    call_command('run_automation_jobs', stdout=StringIO())


class AutomationQueueTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Queue A', domain='queue-a.test')
        self.company_b = Enterprise.objects.create(name='Queue B', domain='queue-b.test')
        self.admin_a = User.objects.create_user(
            username='queue_admin_a', email='admin@queue-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.admin_b = User.objects.create_user(
            username='queue_admin_b', email='admin@queue-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project_a = Project.objects.create(
            name='Queue Board A', key='QA', created_by=self.admin_a,
        )
        self.project_b = Project.objects.create(
            name='Queue Board B', key='QB', created_by=self.admin_b,
        )
        self.task_ct = ContentType.objects.get_for_model(Task)
        self.client.force_authenticate(user=self.admin_a)

    def rule(self, trigger='UPDATED', actions=None, user=None, **extra):
        return WorkflowRule.objects.create(
            name=f'{trigger} rule',
            target_content_type=self.task_ct,
            trigger_type=trigger,
            trigger_conditions={},
            actions=actions or [{
                'type': 'send_notification',
                'user_ids': [(user or self.admin_a).id],
                'message': 'Heads up',
            }],
            created_by=user or self.admin_a,
            is_active=True,
            **extra,
        )

    def test_save_queues_the_event_and_runs_nothing_in_the_request(self):
        rule = self.rule('CREATED')
        task = Task.objects.create(project=self.project_a, title='New work')

        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)
        self.assertEqual(Notification.objects.count(), 0)
        job = AutomationJob.objects.get()
        self.assertEqual(job.status, AutomationJob.Status.PENDING)
        self.assertEqual(job.trigger_type, 'CREATED')
        self.assertEqual(job.target_object_id, task.id)
        self.assertEqual(job.enterprise_id, self.company_a.id)

        run_jobs()
        job.refresh_from_db()
        self.assertEqual(job.status, AutomationJob.Status.DONE)
        self.assertTrue(job.processed_at is not None)
        self.assertEqual(
            WorkflowExecution.objects.filter(rule=rule, status='SUCCESS').count(), 1,
        )
        self.assertEqual(Notification.objects.filter(user=self.admin_a).count(), 1)

    def test_comment_event_is_queued_too(self):
        rule = self.rule('COMMENT_ADDED')
        task = Task.objects.create(project=self.project_a, title='Discuss me')
        Comment.objects.create(
            user=self.admin_a, text='First look',
            content_type=self.task_ct, object_id=task.id,
        )
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)
        self.assertEqual(
            AutomationJob.objects.filter(trigger_type='COMMENT_ADDED').count(), 1,
        )
        run_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_repeated_events_coalesce_while_one_is_waiting(self):
        rule = self.rule('UPDATED')
        task = Task.objects.create(project=self.project_a, title='Change me')
        task.title = 'First rename'
        task.save()
        task.title = 'Second rename'
        task.save()

        self.assertEqual(
            AutomationJob.objects.filter(status=AutomationJob.Status.PENDING).count(), 1,
        )
        run_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)
        self.assertEqual(self._pending_jobs(), 0)

    def test_event_for_a_deleted_item_is_skipped(self):
        self.rule('CREATED')
        task = Task.objects.create(project=self.project_a, title='Short life')
        task.delete()

        run_jobs()
        job = AutomationJob.objects.get()
        self.assertEqual(job.status, AutomationJob.Status.SKIPPED)
        self.assertIn('no longer exists', job.note)
        self.assertEqual(WorkflowExecution.objects.count(), 0)

    def test_job_only_runs_on_the_company_that_queued_it(self):
        rule = self.rule('UPDATED')
        task = Task.objects.create(project=self.project_a, title='Our work')
        task.title = 'Changed'
        task.save()
        # Move the queued job to another company, as a bad row would.
        AutomationJob.objects.update(enterprise=self.company_b)

        run_jobs()
        job = AutomationJob.objects.get()
        self.assertEqual(job.status, AutomationJob.Status.SKIPPED)
        self.assertIn('same company', job.note)
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)

    def test_rule_never_runs_for_another_companys_task(self):
        rule_a = self.rule('CREATED')
        rule_b = self.rule('CREATED', user=self.admin_b)

        Task.objects.create(project=self.project_b, title='Company B work')
        self.assertEqual(self._pending_jobs(), 1)
        run_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule_a).count(), 0)
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule_b).count(), 1)
        self.assertEqual(Notification.objects.filter(user=self.admin_a).count(), 0)
        self.assertEqual(Notification.objects.filter(user=self.admin_b).count(), 1)

        Task.objects.create(project=self.project_a, title='Company A work')
        self.assertEqual(self._pending_jobs(), 1)
        run_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule_a).count(), 1)
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule_b).count(), 1)
        self.assertEqual(Notification.objects.filter(user=self.admin_a).count(), 1)
        self.assertEqual(Notification.objects.filter(user=self.admin_b).count(), 1)

    def test_action_save_does_not_queue_another_round(self):
        rule = self.rule(
            'UPDATED', actions=[{'type': 'update_status', 'status': 'REVIEW'}],
        )
        task = Task.objects.create(project=self.project_a, title='Move me')
        task.save()

        run_jobs()
        task.refresh_from_db()
        self.assertEqual(task.status, 'REVIEW')
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)
        self.assertEqual(self._pending_jobs(), 0)

    def test_queue_volume_limits_drop_extra_events(self):
        self.rule('CREATED', user=self.admin_b)
        with self.settings(AUTOMATION_QUEUE_LIMIT=1):
            Task.objects.create(project=self.project_b, title='One')
            Task.objects.create(project=self.project_b, title='Two')
        self.assertEqual(self._pending_jobs(), 1)

    def test_company_queue_limit_drops_extra_events_for_that_company_only(self):
        self.rule('CREATED')
        self.rule('CREATED', user=self.admin_b)
        with self.settings(AUTOMATION_COMPANY_QUEUE_LIMIT=1):
            Task.objects.create(project=self.project_a, title='A one')
            Task.objects.create(project=self.project_a, title='A two')
            Task.objects.create(project=self.project_b, title='B one')
        self.assertEqual(
            AutomationJob.objects.filter(
                status=AutomationJob.Status.PENDING, enterprise=self.company_a,
            ).count(),
            1,
        )
        self.assertEqual(
            AutomationJob.objects.filter(
                status=AutomationJob.Status.PENDING, enterprise=self.company_b,
            ).count(),
            1,
        )

    def test_no_job_is_created_when_no_rule_matches(self):
        Task.objects.create(project=self.project_a, title='No rules here')
        self.assertEqual(AutomationJob.objects.count(), 0)

    def _pending_jobs(self):
        return AutomationJob.objects.filter(status=AutomationJob.Status.PENDING).count()


class AutomationRateAndVolumeLimitTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Limit A', domain='limit-a.test')
        self.company_b = Enterprise.objects.create(name='Limit B', domain='limit-b.test')
        self.admin_a = User.objects.create_user(
            username='limit_admin_a', email='admin@limit-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.project_a = Project.objects.create(
            name='Limit Board', key='LIM', created_by=self.admin_a,
        )
        self.task_ct = ContentType.objects.get_for_model(Task)
        self.client.force_authenticate(user=self.admin_a)

    def rule(self, trigger='UPDATED', actions=None, user=None):
        return WorkflowRule.objects.create(
            name=f'{trigger} limit rule',
            target_content_type=self.task_ct,
            trigger_type=trigger,
            trigger_conditions={},
            actions=actions or [{
                'type': 'send_notification',
                'user_ids': [(user or self.admin_a).id],
                'message': 'Heads up',
            }],
            created_by=user or self.admin_a,
            is_active=True,
        )

    def test_rule_hourly_limit_skips_extra_runs(self):
        rule = self.rule('UPDATED')
        task = Task.objects.create(project=self.project_a, title='Busy card')

        with self.settings(AUTOMATION_RULE_HOURLY_LIMIT=2):
            for index in range(3):
                task.title = f'Rename {index}'
                task.save()
                run_jobs()

        statuses = list(
            WorkflowExecution.objects.filter(rule=rule)
            .order_by('id').values_list('status', flat=True)
        )
        self.assertEqual(statuses, ['SUCCESS', 'SUCCESS', 'SKIPPED'])
        self.assertEqual(Notification.objects.filter(user=self.admin_a).count(), 2)

    def test_company_hourly_limit_stops_further_rules(self):
        first = self.rule('CREATED')
        second = self.rule('CREATED')
        with self.settings(AUTOMATION_COMPANY_HOURLY_LIMIT=1):
            Task.objects.create(project=self.project_a, title='Only one run')

            run_jobs()

        self.assertEqual(
            WorkflowExecution.objects.exclude(status='SKIPPED').count(), 1,
        )
        self.assertEqual(
            WorkflowExecution.objects.filter(rule=first, status='SUCCESS').count()
            + WorkflowExecution.objects.filter(rule=second, status='SUCCESS').count(),
            1,
        )

    def test_company_limit_does_not_touch_another_company(self):
        other_admin = User.objects.create_user(
            username='limit_admin_b', email='admin@limit-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        other_rule = self.rule('CREATED', user=other_admin)
        self.rule('CREATED')
        project_b = Project.objects.create(
            name='Limit Board B', key='LIMB', created_by=other_admin,
        )
        with self.settings(AUTOMATION_COMPANY_HOURLY_LIMIT=1):
            # Spend company A's allowance.
            for index in range(2):
                task = Task.objects.create(
                    project=self.project_a, title=f'A card {index}',
                )
                run_jobs()
            Task.objects.create(project=project_b, title='B card')
            run_jobs()

        self.assertEqual(
            WorkflowExecution.objects.filter(
                rule=other_rule, status='SUCCESS',
            ).count(),
            1,
        )

    def test_rule_with_too_many_actions_fails_and_runs_nothing(self):
        rule = self.rule('UPDATED', actions=[
            {'type': 'send_notification', 'user_ids': [self.admin_a.id], 'message': 'One'},
            {'type': 'send_notification', 'user_ids': [self.admin_a.id], 'message': 'Two'},
        ])
        task = Task.objects.create(project=self.project_a, title='Heavy rule')

        with self.settings(AUTOMATION_RULE_ACTIONS_LIMIT=1):
            execution = execute_workflow_rule(rule, task)

        self.assertEqual(execution.status, WorkflowExecution.Status.FAILED)
        self.assertIn('limit', execution.execution_log)
        self.assertEqual(execution.actions_executed, [])
        self.assertEqual(Notification.objects.count(), 0)

    def test_rule_api_refuses_more_actions_than_the_limit(self):
        actions = [
            {'type': 'send_notification', 'user_ids': [self.admin_a.id], 'message': str(i)}
            for i in range(3)
        ]
        with self.settings(AUTOMATION_RULE_ACTIONS_LIMIT=2):
            res = self.client.post('/api/automation/rules/', {
                'name': 'Too big',
                'target_model': 'task',
                'trigger_type': 'UPDATED',
                'trigger_conditions': {},
                'actions': actions,
                'is_active': True,
            }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('actions', res.data)

    def test_rule_api_refuses_an_action_without_a_type(self):
        res = self.client.post('/api/automation/rules/', {
            'name': 'Broken action',
            'target_model': 'task',
            'trigger_type': 'UPDATED',
            'trigger_conditions': {},
            'actions': [{'message': 'No type'}],
            'is_active': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('actions', res.data)
