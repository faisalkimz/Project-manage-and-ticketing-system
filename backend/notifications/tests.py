from django.core import mail
from django.test import TestCase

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
