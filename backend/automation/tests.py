import socket
from unittest.mock import Mock, patch

from rest_framework.test import APITestCase
from rest_framework import status
from rest_framework.exceptions import ValidationError
from django.contrib.contenttypes.models import ContentType
from knowledge.models import Document
from users.models import User
from projects.models import Task
from .models import Webhook, WebhookLog, WorkflowRule
from .utils import execute_workflow_rule, send_webhook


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

    def test_automated_delivery_rejects_internal_url(self):
        webhook = Webhook.objects.create(
            name='Internal probe',
            url='http://169.254.169.254/latest/meta-data/',
            event='task.created',
            created_by=self.user,
        )
        with patch('automation.utils.requests.post') as post:
            with self.assertRaises(ValidationError):
                send_webhook(webhook, {'event': 'test'})
        post.assert_not_called()
        self.assertEqual(WebhookLog.objects.filter(webhook=webhook).count(), 0)

    def test_workflow_webhook_action_rejects_internal_url(self):
        webhook = Webhook.objects.create(
            name='Internal probe',
            url='http://10.0.0.5/hook',
            event='task.created',
            created_by=self.user,
        )
        document = Document.objects.create(title='Target', uploaded_by=self.user)
        rule = WorkflowRule.objects.create(
            name='Webhook rule',
            target_content_type=ContentType.objects.get_for_model(Document),
            trigger_type='MANUAL',
            actions=[{'type': 'trigger_webhook', 'webhook_id': webhook.id}],
            created_by=self.user,
            is_active=True,
        )
        with patch('automation.utils.requests.post') as post:
            execution = execute_workflow_rule(rule, document, triggered_by=self.user)
        post.assert_not_called()
        self.assertNotEqual(execution.status, 'SUCCESS')

    def test_webhook_create_rejects_internal_url(self):
        for url in (
            'http://127.0.0.1:8000/hook',
            'http://localhost/hook',
            'http://169.254.169.254/latest/meta-data/',
            'http://192.168.1.10/hook',
            'http://100.64.0.1/hook',  # carrier-grade NAT
            'http://224.0.0.1/hook',  # multicast
        ):
            res = self.client.post(
                '/api/automation/webhooks/',
                {'name': 'Probe', 'url': url, 'event': 'TASK_CREATED'},
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, url)
            self.assertIn('url', res.data, url)
        self.assertEqual(Webhook.objects.count(), 0)

    def test_webhook_create_accepts_public_url(self):
        res = self.client.post(
            '/api/automation/webhooks/',
            {'name': 'Public', 'url': 'http://93.184.216.34/hook', 'event': 'TASK_CREATED'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(Webhook.objects.get().url, 'http://93.184.216.34/hook')

    def test_webhook_create_rejects_malformed_url(self):
        for url in ('http://[::1', 'http:///no-host', 'http://example.com:port/hook'):
            res = self.client.post(
                '/api/automation/webhooks/',
                {'name': 'Probe', 'url': url, 'event': 'TASK_CREATED'},
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, url)
            self.assertIn('url', res.data, url)
        self.assertEqual(Webhook.objects.count(), 0)

    def test_webhook_create_does_not_resolve_dns(self):
        with patch('automation.net.socket.getaddrinfo') as getaddrinfo:
            res = self.client.post(
                '/api/automation/webhooks/',
                {
                    'name': 'Not live yet',
                    'url': 'https://hooks.not-live-yet.invalid/hook',
                    'event': 'TASK_CREATED',
                },
                format='json',
            )
        getaddrinfo.assert_not_called()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

    def _hostname_webhook(self):
        return Webhook.objects.create(
            name='Rebind',
            url='https://hooks.example.com/hook',
            event='TASK_CREATED',
            created_by=self.user,
        )

    def test_delivery_rejects_hostname_resolving_to_private_ip(self):
        webhook = self._hostname_webhook()
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('10.0.0.7', 443))]
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.utils.requests.post') as post:
            with self.assertRaises(ValidationError):
                send_webhook(webhook, {'event': 'test'})
        post.assert_not_called()

    def test_delivery_rejects_if_any_resolved_address_is_private(self):
        webhook = self._hostname_webhook()
        resolved = [
            (socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443)),
            (socket.AF_INET, socket.SOCK_STREAM, 6, '', ('10.0.0.7', 443)),
        ]
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.utils.requests.post') as post:
            with self.assertRaises(ValidationError):
                send_webhook(webhook, {'event': 'test'})
        post.assert_not_called()

    def test_delivery_rejects_unresolvable_host(self):
        webhook = self._hostname_webhook()
        with patch('automation.net.socket.getaddrinfo', side_effect=socket.gaierror), \
                patch('automation.utils.requests.post') as post:
            with self.assertRaises(ValidationError):
                send_webhook(webhook, {'event': 'test'})
        post.assert_not_called()

    def test_delivery_allows_public_host(self):
        webhook = self._hostname_webhook()
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443))]
        response = Mock(status_code=200, text='ok')
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.utils.requests.post', return_value=response) as post:
            send_webhook(webhook, {'event': 'test'})
        post.assert_called_once()
        self.assertEqual(WebhookLog.objects.filter(webhook=webhook, status='SUCCESS').count(), 1)

    def test_delivery_does_not_follow_redirects(self):
        webhook = self._hostname_webhook()
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443))]
        redirect = Mock(
            status_code=302,
            text='',
            headers={'Location': 'http://169.254.169.254/latest/meta-data/'},
        )
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.utils.requests.post', return_value=redirect) as post:
            send_webhook(webhook, {'event': 'test'})
        self.assertEqual(post.call_count, 1)
        self.assertFalse(post.call_args.kwargs['allow_redirects'])
        log = WebhookLog.objects.get(webhook=webhook)
        self.assertEqual(log.status, 'FAILED')
        self.assertEqual(log.status_code, 302)
        webhook.refresh_from_db()
        self.assertEqual((webhook.success_count, webhook.failure_count), (0, 1))

    def test_webhook_test_action_reports_redirect_as_failure(self):
        webhook = Webhook.objects.create(
            name='Redirect',
            url='http://93.184.216.34/hook',
            event='TASK_CREATED',
            created_by=self.user,
        )
        redirect = Mock(status_code=307, text='')
        with patch('automation.utils.requests.post', return_value=redirect):
            res = self.client.post(f'/api/automation/webhooks/{webhook.id}/test/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data['success'])
        self.assertEqual(res.data['status_code'], 307)

    def test_send_slack_does_not_follow_redirects(self):
        redirect = Mock(status_code=302, text='')
        with patch('automation.views.requests.post', return_value=redirect) as post:
            res = self.client.post(
                '/api/automation/webhooks/send-slack/',
                {'message': 'Hi', 'webhook_url': 'http://93.184.216.34/hook'},
                format='json',
            )
        self.assertEqual(post.call_count, 1)
        self.assertFalse(post.call_args.kwargs['allow_redirects'])
        self.assertEqual(res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertFalse(res.data['success'])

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
