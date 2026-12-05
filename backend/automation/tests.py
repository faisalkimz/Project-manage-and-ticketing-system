from rest_framework.test import APITestCase
from rest_framework import status
from django.contrib.contenttypes.models import ContentType
from users.models import User
from projects.models import Task
from .models import Webhook, WebhookLog, WorkflowRule


class AutomationApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='auto_admin', email='auto@test.com', password='Password123!', role='ADMIN')
        self.client.force_authenticate(user=self.user)
        self.task_ct = ContentType.objects.get_for_model(Task)

    def test_workflow_rule_execution_and_scheduled_run(self):
        rule = WorkflowRule.objects.create(
            name='Daily Digest Rule',
            target_content_type=self.task_ct,
            trigger_type='SCHEDULED',
            is_scheduled=True,
            schedule_cron='0 9 * * 1-5',
            actions=[{'type': 'notify', 'message': 'Daily check'}],
            created_by=self.user,
            is_active=True,
        )
        test_res = self.client.post(f'/api/automation/rules/{rule.id}/test_execution/', {}, format='json')
        self.assertEqual(test_res.status_code, status.HTTP_200_OK)

        sched_res = self.client.post('/api/automation/rules/run-scheduled/', {}, format='json')
        self.assertEqual(sched_res.status_code, status.HTTP_200_OK)
        self.assertEqual(sched_res.data['executed_count'], 1)

        rule.refresh_from_db()
        self.assertEqual(rule.execution_count, 2)

    def test_slack_webhook_requires_url(self):
        res = self.client.post('/api/automation/webhooks/send-slack/', {'message': 'Hello'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_send_slack_rejects_internal_urls(self):
        for url in (
            'http://127.0.0.1:8000/admin/',
            'http://localhost/hook',
            'http://169.254.169.254/latest/meta-data/',
            'http://10.0.0.5/hook',
            'file:///etc/passwd',
        ):
            res = self.client.post(
                '/api/automation/webhooks/send-slack/',
                {'message': 'Hello', 'webhook_url': url},
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, url)

    def test_webhook_test_action_rejects_internal_url(self):
        webhook = Webhook.objects.create(
            name='Internal probe',
            url='http://169.254.169.254/latest/meta-data/',
            event='task.created',
            created_by=self.user,
        )
        res = self.client.post(f'/api/automation/webhooks/{webhook.id}/test/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(WebhookLog.objects.filter(webhook=webhook).count(), 0)
