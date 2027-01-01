import os
import socket
from datetime import timedelta
from io import StringIO
from unittest.mock import ANY, Mock, patch

import requests
from requests import Request
from urllib3.exceptions import MaxRetryError, NewConnectionError
from rest_framework.test import APITestCase


def run_automation_jobs():
    """Run queued rule events, as the scheduler does after the save."""
    call_command('run_automation_jobs', stdout=StringIO())
from rest_framework import status
from rest_framework.exceptions import ValidationError
from django.contrib.contenttypes.models import ContentType
from django.core.management import call_command
from django.utils import timezone
from activity.models import Comment
from collaboration.models import Notification
from knowledge.models import Document
from users.models import Enterprise, User, OAuthConnection
from projects.models import Project, Task
from .models import (
    AutomationTemplate, BackgroundJob, Webhook, WebhookLog, WorkflowExecution,
    WorkflowRule,
)
from .net import DeliveryTarget, _PinnedAddressAdapter, delivery_target
from .utils import evaluate_conditions, execute_workflow_rule, send_webhook


class AutomationApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='auto_admin', email='auto@test.com', password='Password123!', role='ADMIN')
        self.client.force_authenticate(user=self.user)
        self.task_ct = ContentType.objects.get_for_model(Task)

    def test_workflow_rule_execution_and_scheduled_run(self):
        project = Project.objects.create(name='Auto Project', created_by=self.user)
        Task.objects.create(project=project, title='Auto task')
        rule = WorkflowRule.objects.create(
            name='Daily Digest Rule',
            target_content_type=self.task_ct,
            trigger_type='SCHEDULED',
            is_scheduled=True,
            schedule_cron='0 9 * * 1-5',
            actions=[{
                'type': 'notify', 'user_ids': [self.user.id],
                'message': 'Daily check',
            }],
            created_by=self.user,
            is_active=True,
        )
        test_res = self.client.post(f'/api/automation/rules/{rule.id}/test_execution/', {}, format='json')
        self.assertEqual(test_res.status_code, status.HTTP_200_OK, test_res.data)
        self.assertEqual(test_res.data['status'], 'SUCCESS')
        self.assertEqual(
            Notification.objects.filter(
                user=self.user, description='Daily check',
            ).count(),
            1,
        )

        sched_res = self.client.post('/api/automation/rules/run-scheduled/', {}, format='json')
        self.assertEqual(sched_res.status_code, status.HTTP_200_OK)
        self.assertEqual(sched_res.data['executed_count'], 1)
        self.assertEqual(sched_res.data['executed'][0]['status'], 'SUCCESS')
        self.assertEqual(
            Notification.objects.filter(
                user=self.user, description='Daily check',
            ).count(),
            2,
        )

        rule.refresh_from_db()
        self.assertEqual(rule.execution_count, 2)

    def test_test_execution_needs_an_item_and_refuses_other_company_item(self):
        rule = WorkflowRule.objects.create(
            name='Lonely Rule',
            target_content_type=self.task_ct,
            trigger_type='CREATED',
            actions=[{'type': 'notify', 'message': 'Hi'}],
            created_by=self.user,
            is_active=True,
        )
        empty = self.client.post(
            f'/api/automation/rules/{rule.id}/test_execution/', {}, format='json',
        )
        self.assertEqual(empty.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(WorkflowExecution.objects.filter(rule=rule).exists())

        other = User.objects.create_user(
            username='auto_other', email='other@auto.test',
            password='Password123!', role='ADMIN',
        )
        other_project = Project.objects.create(name='Other', created_by=other)
        foreign_task = Task.objects.create(project=other_project, title='Secret')
        blocked = self.client.post(
            f'/api/automation/rules/{rule.id}/test_execution/',
            {'test_object_id': foreign_task.id}, format='json',
        )
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

    def test_scheduled_command_honors_cron_and_skips_without_item(self):
        from datetime import datetime

        from .scheduled_scan import cron_matches

        self.assertTrue(cron_matches('0 9 * * 1-5', datetime(2026, 1, 5, 9, 0)))
        self.assertFalse(cron_matches('0 9 * * 1-5', datetime(2026, 1, 5, 9, 1)))
        self.assertFalse(cron_matches('0 9 * * 1-5', datetime(2026, 1, 4, 9, 0)))
        self.assertFalse(cron_matches('not a cron', datetime(2026, 1, 5, 9, 0)))
        self.assertTrue(cron_matches('*/15 8-10 * * *', datetime(2026, 1, 5, 9, 30)))

        rule = WorkflowRule.objects.create(
            name='Morning rule',
            target_content_type=self.task_ct,
            trigger_type='SCHEDULED',
            is_scheduled=True,
            schedule_cron='0 9 * * 1-5',
            actions=[{
                'type': 'notify', 'user_ids': [self.user.id],
                'message': 'Morning',
            }],
            created_by=self.user,
            is_active=True,
        )
        with patch(
            'automation.scheduled_scan.timezone.localtime',
            return_value=datetime(2026, 1, 5, 8, 59),
        ):
            call_command('run_scheduled_automations', stdout=StringIO())
        self.assertFalse(WorkflowExecution.objects.filter(rule=rule).exists())

        with patch(
            'automation.scheduled_scan.timezone.localtime',
            return_value=datetime(2026, 1, 5, 9, 0),
        ):
            call_command('run_scheduled_automations', stdout=StringIO())
        skipped = WorkflowExecution.objects.get(rule=rule)
        self.assertEqual(skipped.status, 'SKIPPED')
        self.assertIn('No item', skipped.execution_log)

        project = Project.objects.create(name='Morning Project', created_by=self.user)
        Task.objects.create(project=project, title='Morning task')
        with patch(
            'automation.scheduled_scan.timezone.localtime',
            return_value=datetime(2026, 1, 6, 9, 0),
        ):
            call_command('run_scheduled_automations', stdout=StringIO())
        ran = WorkflowExecution.objects.filter(rule=rule).order_by('-id').first()
        self.assertEqual(ran.status, 'SUCCESS')
        self.assertEqual(
            Notification.objects.filter(
                user=self.user, description='Morning',
            ).count(),
            1,
        )

    def test_slack_webhook_requires_url(self):
        res = self.client.post('/api/automation/webhooks/send-slack/', {'message': 'Hello'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_slack_app_message_uses_saved_token(self):
        OAuthConnection.objects.create(
            user=self.user, provider='slack', provider_user_id='U1',
            access_token='xoxb-test-token', scopes='chat:write',
        )
        fake = Mock()
        fake.ok = True
        fake.status_code = 200
        fake.content = b'{}'
        fake.json.return_value = {'ok': True, 'channel': 'C123', 'ts': '1.0'}
        with patch('automation.views.requests.post', return_value=fake) as post:
            res = self.client.post(
                '/api/automation/webhooks/send-slack/',
                {'channel': 'C123', 'message': 'Hello app'},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(res.data['success'])
        self.assertEqual(post.call_args.args[0], 'https://slack.com/api/chat.postMessage')
        self.assertEqual(
            post.call_args.kwargs['headers']['Authorization'], 'Bearer xoxb-test-token'
        )
        self.assertEqual(post.call_args.kwargs['json'], {'channel': 'C123', 'text': 'Hello app'})

    def test_slack_app_message_requires_saved_token(self):
        res = self.client.post(
            '/api/automation/webhooks/send-slack/',
            {'channel': 'C123', 'message': 'Hello app'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_send_teams_requires_url(self):
        res = self.client.post('/api/automation/webhooks/send-teams/', {'message': 'Hello'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_send_teams_allows_teams_without_registration(self):
        response = Mock(status_code=200, text='ok')
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443))]
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.net.requests.Session.post', return_value=response) as post:
            res = self.client.post(
                '/api/automation/webhooks/send-teams/',
                {'message': 'Hi', 'webhook_url': 'https://example.webhook.office.com/webhookb2/abc'},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(res.data['success'])
    def test_send_slack_rejects_internal_urls(self):
        for url in (
            'http://127.0.0.1:8000/admin/',
            'http://localhost/hook',
            'http://169.254.169.254/latest/meta-data/',
            'http://10.0.0.5/hook',
            'file:///etc/passwd',
        ):
            # Registered, so the caller is allowed to name it and the refusal
            # that follows is the address screen's, not the reach check's.
            Webhook.objects.create(name='Internal', url=url, event='TASK_CREATED', created_by=self.user)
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
        with patch('automation.net.requests.Session.post') as post:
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
        with patch('automation.net.requests.Session.post') as post:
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
                patch('automation.net.requests.Session.post') as post:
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
                patch('automation.net.requests.Session.post') as post:
            with self.assertRaises(ValidationError):
                send_webhook(webhook, {'event': 'test'})
        post.assert_not_called()

    def test_delivery_rejects_unresolvable_host(self):
        webhook = self._hostname_webhook()
        with patch('automation.net.socket.getaddrinfo', side_effect=socket.gaierror), \
                patch('automation.net.requests.Session.post') as post:
            with self.assertRaises(ValidationError):
                send_webhook(webhook, {'event': 'test'})
        post.assert_not_called()

    def test_delivery_allows_public_host(self):
        webhook = self._hostname_webhook()
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443))]
        response = Mock(status_code=200, text='ok')
        with patch('automation.net.socket.getaddrinfo', return_value=resolved) as getaddrinfo, \
                patch('automation.net.requests.Session.post', return_value=response) as post:
            send_webhook(webhook, {'event': 'test'})
        getaddrinfo.assert_called_once()
        post.assert_called_once()
        # The URL and Host still name the endpoint; only the connection is pinned.
        self.assertEqual(post.call_args.args[0], 'https://hooks.example.com/hook')
        self.assertEqual(post.call_args.kwargs['headers']['Host'], 'hooks.example.com')
        self.assertEqual(WebhookLog.objects.filter(webhook=webhook, status='SUCCESS').count(), 1)

    def test_delivery_connects_only_to_the_checked_address(self):
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443))]
        with patch('automation.net.socket.getaddrinfo', return_value=resolved):
            target = delivery_target('https://hooks.example.com/hook')
        self.assertEqual((target.hostname, target.addresses), ('hooks.example.com', ('93.184.216.34',)))

        request = Request('POST', target.url).prepare()
        conn = _PinnedAddressAdapter(target.hostname, target.addresses[0]).get_connection_with_tls_context(
            request, verify=True
        )
        # The socket goes to the address the check approved, not wherever a
        # second DNS answer would point.
        self.assertEqual((conn.host, conn.port), ('93.184.216.34', 443))
        # The name is still what the server sees and the certificate is checked against.
        self.assertEqual(request.url, 'https://hooks.example.com/hook')
        self.assertEqual(target.host_header, 'hooks.example.com')
        self.assertEqual(conn.conn_kw['server_hostname'], 'hooks.example.com')
        self.assertEqual(conn.assert_hostname, 'hooks.example.com')

    def test_host_header_keeps_the_name_and_its_port(self):
        # A literal address is used here only because it needs no DNS; the
        # header must still carry the bracketed name and non-default port.
        target = DeliveryTarget('https://[2606:2800::1]:8443/hook', '2606:2800::1', ('2606:2800::1',))
        self.assertEqual(target.host_header, '[2606:2800::1]:8443')

    def test_delivery_falls_back_to_the_next_approved_address(self):
        resolved = [
            (socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443)),
            (socket.AF_INET6, socket.SOCK_STREAM, 6, '', ('2606:2800:220:1:248:1893:25c8:1946', 443, 0, 0)),
        ]
        refused = requests.ConnectionError(
            MaxRetryError(None, 'https://hooks.example.com/hook', reason=NewConnectionError(None, 'refused'))
        )
        response = Mock(status_code=200, text='ok')
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.net._PinnedAddressAdapter') as adapter, \
                patch('automation.net.requests.Session.post', side_effect=[refused, response]) as post:
            target = delivery_target('https://hooks.example.com/hook')
            self.assertEqual(len(target.addresses), 2)
            result = target.post(json={'a': 1})
        # An unreachable address does not fail a delivery another one could make.
        self.assertIs(result, response)
        self.assertEqual(post.call_count, 2)
        self.assertEqual([call.args[1] for call in adapter.call_args_list], list(target.addresses))

    def test_delivery_does_not_resend_after_the_payload_may_have_been_sent(self):
        resolved = [
            (socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443)),
            (socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.35', 443)),
        ]
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.net.requests.Session.post',
                      side_effect=requests.ReadTimeout('read timed out')) as post:
            target = delivery_target('https://hooks.example.com/hook')
            with self.assertRaises(requests.ReadTimeout):
                target.post(json={'a': 1})
        # The request was written, so repeating it elsewhere could deliver twice.
        self.assertEqual(post.call_count, 1)

    def test_delivery_ignores_environment_proxies(self):
        target = delivery_target('http://93.184.216.34/hook')
        env = {'HTTP_PROXY': 'http://10.1.2.3:3128', 'http_proxy': 'http://10.1.2.3:3128',
               'NO_PROXY': '', 'no_proxy': ''}
        with patch.dict(os.environ, env), \
                patch('automation.net.requests.Session') as session_cls:
            target.post(json={'a': 1})
        session = session_cls.return_value
        # A proxy would resolve the name itself and bypass the pin.
        self.assertIs(session.trust_env, False)
        session.mount.assert_called_once_with('http://', ANY)

    def test_delivery_does_not_follow_redirects(self):
        webhook = self._hostname_webhook()
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443))]
        redirect = Mock(
            status_code=302,
            text='',
            headers={'Location': 'http://169.254.169.254/latest/meta-data/'},
        )
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.net.requests.Session.post', return_value=redirect) as post:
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
        with patch('automation.net.requests.Session.post', return_value=redirect):
            res = self.client.post(f'/api/automation/webhooks/{webhook.id}/test/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data['success'])
        self.assertEqual(res.data['status_code'], 307)

    def test_send_slack_allows_a_registered_webhook(self):
        response = Mock(status_code=200, text='ok')
        Webhook.objects.create(
            name='Mine', url='http://93.184.216.34/hook', event='TASK_CREATED', created_by=self.user
        )
        with patch('automation.net.requests.Session.post', return_value=response) as post:
            res = self.client.post(
                '/api/automation/webhooks/send-slack/',
                {'message': 'Hi', 'webhook_url': 'http://93.184.216.34/hook'},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data['success'])
        self.assertEqual(post.call_count, 1)

    def test_send_slack_allows_slack_without_registration(self):
        response = Mock(status_code=200, text='ok')
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', 443))]
        with patch('automation.net.socket.getaddrinfo', return_value=resolved), \
                patch('automation.net.requests.Session.post', return_value=response) as post:
            res = self.client.post(
                '/api/automation/webhooks/send-slack/',
                {'message': 'Hi', 'webhook_url': 'https://hooks.slack.com/services/T000/B000/XXXX'},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data['success'])
        self.assertEqual(post.call_args.args[0], 'https://hooks.slack.com/services/T000/B000/XXXX')

    def test_send_slack_rejects_a_url_the_caller_cannot_see(self):
        # A public URL is still refused unless the caller owns a webhook for it,
        # so the endpoint cannot be used to post to arbitrary endpoints.
        with patch('automation.net.requests.Session.post') as post:
            res = self.client.post(
                '/api/automation/webhooks/send-slack/',
                {'message': 'Hi', 'webhook_url': 'http://93.184.216.34/hook'},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        post.assert_not_called()

    def test_send_slack_rejects_another_companys_webhook(self):
        self.user.enterprise = Enterprise.objects.create(name='Mine', domain='mine.test')
        self.user.save(update_fields=['enterprise'])
        outsider = User.objects.create_user(
            username='outsider', email='outsider@other.test', password='Password123!', role='ADMIN'
        )
        outsider.enterprise = Enterprise.objects.create(name='Other', domain='other.test')
        outsider.save(update_fields=['enterprise'])
        Webhook.objects.create(
            name='Theirs', url='http://93.184.216.34/hook', event='TASK_CREATED', created_by=outsider
        )
        with patch('automation.net.requests.Session.post') as post:
            res = self.client.post(
                '/api/automation/webhooks/send-slack/',
                {'message': 'Hi', 'webhook_url': 'http://93.184.216.34/hook'},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        post.assert_not_called()

    def test_send_slack_does_not_follow_redirects(self):
        Webhook.objects.create(
            name='Redirecting', url='http://93.184.216.34/hook', event='TASK_CREATED', created_by=self.user
        )
        redirect = Mock(status_code=302, text='')
        with patch('automation.net.requests.Session.post', return_value=redirect) as post:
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


class AutomationObjectScopeTests(APITestCase):
    """Jobs and shared templates are not writable across company boundaries."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Company A', domain='auto-a.test')
        self.company_b = Enterprise.objects.create(name='Company B', domain='auto-b.test')
        self.admin_a = User.objects.create_user(
            username='auto_admin_a', email='auto_a@a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.admin_b = User.objects.create_user(
            username='auto_admin_b', email='auto_b@b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.member_a = User.objects.create_user(
            username='auto_member_a', email='auto_m@a.test', password='Password123!',
            role='MEMBER', enterprise=self.company_a,
        )
        self.job = BackgroundJob.objects.create(
            job_type='DATA_EXPORT', job_name='Company A export',
            parameters={'project': 'secret'}, created_by=self.admin_a,
        )
        self.system_template = AutomationTemplate.objects.create(
            name='System Template', description='shipped', category='WORKFLOW',
            config_template={'actions': []}, is_system=True,
        )

    def test_admin_cannot_see_another_companys_job(self):
        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(
            self.client.get(f'/api/automation/jobs/{self.job.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.get('/api/automation/jobs/').data, [])
        self.assertEqual(
            self.client.post(f'/api/automation/jobs/{self.job.id}/cancel/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.job.refresh_from_db()
        self.assertNotEqual(self.job.status, 'CANCELLED')

    def test_owning_admin_still_sees_their_job(self):
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(
            self.client.get(f'/api/automation/jobs/{self.job.id}/').status_code,
            status.HTTP_200_OK,
        )

    def test_member_cannot_edit_or_delete_system_templates(self):
        self.client.force_authenticate(user=self.member_a)
        detail = f'/api/automation/templates/{self.system_template.id}/'
        self.assertEqual(
            self.client.patch(detail, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(AutomationTemplate.objects.filter(id=self.system_template.id).exists())

    def test_company_admin_cannot_delete_system_templates(self):
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(
            self.client.delete(f'/api/automation/templates/{self.system_template.id}/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_another_companys_admin_cannot_touch_a_company_template(self):
        template = AutomationTemplate.objects.create(
            name='Company A Template', description='ours', category='WORKFLOW',
            config_template={'actions': []}, created_by=self.admin_a,
            enterprise=self.company_a,
        )
        self.client.force_authenticate(user=self.admin_b)
        detail = f'/api/automation/templates/{template.id}/'
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_404_NOT_FOUND)
        template.refresh_from_db()
        self.assertEqual(template.name, 'Company A Template')

    def test_new_template_is_created_for_the_callers_company(self):
        self.client.force_authenticate(user=self.admin_a)
        res = self.client.post('/api/automation/templates/', {
            'name': 'Company A Rule',
            'description': 'ours',
            'category': 'STATUS',
            'config_template': {'actions': []},
            'enterprise': self.company_b.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            AutomationTemplate.objects.get(id=res.data['id']).enterprise_id,
            self.company_a.id,
        )


class AutomationTriggerTests(APITestCase):
    """The triggers that need a signal or a scan, and the loop guard."""

    def setUp(self):
        self.user = User.objects.create_user(
            username='trigger_user', email='trigger@test.com',
            password='Password123!', role='ADMIN',
        )
        self.client.force_authenticate(user=self.user)
        self.task_ct = ContentType.objects.get_for_model(Task)
        self.project = Project.objects.create(name='Trigger project', created_by=self.user)
        self.task = Task.objects.create(project=self.project, title='Ship the release')

    def _rule(self, trigger_type, actions=None, conditions=None):
        return WorkflowRule.objects.create(
            name=f'{trigger_type} rule',
            target_content_type=self.task_ct,
            trigger_type=trigger_type,
            trigger_conditions=conditions or {},
            actions=actions or [
                {'type': 'send_notification', 'user_ids': [self.user.id], 'message': 'Heads up'},
            ],
            created_by=self.user,
            is_active=True,
        )

    def test_assignment_trigger_fires_when_the_task_gets_an_assignee(self):
        rule = self._rule('ASSIGNMENT')
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)

        self.task.assigned_to = self.user
        self.task.save()
        # The save only queues the event; nothing runs inside the save itself.
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)
        run_automation_jobs()

        self.assertEqual(
            WorkflowExecution.objects.filter(rule=rule, status='SUCCESS').count(), 1,
        )
        self.assertEqual(Notification.objects.filter(user=self.user).count(), 1)

    def test_assignee_list_fires_the_assignment_trigger(self):
        rule = self._rule('ASSIGNMENT')
        self.task.assignees.add(self.user)
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_comment_trigger_fires_for_the_task(self):
        rule = self._rule('COMMENT_ADDED')

        Comment.objects.create(
            user=self.user, text='First look', content_type=self.task_ct,
            object_id=self.task.id,
        )
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

        Comment.objects.create(
            user=self.user, text='Second look', content_type=self.task_ct,
            object_id=self.task.id,
        )
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 2)

    def test_due_date_command_alerts_once_per_day(self):
        rule = self._rule('DUE_DATE_APPROACHING')
        self.task.due_date = timezone.now() + timedelta(hours=6)
        self.task.save()

        call_command('run_due_date_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

        # The timer runs again 15 minutes later: the same task is not alerted twice.
        call_command('run_due_date_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_due_date_rule_honours_its_own_window(self):
        rule = self._rule('DUE_DATE_APPROACHING', conditions={'days_before': 7})
        self.task.due_date = timezone.now() + timedelta(days=5)
        self.task.save()

        call_command('run_due_date_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_due_date_command_skips_finished_work(self):
        rule = self._rule('DUE_DATE_APPROACHING')
        self.task.status = 'DONE'
        self.task.due_date = timezone.now() + timedelta(hours=6)
        self.task.save()

        call_command('run_due_date_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)

    def test_action_does_not_retrigger_its_own_rule(self):
        rule = self._rule(
            'STATUS_CHANGE', actions=[{'type': 'update_status', 'status': 'REVIEW'}],
        )

        self.task.status = 'IN_PROGRESS'
        self.task.save()
        run_automation_jobs()

        # The action changes the status again; that save must not run the rule.
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'REVIEW')


class AutomationRuleCompanyScopeTests(APITestCase):
    """A rule only runs on the data of the company that owns it."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Scope A', domain='scope-a.test')
        self.company_b = Enterprise.objects.create(name='Scope B', domain='scope-b.test')
        self.admin_a = User.objects.create_user(
            username='scope_a', email='a@scope-a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.admin_b = User.objects.create_user(
            username='scope_b', email='b@scope-b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.project_a = Project.objects.create(name='Company A project', created_by=self.admin_a)
        self.project_b = Project.objects.create(name='Company B project', created_by=self.admin_b)
        self.task_ct = ContentType.objects.get_for_model(Task)

    def _rule(self, trigger_type, conditions=None):
        return WorkflowRule.objects.create(
            name=f'Company A {trigger_type} rule',
            target_content_type=self.task_ct,
            trigger_type=trigger_type,
            trigger_conditions=conditions or {},
            actions=[
                {'type': 'send_notification', 'user_ids': [self.admin_a.id], 'message': 'Heads up'},
            ],
            created_by=self.admin_a,
            is_active=True,
        )

    def test_rule_does_not_run_on_another_companys_task(self):
        rule = self._rule('CREATED')

        Task.objects.create(project=self.project_b, title='Other company work')
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)

        Task.objects.create(project=self.project_a, title='Our work')
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_due_date_scan_does_not_alert_another_company(self):
        rule = self._rule('DUE_DATE_APPROACHING')

        Task.objects.create(
            project=self.project_b, title='Other company deadline',
            due_date=timezone.now() + timedelta(hours=6),
        )
        call_command('run_due_date_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)

        Task.objects.create(
            project=self.project_a, title='Our deadline',
            due_date=timezone.now() + timedelta(hours=6),
        )
        call_command('run_due_date_automations', stdout=StringIO())
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)


class AutomationExtensionTests(APITestCase):
    """New trigger types, condition operators and actions stay company-safe."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Ext A', domain='ext-a.test')
        self.company_b = Enterprise.objects.create(name='Ext B', domain='ext-b.test')
        self.admin_a = User.objects.create_user(
            username='ext_admin_a', email='admin@ext-a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.member_a = User.objects.create_user(
            username='ext_member_a', email='member@ext-a.test', password='Password123!',
            role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='ext_outsider_b', email='out@ext-b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.project_a = Project.objects.create(
            name='Ext Board A', key='EXTA', created_by=self.admin_a,
        )
        self.project_a.members.add(self.admin_a, self.member_a)
        self.project_b = Project.objects.create(
            name='Ext Board B', key='EXTB', created_by=self.outsider_b,
        )
        self.project_b.members.add(self.outsider_b)
        self.task = Task.objects.create(
            project=self.project_a, title='Fix login page',
            priority='HIGH', story_points=5, status='TODO',
        )
        self.task_ct = ContentType.objects.get_for_model(Task)
        self.client.force_authenticate(user=self.admin_a)

    def _rule(self, trigger_type='CREATED', actions=None, conditions=None,
              content_type=None, user=None):
        return WorkflowRule.objects.create(
            name=f'{trigger_type} extension rule',
            target_content_type=content_type or self.task_ct,
            trigger_type=trigger_type,
            trigger_conditions=conditions or {},
            actions=actions or [],
            created_by=user or self.admin_a,
            is_active=True,
        )

    def test_condition_operators_and_groups(self):
        self.assertTrue(evaluate_conditions({'priority__in': ['HIGH', 'CRITICAL']}, self.task))
        self.assertFalse(evaluate_conditions({'priority__in': ['LOW']}, self.task))
        self.assertTrue(evaluate_conditions({'priority': {'not_in': ['LOW']}}, self.task))
        self.assertTrue(evaluate_conditions({'title__icontains': 'LOGIN'}, self.task))
        self.assertTrue(evaluate_conditions({'title__startswith': 'Fix'}, self.task))
        self.assertTrue(evaluate_conditions({'story_points__gte': 5}, self.task))
        self.assertFalse(evaluate_conditions({'story_points__gt': 5}, self.task))
        self.assertTrue(evaluate_conditions({'assigned_to__isnull': True}, self.task))
        self.assertFalse(evaluate_conditions({'assigned_to__isnull': False}, self.task))
        self.assertTrue(evaluate_conditions({'priority': 'HIGH'}, self.task))
        self.assertFalse(evaluate_conditions({'priority': 'LOW'}, self.task))
        self.assertTrue(evaluate_conditions({
            'all': [
                {'priority': 'HIGH'},
                {'any': [
                    {'story_points__lt': 1},
                    {'story_points__lte': 5},
                ]},
            ],
        }, self.task))
        self.assertTrue(evaluate_conditions({'not': {'status': 'DONE'}}, self.task))
        self.assertFalse(evaluate_conditions({'not': {'status': 'TODO'}}, self.task))
        # A field that is not on the object is still ignored, as before.
        self.assertTrue(evaluate_conditions({'days_before': 7}, self.task))

    def test_condition_operator_suffix_controls_action_execution(self):
        rule = self._rule(
            trigger_type='UPDATED',
            conditions={'priority__in': ['HIGH', 'CRITICAL']},
            actions=[{'type': 'set_priority', 'priority': 'CRITICAL'}],
        )
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin_a)
        self.assertTrue(execution.actions_executed[0]['result']['success'])
        self.task.refresh_from_db()
        self.assertEqual(self.task.priority, 'CRITICAL')

        low = Task.objects.create(project=self.project_a, title='Low task', priority='LOW')
        second_rule = self._rule(
            trigger_type='UPDATED',
            conditions={'priority__in': ['HIGH']},
            actions=[{'type': 'set_priority', 'priority': 'CRITICAL'}],
            user=self.admin_a,
        )
        skipped = execute_workflow_rule(second_rule, low, triggered_by=self.admin_a)
        self.assertEqual(skipped.status, 'PARTIAL')
        low.refresh_from_db()
        self.assertEqual(low.priority, 'LOW')

    def test_priority_change_trigger_fires_only_when_priority_changes(self):
        rule = self._rule(
            trigger_type='PRIORITY_CHANGE',
            actions=[{
                'type': 'send_notification', 'user_ids': [self.admin_a.id],
                'message': 'Priority changed',
            }],
        )
        self.task.title = 'Rename only'
        self.task.save()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 0)

        self.task.priority = 'CRITICAL'
        self.task.save()
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)
        self.assertEqual(Notification.objects.filter(user=self.admin_a).count(), 1)

    def test_due_date_changed_trigger_fires_when_deadline_changes(self):
        rule = self._rule(
            trigger_type='DUE_DATE_CHANGED',
            actions=[{
                'type': 'send_notification', 'user_ids': [self.admin_a.id],
                'message': 'Deadline changed',
            }],
        )
        deadline = timezone.now() + timedelta(days=2)
        self.task.due_date = deadline
        self.task.save()
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

        self.task.due_date = deadline
        self.task.save()
        run_automation_jobs()
        self.assertEqual(WorkflowExecution.objects.filter(rule=rule).count(), 1)

    def test_actions_set_priority_set_due_date_and_create_task(self):
        rule = self._rule(
            trigger_type='UPDATED',
            actions=[
                {'type': 'set_priority', 'priority': 'HIGH'},
                {'type': 'set_due_date', 'due_in_days': 3},
                {
                    'type': 'create_task',
                    'title': 'Follow up on login',
                    'description': 'Created by automation',
                    'priority': 'HIGH',
                    'assigned_to_id': self.member_a.id,
                    'due_in_days': 1,
                },
            ],
        )
        low_task = Task.objects.create(
            project=self.project_a, title='Source task', priority='LOW',
        )
        before = timezone.now()
        execution = execute_workflow_rule(rule, low_task, triggered_by=self.admin_a)
        results = [item['result'] for item in execution.actions_executed]
        self.assertTrue(all(result['success'] for result in results), results)

        low_task.refresh_from_db()
        self.assertEqual(low_task.priority, 'HIGH')
        self.assertIsNotNone(low_task.due_date)
        self.assertGreater(low_task.due_date, before + timedelta(days=2))

        created = Task.objects.get(project=self.project_a, title='Follow up on login')
        self.assertEqual(created.description, 'Created by automation')
        self.assertEqual(created.priority, 'HIGH')
        self.assertEqual(created.assigned_to, self.member_a)
        self.assertIsNotNone(created.due_date)
        self.assertTrue(created.key.startswith('EXTA-'))

    def test_update_status_action_uses_task_status_rules(self):
        from projects.models import ProjectStatus

        ProjectStatus.objects.create(
            project=self.project_a, name='QA Review', category='REVIEW', order=1,
        )
        rule = self._rule(
            trigger_type='UPDATED',
            actions=[{'type': 'update_status', 'status': 'QA Review'}],
        )
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin_a)
        self.assertTrue(execution.actions_executed[0]['result']['success'])
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'QA Review')

        bad_rule = self._rule(
            trigger_type='UPDATED',
            actions=[{'type': 'update_status', 'status': 'NOT_A_STATUS'}],
        )
        result = execute_workflow_rule(bad_rule, self.task, triggered_by=self.admin_a)
        self.assertFalse(result.actions_executed[0]['result']['success'])
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'QA Review')

    def test_actions_cannot_target_people_projects_or_webhooks_in_another_company(self):
        from .models import Webhook

        foreign_webhook = Webhook.objects.create(
            name='Foreign hook', url='http://93.184.216.34/hook',
            event='TASK_CREATED', created_by=self.outsider_b,
        )
        rule = self._rule(
            trigger_type='UPDATED',
            actions=[
                {
                    'type': 'notify', 'user_ids': [self.outsider_b.id, self.member_a.id],
                    'message': 'Heads up',
                },
                {'type': 'assign', 'user_id': self.outsider_b.id},
                {'type': 'create_task', 'title': 'Foreign task', 'project_id': self.project_b.id},
                {'type': 'trigger_webhook', 'webhook_id': foreign_webhook.id},
            ],
        )
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin_a)
        results = [item['result'] for item in execution.actions_executed]
        self.assertEqual(results[0]['notifications_sent'], 1)
        self.assertFalse(Notification.objects.filter(user=self.outsider_b).exists())
        self.assertTrue(Notification.objects.filter(user=self.member_a).exists())
        self.assertFalse(results[1]['success'])
        self.task.refresh_from_db()
        self.assertIsNone(self.task.assigned_to)
        self.assertFalse(results[2]['success'])
        self.assertFalse(Task.objects.filter(title='Foreign task').exists())
        self.assertFalse(results[3]['success'])

        # Assigning a colleague inside the company still works through the alias.
        allowed_rule = self._rule(
            trigger_type='UPDATED',
            actions=[{'type': 'assign', 'user_id': self.member_a.id}],
        )
        allowed = execute_workflow_rule(
            allowed_rule, self.task, triggered_by=self.admin_a,
        )
        self.assertTrue(allowed.actions_executed[0]['result']['success'])
        self.task.refresh_from_db()
        self.assertEqual(self.task.assigned_to, self.member_a)

    def test_rule_api_accepts_new_trigger_and_company_isolation(self):
        res = self.client.post('/api/automation/rules/', {
            'name': 'Priority watch',
            'target_model': 'task',
            'trigger_type': 'PRIORITY_CHANGE',
            'trigger_conditions': {'priority__in': ['HIGH', 'CRITICAL']},
            'actions': [{'type': 'set_priority', 'priority': 'CRITICAL'}],
            'is_active': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        rule_id = res.data['id']

        self.client.force_authenticate(user=self.outsider_b)
        self.assertEqual(self.client.get('/api/automation/rules/').data, [])
        self.assertEqual(
            self.client.get(f'/api/automation/rules/{rule_id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(f'/api/automation/rules/{rule_id}/toggle_active/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
