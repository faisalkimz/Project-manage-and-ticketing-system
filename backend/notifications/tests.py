from django.contrib.contenttypes.models import ContentType
from django.core import mail
from django.test import TestCase

from activity.models import Comment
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

        self.assertTrue(mail.outbox)
        subject = mail.outbox[0].subject
        self.assertTrue(subject.startswith(f'[{ticket.ticket_number}]'), subject)
        self.assertIn('New Ticket Assigned', subject)

    def test_email_reply_notifies_the_agent_with_the_tag(self):
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline',
            assigned_to=self.agent, is_public=True, guest_email='guest@example.com',
        )
        mail.outbox.clear()

        add_reply(ticket, 'guest@example.com', 'It is still offline')

        self.assertTrue(mail.outbox)
        subject = mail.outbox[0].subject
        self.assertTrue(subject.startswith(f'[{ticket.ticket_number}]'), subject)
        self.assertIn('guest@example.com', mail.outbox[0].body)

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

        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.to, ['guest@example.com'])
        self.assertTrue(
            message.subject.startswith(f'[{ticket.ticket_number}]'), message.subject,
        )
        self.assertIn('mail_agent', message.body)
        self.assertIn('We are sending a technician.', message.body)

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
        # get exactly one message from the new direct send.
        owner_messages = [m for m in mail.outbox if m.to == ['owner@mail.org']]
        self.assertEqual(len(owner_messages), 1)
        self.assertTrue(owner_messages[0].subject.startswith('[TKT-'))
        self.assertIn('A part is on order.', owner_messages[0].body)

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

        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['only@mail.org'])
        self.assertTrue(mail.outbox[0].subject.startswith('[TKT-'))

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

        self.assertEqual(len(mail.outbox), 0)
