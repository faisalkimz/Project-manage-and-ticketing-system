import base64
import json
from unittest import mock

from django.contrib.contenttypes.models import ContentType
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from django.core import mail
from django.core.cache import cache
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


FCM_TEST_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
FCM_ACCOUNT_JSON = json.dumps({
    'type': 'service_account',
    'project_id': 'mbabali-test',
    'client_email': 'fcm@mbabali-test.iam.gserviceaccount.com',
    'private_key': FCM_TEST_KEY.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode('utf-8'),
})
DEVICE_TOKEN = 'fcm-device-token-abc123'
APNS_TEST_KEY = ec.generate_private_key(ec.SECP256R1())
APNS_AUTH_KEY = APNS_TEST_KEY.private_bytes(
    serialization.Encoding.PEM,
    serialization.PrivateFormat.PKCS8,
    serialization.NoEncryption(),
).decode('utf-8')
APNS_SETTINGS = {
    'APNS_AUTH_KEY': APNS_AUTH_KEY,
    'APNS_KEY_ID': 'ABC123DEFG',
    'APNS_TEAM_ID': 'TEAM123456',
    'APNS_TOPIC': 'com.mbabali.app',
    'APNS_USE_SANDBOX': True,
}
IOS_DEVICE_TOKEN = 'a1b2c3d4' * 8


class FakeFcmResponse:
    def __init__(self, data, status_code=200):
        self._data = data
        self.status_code = status_code
        self.ok = status_code < 400
        self.text = json.dumps(data)

    def json(self):
        return self._data


@override_settings(
    FCM_SERVICE_ACCOUNT_JSON=FCM_ACCOUNT_JSON,
    FRONTEND_URL='https://app.mbabali.test',
    **APNS_SETTINGS,
)
class NativePushApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username='native_user', email='native@security.test',
            password='Password123!', role='MEMBER',
        )
        self.other = User.objects.create_user(
            username='native_other', email='native2@security.test',
            password='Password123!', role='MEMBER',
        )
        self.client.force_authenticate(user=self.user)

    def _register(self, token=DEVICE_TOKEN, platform='ANDROID'):
        return self.client.post(
            '/api/notifications/push/device/',
            {'token': token, 'platform': platform}, format='json',
        )

    def test_config_reports_native_push_state(self):
        res = self.client.get('/api/notifications/push/config/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data['native']['enabled'])
        self.assertTrue(res.data['native']['android']['enabled'])
        self.assertTrue(res.data['native']['ios']['enabled'])
        self.assertFalse(res.data['native']['subscribed'])

        self.assertEqual(self._register().status_code, status.HTTP_201_CREATED)

        res = self.client.get('/api/notifications/push/config/')
        self.assertTrue(res.data['native']['subscribed'])

    def test_config_reports_native_push_off_without_service_account(self):
        with override_settings(FCM_SERVICE_ACCOUNT_JSON='', APNS_AUTH_KEY=''):
            res = self.client.get('/api/notifications/push/config/')
        self.assertFalse(res.data['native']['enabled'])
        self.assertFalse(res.data['native']['android']['enabled'])
        self.assertFalse(res.data['native']['ios']['enabled'])
        self.assertIn('FCM_SERVICE_ACCOUNT_JSON', res.data['native']['message'])
        self.assertIn('APNS_AUTH_KEY', res.data['native']['message'])

    def test_config_reports_each_platform_state(self):
        with override_settings(APNS_AUTH_KEY=''):
            res = self.client.get('/api/notifications/push/config/')
        self.assertTrue(res.data['native']['android']['enabled'])
        self.assertFalse(res.data['native']['ios']['enabled'])
        self.assertIn('APNS_AUTH_KEY', res.data['native']['ios']['message'])

    def test_register_rejects_bad_payloads(self):
        bad_payloads = [
            {},
            {'token': DEVICE_TOKEN, 'platform': 'WEB'},
            {'token': DEVICE_TOKEN, 'platform': 'WINDOWS'},
            {'token': '', 'platform': 'IOS'},
            {'token': 'not-hex', 'platform': 'IOS'},
            {'token': 'g' * 64, 'platform': 'IOS'},
            {'token': 'x' * 2001, 'platform': 'ANDROID'},
        ]
        for payload in bad_payloads:
            res = self.client.post(
                '/api/notifications/push/device/', payload, format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, payload)
        self.assertFalse(UserDeviceToken.objects.exists())

    def test_register_refused_when_native_push_is_off(self):
        with override_settings(FCM_SERVICE_ACCOUNT_JSON='', APNS_AUTH_KEY=''):
            res = self._register()
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('not configured', res.data['detail'])

    def test_register_android_refused_without_fcm_key(self):
        with override_settings(FCM_SERVICE_ACCOUNT_JSON=''):
            res = self._register()
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('FCM_SERVICE_ACCOUNT_JSON', res.data['detail'])

    def test_register_ios_refused_without_apns_keys(self):
        with override_settings(APNS_AUTH_KEY=''):
            res = self._register(token=IOS_DEVICE_TOKEN, platform='IOS')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('APNS_AUTH_KEY', res.data['detail'])

    def test_register_reassigns_a_device_token_to_the_current_user(self):
        self.assertEqual(
            self._register(token=IOS_DEVICE_TOKEN.upper(), platform='ANDROID').status_code,
            status.HTTP_201_CREATED,
        )
        self.client.force_authenticate(user=self.other)
        self.assertEqual(
            self._register(token=IOS_DEVICE_TOKEN.lower(), platform='IOS').status_code,
            status.HTTP_201_CREATED,
        )
        row = UserDeviceToken.objects.get(token=IOS_DEVICE_TOKEN.upper())
        self.assertEqual(row.user_id, self.other.id)
        self.assertEqual(row.platform, UserDeviceToken.Platform.IOS)
        self.assertEqual(UserDeviceToken.objects.count(), 1)

    def test_unsubscribe_only_removes_the_callers_device(self):
        self._register()
        self.client.force_authenticate(user=self.other)
        res = self.client.post(
            '/api/notifications/push/device/unsubscribe/',
            {'token': DEVICE_TOKEN}, format='json',
        )
        self.assertEqual(res.data['removed'], 0)
        self.assertTrue(UserDeviceToken.objects.filter(token=DEVICE_TOKEN).exists())

        self.client.force_authenticate(user=self.user)
        res = self.client.post(
            '/api/notifications/push/device/unsubscribe/',
            {'token': DEVICE_TOKEN}, format='json',
        )
        self.assertEqual(res.data['removed'], 1)
        self.assertFalse(UserDeviceToken.objects.exists())

    def test_device_endpoints_require_authentication(self):
        self.client.force_authenticate(user=None)
        for url in [
            '/api/notifications/push/device/',
            '/api/notifications/push/device/unsubscribe/',
        ]:
            res = self.client.post(url, {}, format='json')
            self.assertIn(
                res.status_code,
                (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
                url,
            )


@override_settings(
    VAPID_PUBLIC_KEY='',
    VAPID_PRIVATE_KEY='',
    FCM_SERVICE_ACCOUNT_JSON=FCM_ACCOUNT_JSON,
    FRONTEND_URL='https://app.mbabali.test',
)
class NativePushDeliveryTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username='native_worker', email='worker@native.test',
            password='Password123!', role='MEMBER',
        )
        self.device = UserDeviceToken.objects.create(
            user=self.user, token=DEVICE_TOKEN,
            platform=UserDeviceToken.Platform.ANDROID,
        )

    def _fcm_post(self, send_response):
        def fake_post(url, data=None, headers=None, json=None, timeout=None):
            if url.endswith('/token'):
                return FakeFcmResponse({'access_token': 'fcm-access', 'expires_in': 3600})
            self.assertIn('projects/mbabali-test/messages:send', url)
            self.assertEqual(headers['Authorization'], 'Bearer fcm-access')
            self.sent = json
            return send_response
        return fake_post

    def test_worker_sends_pending_push_to_native_device(self):
        notification = PushNotification.objects.create(
            recipient=self.user, title='Task assigned', body='Please review',
            data={'object_id': 7},
        )
        with mock.patch(
            'notifications.native_push.requests.post',
            side_effect=self._fcm_post(FakeFcmResponse({'name': 'messages/1'})),
        ):
            call_command('send_queued_push')
        notification.refresh_from_db()
        self.assertEqual(notification.status, PushNotification.Status.SENT)
        self.assertIsNotNone(notification.sent_at)
        message = self.sent['message']
        self.assertEqual(message['token'], DEVICE_TOKEN)
        self.assertEqual(message['notification']['title'], 'Task assigned')
        self.assertEqual(message['data']['url'], 'https://app.mbabali.test/notifications')
        self.assertEqual(message['data']['object_id'], '7')
        self.assertEqual(message['android']['priority'], 'HIGH')

    def test_unregistered_device_is_deactivated(self):
        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )
        gone = FakeFcmResponse({
            'error': {
                'status': 'NOT_FOUND',
                'details': [{'errorCode': 'UNREGISTERED'}],
            },
        }, status_code=404)
        with mock.patch(
            'notifications.native_push.requests.post',
            side_effect=self._fcm_post(gone),
        ):
            call_command('send_queued_push')
        notification.refresh_from_db()
        self.device.refresh_from_db()
        self.assertEqual(notification.status, PushNotification.Status.FAILED)
        self.assertFalse(self.device.is_active)

    def test_default_notification_queues_push_for_native_device(self):
        create_notification(
            recipient=self.user, event='TASK_ASSIGNED', title='Task', body='Body',
        )
        self.assertTrue(PushNotification.objects.filter(recipient=self.user).exists())

    def test_service_account_token_is_exchanged_and_cached(self):
        from notifications.native_push import _access_token, service_account

        with mock.patch(
            'notifications.native_push.requests.post',
            return_value=FakeFcmResponse({'access_token': 'fcm-access', 'expires_in': 3600}),
        ) as post:
            first = _access_token(service_account())
            second = _access_token(service_account())
        self.assertEqual(first, 'fcm-access')
        self.assertEqual(second, 'fcm-access')
        self.assertEqual(post.call_count, 1)
        body = post.call_args.kwargs['data']
        self.assertEqual(body['grant_type'], 'urn:ietf:params:oauth:grant-type:jwt-bearer')
        self.assertEqual(len(body['assertion'].split('.')), 3)

    def test_send_is_skipped_without_service_account(self):
        from notifications.native_push import send_device_push

        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )
        with override_settings(FCM_SERVICE_ACCOUNT_JSON=''), mock.patch(
            'notifications.native_push.requests.post',
        ) as post:
            self.assertFalse(send_device_push(self.device, notification))
        post.assert_not_called()


class FakeApnsResponse:
    def __init__(self, status_code=200, data=None):
        self.status_code = status_code
        self.is_success = 200 <= status_code < 300
        self._data = data or {}

    def json(self):
        return self._data


@override_settings(
    VAPID_PUBLIC_KEY='',
    VAPID_PRIVATE_KEY='',
    FCM_SERVICE_ACCOUNT_JSON='',
    FRONTEND_URL='https://app.mbabali.test',
    **APNS_SETTINGS,
)
class ApnsPushDeliveryTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username='ios_worker', email='ios@native.test',
            password='Password123!', role='MEMBER',
        )
        self.device = UserDeviceToken.objects.create(
            user=self.user, token=IOS_DEVICE_TOKEN.upper(),
            platform=UserDeviceToken.Platform.IOS,
        )

    def _fake_post(self, response):
        def fake_post(url, headers, payload):
            self.url = url
            self.headers = headers
            self.payload = payload
            return response
        return fake_post

    def test_worker_sends_pending_push_to_ios_device(self):
        notification = PushNotification.objects.create(
            recipient=self.user, title='Task assigned', body='Please review',
            data={'object_id': 7},
        )
        with mock.patch(
            'notifications.apns._post',
            side_effect=self._fake_post(FakeApnsResponse()),
        ):
            call_command('send_queued_push')
        notification.refresh_from_db()
        self.device.refresh_from_db()
        self.assertEqual(notification.status, PushNotification.Status.SENT)
        self.assertEqual(
            self.url,
            f'https://api.sandbox.push.apple.com/3/device/{IOS_DEVICE_TOKEN.upper()}',
        )
        self.assertEqual(self.headers['apns-topic'], 'com.mbabali.app')
        self.assertEqual(self.headers['apns-push-type'], 'alert')
        self.assertEqual(self.headers['apns-priority'], '10')
        provider = self.headers['authorization'].removeprefix('bearer ')
        header = provider.split('.')[0]
        self.assertEqual(
            json.loads(base64.urlsafe_b64decode(header + '==')),
            {'alg': 'ES256', 'kid': 'ABC123DEFG'},
        )
        self.assertEqual(self.payload['url'], 'https://app.mbabali.test/notifications')
        self.assertEqual(self.payload['object_id'], '7')
        self.assertEqual(
            self.payload['aps']['alert'],
            {'title': 'Task assigned', 'body': 'Please review'},
        )
        self.assertTrue(self.device.is_active)

    def test_production_endpoint_when_sandbox_is_off(self):
        from notifications.apns import send_apns_push

        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )
        with override_settings(APNS_USE_SANDBOX=False), mock.patch(
            'notifications.apns._post',
            side_effect=self._fake_post(FakeApnsResponse()),
        ):
            self.assertTrue(send_apns_push(self.device, notification))
        self.assertEqual(
            self.url,
            f'https://api.push.apple.com/3/device/{IOS_DEVICE_TOKEN.upper()}',
        )

    def test_unregistered_ios_device_is_deactivated(self):
        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )
        gone = FakeApnsResponse(410, {'reason': 'Unregistered'})
        with mock.patch(
            'notifications.apns._post',
            side_effect=self._fake_post(gone),
        ):
            call_command('send_queued_push')
        notification.refresh_from_db()
        self.device.refresh_from_db()
        self.assertEqual(notification.status, PushNotification.Status.FAILED)
        self.assertFalse(self.device.is_active)

    def test_bad_ios_token_is_deactivated(self):
        from notifications.apns import send_apns_push

        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )
        bad = FakeApnsResponse(400, {'reason': 'BadDeviceToken'})
        with mock.patch(
            'notifications.apns._post',
            side_effect=self._fake_post(bad),
        ):
            self.assertFalse(send_apns_push(self.device, notification))
        self.device.refresh_from_db()
        self.assertFalse(self.device.is_active)

    def test_provider_token_is_cached(self):
        from notifications.apns import _provider_token, apns_config

        first = _provider_token(apns_config(), 1000)
        second = _provider_token(apns_config(), 2000)
        self.assertEqual(first, second)
        self.assertEqual(len(first.split('.')), 3)

    def test_apns_send_is_skipped_without_keys(self):
        from notifications.apns import send_apns_push

        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )
        with override_settings(APNS_AUTH_KEY=''), mock.patch(
            'notifications.apns._post',
        ) as post:
            self.assertFalse(send_apns_push(self.device, notification))
        post.assert_not_called()

    def test_invalid_apns_key_fails_without_a_request(self):
        from notifications.apns import send_apns_push

        notification = PushNotification.objects.create(
            recipient=self.user, title='Hi', body='Body',
        )
        with override_settings(APNS_AUTH_KEY='not a key'), mock.patch(
            'notifications.apns._post',
        ) as post:
            self.assertFalse(send_apns_push(self.device, notification))
        post.assert_not_called()
