"""Form submitted, approval granted and overdue triggers."""
from datetime import timedelta
from io import StringIO

from django.contrib.contenttypes.models import ContentType
from django.core.management import call_command
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from automation.models import WorkflowExecution, WorkflowRule
from form_builder.models import Form
from knowledge.models import Document, DocumentApproval
from projects.models import ApprovalRequest, Project, Task
from timetracking.models import TimeEntry
from users.models import Enterprise, User


def run_automation_jobs():
    call_command('run_automation_jobs', stdout=StringIO())


class AutomationTriggerEventTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Trigger Org', domain='trigger-org.test')
        self.other_company = Enterprise.objects.create(
            name='Other Trigger Org', domain='other-trigger.test',
        )
        self.admin = User.objects.create_user(
            username='trigger_admin', email='admin@trigger-org.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.member = User.objects.create_user(
            username='trigger_member', email='member@trigger-org.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='trigger_outside', email='outside@other-trigger.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Trigger Board', key='TRIG', created_by=self.admin,
        )
        self.project.members.add(self.admin, self.member)
        self.task = Task.objects.create(project=self.project, title='Overdue candidate')
        self.project_b = Project.objects.create(
            name='Outside Board', key='OUTB', created_by=self.outsider,
        )
        self.task_ct = ContentType.objects.get_for_model(Task)
        self.document_ct = ContentType.objects.get_for_model(Document)
        self.time_entry_ct = ContentType.objects.get_for_model(TimeEntry)

    def _rule(self, trigger_type, content_type=None, user=None):
        return WorkflowRule.objects.create(
            name=f'{trigger_type} rule',
            target_content_type=content_type or self.task_ct,
            trigger_type=trigger_type,
            trigger_conditions={},
            actions=[
                {
                    'type': 'send_notification',
                    'user_ids': [self.admin.id],
                    'message': 'Triggered',
                },
            ],
            created_by=user or self.admin,
            is_active=True,
        )

    def test_form_submission_fires_form_submitted_rule_on_created_task(self):
        form = Form.objects.create(
            name='Intake', target_type='TASK', project=self.project,
            priority='HIGH', created_by=self.admin, enterprise=self.company,
            fields=[
                {'id': 'field_1', 'label': 'Title', 'type': 'text', 'required': True},
                {'id': 'field_2', 'label': 'Details', 'type': 'textarea', 'required': False},
            ],
        )
        rule = self._rule('FORM_SUBMITTED')
        outsider_rule = self._rule(
            'FORM_SUBMITTED', user=self.outsider,
        )

        self.client.force_authenticate(user=None)
        res = self.client.post(
            f'/api/forms/public/{form.public_token}/',
            {'data': {'field_1': 'Submitted task', 'field_2': 'Details'}},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)

        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)
        self.assertEqual(WorkflowExecution.objects.filter(rule=outsider_rule).count(), 0)

    def test_task_approval_granted_fires_and_rejection_does_not(self):
        approval = ApprovalRequest.objects.create(
            project=self.project, task=self.task, kind='TASK',
            title='Approve the release', requested_by=self.member,
        )
        rule = self._rule('APPROVAL_GRANTED')

        self.client.force_authenticate(user=self.admin)
        res = self.client.post(
            f'/api/projects/approvals/{approval.id}/approve/', {}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

        second = ApprovalRequest.objects.create(
            project=self.project, task=self.task, kind='TASK',
            title='Reject me', requested_by=self.member,
        )
        res = self.client.post(
            f'/api/projects/approvals/{second.id}/reject/', {}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_document_approval_granted_fires_on_the_document(self):
        document = Document.objects.create(title='Release notes', uploaded_by=self.admin)
        approval = DocumentApproval.objects.create(
            document=document, requested_by=self.member,
        )
        rule = self._rule('APPROVAL_GRANTED', content_type=self.document_ct)

        self.client.force_authenticate(user=self.admin)
        res = self.client.post(
            f'/api/knowledge/document-approvals/{approval.id}/approve/', {}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_time_entry_approval_granted_fires(self):
        entry = TimeEntry.objects.create(
            user=self.member, project=self.project, duration_minutes=30,
        )
        rule = self._rule('APPROVAL_GRANTED', content_type=self.time_entry_ct)

        self.client.force_authenticate(user=self.admin)
        res = self.client.post(
            f'/api/timetracking/entries/{entry.id}/approve/', {}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_overdue_command_alerts_once_and_skips_done_and_other_company(self):
        rule = self._rule('OVERDUE')
        self.task.due_date = timezone.now() - timedelta(hours=2)
        self.task.save()

        call_command('run_overdue_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

        call_command('run_overdue_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

        done_task = Task.objects.create(
            project=self.project, title='Finished late', status='DONE',
            due_date=timezone.now() - timedelta(hours=2),
        )
        Task.objects.create(
            project=self.project_b, title='Other company overdue',
            due_date=timezone.now() - timedelta(hours=2),
        )
        call_command('run_overdue_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)
        self.assertNotIn(
            done_task.id,
            WorkflowExecution.objects.filter(rule=rule).values_list('target_object_id', flat=True),
        )
