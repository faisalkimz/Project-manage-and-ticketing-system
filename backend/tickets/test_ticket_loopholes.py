"""Regression tests for ticket category and guest write loopholes."""
from rest_framework import status
from rest_framework.test import APITestCase

from tickets.models import Ticket, TicketCategory
from users.models import Enterprise, User


class TicketLoopholeTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Ticket Loop', domain='tloop.test')
        self.admin = User.objects.create_user(
            username='tloop_admin', email='admin@tloop.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.member = User.objects.create_user(
            username='tloop_member', email='member@tloop.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.guest = User.objects.create_user(
            username='tloop_guest', email='guest@tloop.test',
            password='Password123!', role='GUEST', enterprise=self.company,
        )

    def test_member_cannot_create_change_or_delete_ticket_categories(self):
        category = TicketCategory.objects.create(name='Support', enterprise=self.company)
        self.client.force_authenticate(user=self.member)

        create = self.client.post('/api/tickets/categories/', {'name': 'Mine'}, format='json')
        self.assertEqual(create.status_code, status.HTTP_403_FORBIDDEN)
        patch = self.client.patch(
            f'/api/tickets/categories/{category.id}/', {'name': 'Hijacked'}, format='json',
        )
        self.assertEqual(patch.status_code, status.HTTP_403_FORBIDDEN)
        delete = self.client.delete(f'/api/tickets/categories/{category.id}/')
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        category.refresh_from_db()
        self.assertEqual(category.name, 'Support')

        self.client.force_authenticate(user=self.admin)
        ok = self.client.post('/api/tickets/categories/', {'name': 'Billing'}, format='json')
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED, ok.data)

    def test_guest_cannot_create_edit_or_delete_a_ticket(self):
        ticket = Ticket.objects.create(
            title='Guest request', description='Mine', submitted_by=self.guest,
        )
        self.client.force_authenticate(user=self.guest)

        create = self.client.post('/api/tickets/tickets/', {
            'title': 'Guest ticket', 'description': 'Should fail',
        }, format='json')
        self.assertEqual(create.status_code, status.HTTP_403_FORBIDDEN)

        patch = self.client.patch(
            f'/api/tickets/tickets/{ticket.id}/', {'title': 'Changed'}, format='json',
        )
        self.assertEqual(patch.status_code, status.HTTP_403_FORBIDDEN)

        note = self.client.post(
            f'/api/tickets/tickets/{ticket.id}/add-note/', {'note': 'hello'}, format='json',
        )
        self.assertEqual(note.status_code, status.HTTP_403_FORBIDDEN)

        delete = self.client.delete(f'/api/tickets/tickets/{ticket.id}/')
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        ticket.refresh_from_db()
        self.assertEqual(ticket.title, 'Guest request')
        self.assertFalse(Ticket.objects.filter(title='Guest ticket').exists())
