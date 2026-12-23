"""Workflow actions retry only unexpected errors and record every attempt."""
from io import StringIO
from unittest.mock import patch

from django.contrib.contenttypes.models import ContentType
from django.core.management import call_command
from rest_framework.test import APITestCase

from automation.models import AutomationJob, WorkflowExecution, WorkflowRule
from automation.utils import execute_action, execute_workflow_rule
from projects.models import Project, Task
from users.models import Enterprise, User


class WorkflowActionRetryTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Retry Org', domain='retry-org.test')
        self.admin = User.objects.create_user(
            username='retry_admin', email='admin@retry-org.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.project = Project.objects.create(
            name='Retry Board', key='RTB', created_by=self.admin,
        )
        self.task = Task.objects.create(
            project=self.project, title='Retry task', priority='LOW',
        )
        self.task_ct = ContentType.objects.get_for_model(Task)
        self.rule = WorkflowRule.objects.create(
            name='Retry rule',
            target_content_type=self.task_ct,
            trigger_type='UPDATED',
            trigger_conditions={},
            actions=[],
            created_by=self.admin,
            is_active=True,
        )

    def _run(self, actions):
        self.rule.actions = actions
        self.rule.save(update_fields=['actions'])
        return execute_workflow_rule(self.rule, self.task, triggered_by=self.admin)

    def test_action_retries_after_exception_and_succeeds(self):
        with patch('automation.utils.execute_action', side_effect=[
            RuntimeError('temporary failure'),
            {'success': True, 'new_status': 'REVIEW'},
        ]) as action:
            execution = self._run([
                {'type': 'update_status', 'status': 'REVIEW'},
            ])

        self.assertEqual(action.call_count, 2)
        self.assertEqual(execution.status, WorkflowExecution.Status.SUCCESS)
        item = execution.actions_executed[0]
        self.assertTrue(item['result']['success'])
        self.assertEqual(item['attempts'], 2)
        self.assertIn('after 2 attempts', execution.execution_log)

    def test_validation_error_is_not_retried(self):
        initial_status = self.task.status
        with patch('automation.utils.execute_action', wraps=execute_action) as action:
            execution = self._run([
                {'type': 'update_status', 'status': 'NOT_A_STATUS'},
            ])

        self.assertEqual(action.call_count, 1)
        item = execution.actions_executed[0]
        self.assertFalse(item['result']['success'])
        self.assertEqual(item['attempts'], 1)
        self.assertEqual(execution.status, WorkflowExecution.Status.FAILED)
        self.assertIn('Action failed: update_status: Invalid status', execution.execution_log)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, initial_status)

    def test_exception_failure_stops_after_max_attempts(self):
        with self.settings(AUTOMATION_ACTION_MAX_ATTEMPTS=3):
            with patch('automation.utils.execute_action', side_effect=RuntimeError('still down')) as action:
                execution = self._run([
                    {'type': 'send_notification', 'user_ids': [self.admin.id]},
                ])

        self.assertEqual(action.call_count, 3)
        item = execution.actions_executed[0]
        self.assertFalse(item['result']['success'])
        self.assertEqual(item['attempts'], 3)
        self.assertEqual(execution.status, WorkflowExecution.Status.FAILED)
        self.assertIn('after 3 attempts', execution.execution_log)

    def test_mixed_result_marks_partial_and_keeps_success(self):
        execution = self._run([
            {'type': 'set_priority', 'priority': 'HIGH'},
            {'type': 'update_status', 'status': 'NOT_A_STATUS'},
        ])

        self.assertEqual(execution.status, WorkflowExecution.Status.PARTIAL)
        self.task.refresh_from_db()
        self.assertEqual(self.task.priority, 'HIGH')
        self.assertEqual(execution.actions_executed[0]['attempts'], 1)
        self.assertEqual(execution.actions_executed[1]['attempts'], 1)
        self.assertIn('Executed action: set_priority', execution.execution_log)
        self.assertIn('Action failed: update_status', execution.execution_log)

    def test_webhook_action_uses_its_own_retries(self):
        with patch('automation.utils.execute_action', return_value={
            'success': False, 'error': 'Webhook not found',
        }) as action:
            execution = self._run([
                {'type': 'trigger_webhook', 'webhook_id': 999999},
            ])

        self.assertEqual(action.call_count, 1)
        self.assertEqual(execution.actions_executed[0]['attempts'], 1)
        self.assertEqual(execution.status, WorkflowExecution.Status.FAILED)

    def test_queued_job_records_retried_action(self):
        self.rule.actions = [{'type': 'update_status', 'status': 'REVIEW'}]
        self.rule.save(update_fields=['actions'])
        self.task.title = 'Changed task'
        self.task.save()
        job = AutomationJob.objects.get()
        with patch('automation.utils.execute_action', side_effect=[
            RuntimeError('temporary failure'),
            {'success': True, 'new_status': 'REVIEW'},
        ]):
            call_command('run_automation_jobs', stdout=StringIO())

        job.refresh_from_db()
        self.assertEqual(job.status, AutomationJob.Status.DONE)
        execution = WorkflowExecution.objects.get(rule=self.rule)
        self.assertEqual(execution.status, WorkflowExecution.Status.SUCCESS)
        self.assertEqual(execution.actions_executed[0]['attempts'], 2)
