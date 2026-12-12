from unittest import mock

from django.contrib.contenttypes.models import ContentType
from django.core import mail
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from activity.models import Comment
from notifications.mail_queue import MAX_ATTEMPTS, enqueue
from notifications.models import EmailAlert, OutboundEmail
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
