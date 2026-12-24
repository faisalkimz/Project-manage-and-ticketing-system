import json
from unittest import mock

from django.contrib.contenttypes.models import ContentType
from django.core import mail
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from pywebpush import WebPushException

from activity.models import Comment
from notifications.mail_queue import MAX_ATTEMPTS, enqueue
from notifications.models import (
    EmailAlert, OutboundEmail, PushNotification, UserDeviceToken,
)
from notifications.utils import create_notification
from tickets.email_inbound import add_reply
from tickets.models import Ticket
from users.models import Enterprise, User


class TicketEmailSubjectTests(TestCase):
    """Every outgoing ticket email carries the ticket number for reply matching."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='MailOrg', domain='mail.org')
        self.agent = User.objects.create_user(
            username='mail_agent', email='agent@mail.org', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )

    def test_assignment_email_subject_carries_the_ticket_number(self):
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline',
            assigned_to=self.agent, is_public=True, guest_email='guest@example.com',
        )

        queued = OutboundEmail.objects.get()
        self.assertTrue(
            queued.subject.startswith(f'[{ticket.ticket_number}]'), queued.subject,
        )
        self.assertIn('New Ticket Assigned', queued.subject)
        self.assertEqual(len(mail.outbox), 0)

    def test_email_reply_notifies_the_agent_with_the_tag(self):
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline',
            assigned_to=self.agent, is_public=True, guest_email='guest@example.com',
        )
        mail.outbox.clear()
        OutboundEmail.objects.all().delete()  # drop the assignment mail

        add_reply(ticket, 'guest@example.com', 'It is still offline')

        queued = OutboundEmail.objects.get()
        self.assertTrue(
            queued.subject.startswith(f'[{ticket.ticket_number}]'), queued.subject,
        )
        self.assertIn('guest@example.com', queued.body)

    def test_agent_reply_emails_the_guest_with_the_tag(self):
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline',
            guest_email='guest@example.com', is_public=True,
        )
        mail.outbox.clear()

        with self.captureOnCommitCallbacks(execute=True):
            Comment.objects.create(
                user=self.agent,
                text='We are sending a technician.',
                content_type=ContentType.objects.get_for_model(Ticket),
                object_id=ticket.id,
            )

        self.assertEqual(OutboundEmail.objects.count(), 1)
        message = OutboundEmail.objects.get()
        self.assertEqual(message.recipient, 'guest@example.com')
        self.assertTrue(
            message.subject.startswith(f'[{ticket.ticket_number}]'), message.subject,
        )
        self.assertIn('mail_agent', message.body)
        self.assertIn('We are sending a technician.', message.body)
        self.assertEqual(len(mail.outbox), 0)

    def test_agent_reply_reaches_an_owner_who_is_not_the_notified_recipient(self):
        owner = User.objects.create_user(
            username='ticket_owner', email='owner@mail.org', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline',
            submitted_by=owner, assigned_to=self.agent, is_public=True,
        )
        author = User.objects.create_user(
            username='second_agent', email='second@mail.org', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        mail.outbox.clear()

        with self.captureOnCommitCallbacks(execute=True):
            Comment.objects.create(
                user=author,
                text='A part is on order.',
                content_type=ContentType.objects.get_for_model(Ticket),
                object_id=ticket.id,
            )

        # The assignee gets the normal comment notification; the owner must
        # get exactly one message from the direct send.
        owner_messages = OutboundEmail.objects.filter(recipient='owner@mail.org')
        self.assertEqual(owner_messages.count(), 1)
        message = owner_messages.get()
        self.assertTrue(message.subject.startswith('[TKT-'))
        self.assertIn('A part is on order.', message.body)

    def test_agent_reply_does_not_double_email_the_owner(self):
        owner = User.objects.create_user(
            username='only_owner', email='only@mail.org', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        ticket = Ticket.objects.create(
            title='Laptop is slow', description='Since Monday',
            submitted_by=owner, is_public=True,
        )
        mail.outbox.clear()

        with self.captureOnCommitCallbacks(execute=True):
            Comment.objects.create(
                user=self.agent,
                text='We are looking into it.',
                content_type=ContentType.objects.get_for_model(Ticket),
                object_id=ticket.id,
            )

        # One queued row only: the normal notification already covers the owner.
        self.assertEqual(OutboundEmail.objects.count(), 1)
        message = OutboundEmail.objects.get()
        self.assertEqual(message.recipient, 'only@mail.org')
        self.assertTrue(message.subject.startswith('[TKT-'))
        self.assertEqual(len(mail.outbox), 0)

    def test_a_guest_comment_is_not_mailed_back(self):
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline',
            guest_email='guest@example.com', is_public=True,
        )
        mail.outbox.clear()

        with self.captureOnCommitCallbacks(execute=True):
            Comment.objects.create(
                user=None,
                author_email='guest@example.com',
                text='Any update?',
                content_type=ContentType.objects.get_for_model(Ticket),
                object_id=ticket.id,
            )

        self.assertEqual(OutboundEmail.objects.count(), 0)
        self.assertEqual(len(mail.outbox), 0)


class MailQueueTests(TestCase):
    """A request queues the mail; the worker sends it and retries a failure."""

    def test_enqueue_does_not_send(self):
        enqueue('guest@example.com', '[TKT-1] Hello', 'Body')

        self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(OutboundEmail.objects.get().status, OutboundEmail.Status.PENDING)

    def test_an_alert_is_queued_and_marked_sent_by_the_worker(self):
        user = User.objects.create_user(
            username='alert_user', email='alert@mail.org', password='Password123!',
            role='MEMBER',
        )

        create_notification(
            recipient=user, event='COMMENT_ADDED', title='New Comment', body='Hi',
        )

        # create_notification runs in the request and must not touch SMTP.
        self.assertEqual(len(mail.outbox), 0)
        row = OutboundEmail.objects.get()
        self.assertEqual(row.recipient, 'alert@mail.org')

        call_command('send_queued_mail')

        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(EmailAlert.objects.get().status, EmailAlert.Status.SENT)

    def test_a_failed_alert_is_marked_failed_at_the_last_attempt(self):
        user = User.objects.create_user(
            username='fail_alert', email='fail_alert@mail.org', password='Password123!',
            role='MEMBER',
        )
        create_notification(
            recipient=user, event='COMMENT_ADDED', title='New Comment', body='Hi',
        )
        OutboundEmail.objects.update(attempts=MAX_ATTEMPTS - 1)

        with mock.patch(
            'notifications.mail_queue.send_mail', side_effect=OSError('smtp is down'),
        ):
            call_command('send_queued_mail')

        self.assertEqual(EmailAlert.objects.get().status, EmailAlert.Status.FAILED)

    def test_the_worker_sends_and_marks_the_row(self):
        enqueue('guest@example.com', '[TKT-1] Hello', 'Body')

        call_command('send_queued_mail')

        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.to, ['guest@example.com'])
        self.assertEqual(message.subject, '[TKT-1] Hello')
        row = OutboundEmail.objects.get()
        self.assertEqual(row.status, OutboundEmail.Status.SENT)
        self.assertIsNotNone(row.sent_at)

    def test_a_failed_send_waits_before_the_retry(self):
        enqueue('guest@example.com', '[TKT-1] Hello', 'Body')

        with mock.patch(
            'notifications.mail_queue.send_mail', side_effect=OSError('smtp is down'),
        ):
            call_command('send_queued_mail')
            row = OutboundEmail.objects.get()
            self.assertEqual(row.status, OutboundEmail.Status.PENDING)
            self.assertEqual(row.attempts, 1)
            self.assertIn('smtp is down', row.last_error)
            self.assertGreater(row.next_attempt_at, timezone.now())

            # A run before the wait is over must not try again.
            call_command('send_queued_mail')

        self.assertEqual(OutboundEmail.objects.get().attempts, 1)
        self.assertEqual(len(mail.outbox), 0)

    def test_the_worker_gives_up_after_the_last_attempt(self):
        enqueue('guest@example.com', '[TKT-1] Hello', 'Body')
        OutboundEmail.objects.update(attempts=MAX_ATTEMPTS - 1)

        with mock.patch(
            'notifications.mail_queue.send_mail', side_effect=OSError('smtp is down'),
        ):
            call_command('send_queued_mail')

        row = OutboundEmail.objects.get()
        self.assertEqual(row.status, OutboundEmail.Status.FAILED)
        self.assertEqual(row.attempts, MAX_ATTEMPTS)


VAPID_PUBLIC_KEY = 'test-vapid-public-key'
VAPID_PRIVATE_KEY = 'test-vapid-private-key'
SUB_ENDPOINT = 'https://push.example.test/sub/abc'
SUB_KEYS = {'p256dh': 'p256dh-key', 'auth': 'auth-key'}


@override_settings(
    VAPID_PUBLIC_KEY=VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY=VAPID_PRIVATE_KEY,
    VAPID_SUBJECT='mailto:push@security.test',
)
class WebPushApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='push_user', email='push@security.test',
            password='Password123!', role='MEMBER',
        )
        self.other = User.objects.create_user(
            username='push_other', email='push2@security.test',
            password='Password123!', role='MEMBER',
        )
        self.client.force_authenticate(user=self.user)

    def _subscribe(self, endpoint=SUB_ENDPOINT, keys=SUB_KEYS):
        return self.client.post(
            '/api/notifications/push/subscribe/',
            {'endpoint': endpoint, 'keys': keys},
            format='json',
        )

    def test_config_reports_enabled_key_and_subscribed_state(self):
        res = self.client.get('/api/notifications/push/config/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['enabled'], True)
        self.assertEqual(res.data['public_key'], VAPID_PUBLIC_KEY)
        self.assertEqual(res.data['subscribed'], False)

        self._subscribe()

        res = self.client.get('/api/notifications/push/config/')
        self.assertEqual(res.data['subscribed'], True)

    def test_config_reports_disabled_when_keys_are_missing(self):
        with override_settings(VAPID_PUBLIC_KEY='', VAPID_PRIVATE_KEY=''):
            res = self.client.get('/api/notifications/push/config/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data['enabled'])
        self.assertEqual(res.data['public_key'], '')
        self.assertIn('VAPID', res.data['message'])

    def test_subscribe_rejects_bad_payloads(self):
        bad_payloads = [
            {},
            {'endpoint': SUB_ENDPOINT, 'keys': {}},
            {'endpoint': 'http://push.example.test/sub', 'keys': SUB_KEYS},
            {'endpoint': SUB_ENDPOINT + 'x' * 2000, 'keys': SUB_KEYS},
        ]
        for payload in bad_payloads:
            res = self.client.post(
                '/api/notifications/push/subscribe/', payload, format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, payload)
        self.assertFalse(UserDeviceToken.objects.exists())

    def test_subscribe_reassigns_an_endpoint_to_the_current_user(self):
        self.assertEqual(self._subscribe().status_code, status.HTTP_201_CREATED)
        self.client.force_authenticate(user=self.other)
        self.assertEqual(self._subscribe().status_code, status.HTTP_201_CREATED)

        row = UserDeviceToken.objects.get(token=SUB_ENDPOINT)
        self.assertEqual(row.user_id, self.other.id)
        self.assertEqual(UserDeviceToken.objects.count(), 1)

    def test_unsubscribe_only_removes_the_callers_subscription(self):
        self._subscribe()
        self.client.force_authenticate(user=self.other)

        res = self.client.post(
            '/api/notifications/push/unsubscribe/',
            {'endpoint': SUB_ENDPOINT}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['removed'], 0)
        self.assertTrue(UserDeviceToken.objects.filter(token=SUB_ENDPOINT).exists())

        self.client.force_authenticate(user=self.user)
        res = self.client.post(
            '/api/notifications/push/unsubscribe/',
            {'endpoint': SUB_ENDPOINT}, format='json',
        )
        self.assertEqual(res.data['removed'], 1)
        self.assertFalse(UserDeviceToken.objects.exists())

    @mock.patch('notifications.web_push.webpush')
    def test_test_endpoint_sends_to_the_callers_subscription(self, fake_webpush):
        self._subscribe()
        res = self.client.post('/api/notifications/push/test/')

        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['sent'], 1)
        fake_webpush.assert_called_once()
        kwargs = fake_webpush.call_args.kwargs
        self.assertEqual(
            kwargs['subscription_info'],
            {'endpoint': SUB_ENDPOINT, 'keys': SUB_KEYS},
        )
        self.assertEqual(kwargs['vapid_private_key'], VAPID_PRIVATE_KEY)
        payload = json.loads(kwargs['data'])
        self.assertIn('title', payload)
        self.assertTrue(payload['url'].endswith('/notifications'))
        notification = PushNotification.objects.get()
        self.assertEqual(notification.status, PushNotification.Status.SENT)
        self.assertIsNotNone(notification.sent_at)

    def test_test_endpoint_needs_configuration_and_subscription(self):
        with override_settings(VAPID_PUBLIC_KEY='', VAPID_PRIVATE_KEY=''):
            res = self.client.post('/api/notifications/push/test/')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        res = self.client.post('/api/notifications/push/test/')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('No active browser subscription', res.data['detail'])

    def test_push_endpoints_require_authentication(self):
        self.client.force_authenticate(user=None)
        res = self.client.get('/api/notifications/push/config/')
        self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))
        for url in [
            '/api/notifications/push/subscribe/',
            '/api/notifications/push/unsubscribe/',
            '/api/notifications/push/test/',
        ]:
            res = self.client.post(url, {}, format='json')
            self.assertIn(
                res.status_code,
                (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
                url,
            )


@override_settings(
    VAPID_PUBLIC_KEY=VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY=VAPID_PRIVATE_KEY,
    VAPID_SUBJECT='mailto:push@security.test',
)
class WebPushDeliveryTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='push_worker', email='worker@security.test',
            password='Password123!', role='MEMBER',
        )
        self.subscription = UserDeviceToken.objects.create(
            user=self.user,
            token=SUB_ENDPOINT,
            platform=UserDeviceToken.Platform.WEB,
            p256dh=SUB_KEYS['p256dh'],
            auth=SUB_KEYS['auth'],
        )

    @mock.patch('notifications.web_push.webpush')
    def test_worker_sends_pending_push_and_marks_it_sent(self, fake_webpush):
        notification = PushNotification.objects.create(
            recipient=self.user, title='Task assigned', body='Please review',
        )

        call_command('send_queued_push')

        notification.refresh_from_db()
        self.assertEqual(notification.status, PushNotification.Status.SENT)
        self.assertIsNotNone(notification.sent_at)
        fake_webpush.assert_called_once()

    @mock.patch('notifications.web_push.webpush')
    def test_push_channel_creates_pending_row_and_worker_delivers(self, fake_webpush):
        create_notification(
            recipient=self.user, event='TASK_ASSIGNED', title='Task',
            body='Body', notify_force=['PUSH'],
        )
        row = PushNotification.objects.get()
        self.assertEqual(row.status, PushNotification.Status.PENDING)

        call_command('send_queued_push')

        row.refresh_from_db()
        self.assertEqual(row.status, PushNotification.Status.SENT)
        fake_webpush.assert_called_once()

    def test_default_notification_queues_push_for_subscribed_user(self):
        create_notification(
            recipient=self.user, event='TASK_ASSIGNED', title='Task', body='Body',
        )
        self.assertTrue(PushNotification.objects.filter(recipient=self.user).exists())

    def test_default_notification_skips_push_without_subscription(self):
        self.subscription.delete()
        create_notification(
            recipient=self.user, event='TASK_ASSIGNED', title='Task', body='Body',
        )
        self.assertFalse(PushNotification.objects.filter(recipient=self.user).exists())

    @mock.patch('notifications.web_push.webpush')
    def test_worker_skips_push_when_user_turned_preference_off(self, fake_webpush):
        self.user.push_notifications = False
        self.user.save(update_fields=['push_notifications'])
        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )

        call_command('send_queued_push')

        notification.refresh_from_db()
        self.assertEqual(notification.status, PushNotification.Status.FAILED)
        fake_webpush.assert_not_called()

    @mock.patch('notifications.web_push.webpush')
    def test_push_without_subscription_is_marked_failed(self, fake_webpush):
        self.subscription.delete()
        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )

        call_command('send_queued_push')

        notification.refresh_from_db()
        self.assertEqual(notification.status, PushNotification.Status.FAILED)
        fake_webpush.assert_not_called()

    @mock.patch('notifications.web_push.webpush')
    def test_expired_subscription_is_deactivated(self, fake_webpush):
        response = mock.Mock(status_code=410)
        fake_webpush.side_effect = WebPushException('gone', response=response)
        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )

        call_command('send_queued_push')

        notification.refresh_from_db()
        self.subscription.refresh_from_db()
        self.assertEqual(notification.status, PushNotification.Status.FAILED)
        self.assertFalse(self.subscription.is_active)
