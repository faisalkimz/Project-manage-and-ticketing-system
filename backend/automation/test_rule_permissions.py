"""Workflow rules run only when the rule creator can act on the item."""
from django.contrib.contenttypes.models import ContentType
from rest_framework import status
from rest_framework.test import APITestCase

from automation.models import WorkflowExecution, WorkflowRule
from automation.utils import execute_workflow_rule
from projects.models import Project, ProjectMember, Task
from tickets.models import Ticket
from users.models import Enterprise, User


class RulePermissionTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='RulePerm A', domain='ruleperm-a.test')
        self.company_b = Enterprise.objects.create(name='RulePerm B', domain='ruleperm-b.test')
        self.admin_a = User.objects.create_user(
            username='rp_admin_a', email='admin@ruleperm-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.member_a = User.objects.create_user(
            username='rp_member_a', email='member@ruleperm-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.viewer_a = User.objects.create_user(
            username='rp_viewer_a', email='viewer@ruleperm-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.admin_b = User.objects.create_user(
            username='rp_admin_b', email='admin@ruleperm-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Visible Board', key='RPV', created_by=self.admin_a,
        )
        self.project.members.add(self.admin_a, self.member_a, self.viewer_a)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer_a,
            role=ProjectMember.Role.VIEWER,
        )
        self.secret_project = Project.objects.create(
            name='Secret Board', key='RPS', created_by=self.admin_a,
        )
        self.secret_project.members.add(self.admin_a)
        self.task = Task.objects.create(
            project=self.project, title='Open task', status='TODO',
        )
        self.secret_task = Task.objects.create(
            project=self.secret_project, title='Secret task', status='TODO',
        )
        self.task_ct = ContentType.objects.get_for_model(Task)

    def _rule(self, owner, actions=None):
        return WorkflowRule.objects.create(
            name='Set review',
            target_content_type=self.task_ct,
            trigger_type='UPDATED',
            actions=actions or [{'type': 'update_status', 'status': 'REVIEW'}],
            created_by=owner,
            is_active=True,
        )

    def test_member_rule_runs_on_a_task_in_their_project(self):
        rule = self._rule(self.member_a)
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin_a)
        self.assertEqual(execution.status, 'SUCCESS')
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'REVIEW')

    def test_member_rule_is_skipped_on_a_project_they_cannot_open(self):
        rule = self._rule(self.member_a)
        execution = execute_workflow_rule(rule, self.secret_task, triggered_by=self.admin_a)
        self.assertEqual(execution.status, WorkflowExecution.Status.SKIPPED)
        self.assertIn('permission', execution.execution_log.lower())
        self.secret_task.refresh_from_db()
        self.assertEqual(self.secret_task.status, 'TODO')
        self.assertEqual(execution.actions_executed, [])

    def test_viewer_rule_is_skipped(self):
        rule = self._rule(self.viewer_a)
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin_a)
        self.assertEqual(execution.status, WorkflowExecution.Status.SKIPPED)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'TODO')

    def test_other_company_rule_is_skipped_even_on_a_direct_call(self):
        rule = self._rule(self.admin_b)
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin_b)
        self.assertEqual(execution.status, WorkflowExecution.Status.SKIPPED)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'TODO')

    def test_rule_stops_when_owner_loses_project_membership(self):
        rule = self._rule(self.member_a)
        self.project.members.remove(self.member_a)
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin_a)
        self.assertEqual(execution.status, WorkflowExecution.Status.SKIPPED)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'TODO')

    def test_rule_stops_when_owner_is_deactivated(self):
        rule = self._rule(self.member_a)
        self.member_a.is_active = False
        self.member_a.save(update_fields=['is_active'])
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin_a)
        self.assertEqual(execution.status, WorkflowExecution.Status.SKIPPED)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'TODO')

    def test_admin_rule_runs_on_a_task_in_the_company(self):
        rule = self._rule(self.admin_a)
        execution = execute_workflow_rule(rule, self.secret_task, triggered_by=self.admin_a)
        self.assertEqual(execution.status, 'SUCCESS')
        self.secret_task.refresh_from_db()
        self.assertEqual(self.secret_task.status, 'REVIEW')

    def test_rule_does_not_run_on_queued_signal_without_permission(self):
        self._rule(self.member_a)
        # The member can see the task, so the queue runs the rule; the result
        # must still be a skip on a project where they have no rights.
        Task.objects.filter(pk=self.secret_task.pk).update(priority='HIGH')
        from django.core.management import call_command
        from io import StringIO

        self.secret_task.priority = 'CRITICAL'
        self.secret_task.save()
        call_command('run_automation_jobs', stdout=StringIO())
        self.secret_task.refresh_from_db()
        self.assertEqual(self.secret_task.status, 'TODO')
        self.assertFalse(
            WorkflowExecution.objects.filter(
                rule__created_by=self.member_a, status='SUCCESS',
            ).exists()
        )

    def test_ticket_rule_is_company_scoped(self):
        ticket_ct = ContentType.objects.get_for_model(Ticket)
        ticket = Ticket.objects.create(
            title='Printer broken', description='It jams',
            submitted_by=self.admin_a,
        )
        rule_a = WorkflowRule.objects.create(
            name='Ticket status', target_content_type=ticket_ct,
            trigger_type='UPDATED',
            actions=[{'type': 'update_status', 'status': 'IN_PROGRESS'}],
            created_by=self.admin_a, is_active=True,
        )
        execution = execute_workflow_rule(
            rule_a, ticket, triggered_by=self.admin_a,
        )
        self.assertEqual(execution.status, 'SUCCESS')
        ticket.refresh_from_db()
        self.assertEqual(ticket.status, 'IN_PROGRESS')

        rule_b = WorkflowRule.objects.create(
            name='Foreign ticket status', target_content_type=ticket_ct,
            trigger_type='UPDATED',
            actions=[{'type': 'update_status', 'status': 'CLOSED'}],
            created_by=self.admin_b, is_active=True,
        )
        execution = execute_workflow_rule(
            rule_b, ticket, triggered_by=self.admin_b,
        )
        self.assertEqual(execution.status, WorkflowExecution.Status.SKIPPED)
        ticket.refresh_from_db()
        self.assertEqual(ticket.status, 'IN_PROGRESS')

    def test_rule_cannot_change_another_projects_task_through_the_queue(self):
        self.client.force_authenticate(user=self.member_a)
        res = self.client.post('/api/automation/rules/', {
            'name': 'Member status rule',
            'target_model': 'task',
            'trigger_type': 'UPDATED',
            'actions': [{'type': 'update_status', 'status': 'REVIEW'}],
            'is_active': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        self.client.force_authenticate(user=self.admin_a)
        res = self.client.patch(
            f'/api/projects/tasks/{self.secret_task.id}/',
            {'title': 'Secret task edited'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        from django.core.management import call_command
        from io import StringIO

        call_command('run_automation_jobs', stdout=StringIO())
        self.secret_task.refresh_from_db()
        self.assertEqual(self.secret_task.status, 'TODO')
