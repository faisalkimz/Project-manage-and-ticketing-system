"""Soft delete and restore for tickets, with company isolation."""
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import AuditLog
from tickets.models import Ticket
from users.models import Enterprise, User


class TicketSoftDeleteTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Ticket Soft A', domain='ticket-soft-a.test')
        self.company_b = Enterprise.objects.create(name='Ticket Soft B', domain='ticket-soft-b.test')
        self.owner_a = User.objects.create_user(
            username='ticket_soft_owner_a', email='owner@ticket-soft-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.member_a = User.objects.create_user(
            username='ticket_soft_member_a', email='member@ticket-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague_a = User.objects.create_user(
            username='ticket_soft_colleague_a', email='colleague@ticket-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='ticket_soft_outsider_b', email='admin@ticket-soft-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.ticket_a = Ticket.objects.create(
            title='Company A ticket', description='Help A',
            submitted_by=self.owner_a, assigned_to=self.member_a,
        )
        self.ticket_b = Ticket.objects.create(
            title='Company B ticket', description='Help B',
            submitted_by=self.outsider_b,
        )
        self.client.force_authenticate(user=self.owner_a)

    def test_ticket_delete_hides_it_and_restore_brings_it_back(self):
        res = self.client.delete(f'/api/tickets/tickets/{self.ticket_a.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        deleted = Ticket.all_objects.get(pk=self.ticket_a.id)
        self.assertIsNotNone(deleted.deleted_at)
        self.assertEqual(deleted.deleted_by, self.owner_a)
        self.assertFalse(Ticket.objects.filter(pk=self.ticket_a.id).exists())

        detail = f'/api/tickets/tickets/{self.ticket_a.id}/'
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        listed = self.client.get('/api/tickets/tickets/')
        self.assertNotIn(self.ticket_a.id, [row['id'] for row in listed.data])

        deleted_list = self.client.get('/api/tickets/tickets/deleted/')
        self.assertEqual(deleted_list.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in deleted_list.data], [self.ticket_a.id])

        restored = self.client.post(f'{detail}restore/')
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        ticket = Ticket.objects.get(pk=self.ticket_a.id)
        self.assertIsNone(ticket.deleted_at)
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_200_OK)
        self.assertTrue(AuditLog.objects.filter(
            action='RESTORE_TICKET', object_id=self.ticket_a.id,
        ).exists())

    def test_assignee_can_restore_but_other_member_cannot(self):
        self.client.delete(f'/api/tickets/tickets/{self.ticket_a.id}/')
        self.client.force_authenticate(user=self.colleague_a)
        listed = self.client.get('/api/tickets/tickets/deleted/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data[0]['deleted_by_name'], self.owner_a.username)
        self.assertFalse(listed.data[0]['can_restore'])
        denied = self.client.post(f'/api/tickets/tickets/{self.ticket_a.id}/restore/')
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Ticket.all_objects.filter(
            pk=self.ticket_a.id, deleted_at__isnull=False,
        ).exists())

        self.client.force_authenticate(user=self.member_a)
        self.assertTrue(
            self.client.get('/api/tickets/tickets/deleted/').data[0]['can_restore']
        )
        allowed = self.client.post(f'/api/tickets/tickets/{self.ticket_a.id}/restore/')
        self.assertEqual(allowed.status_code, status.HTTP_200_OK, allowed.data)
        self.assertTrue(Ticket.objects.filter(pk=self.ticket_a.id).exists())

    def test_company_isolation_for_deleted_tickets_and_restore(self):
        self.client.delete(f'/api/tickets/tickets/{self.ticket_a.id}/')

        self.client.force_authenticate(user=self.outsider_b)
        self.assertEqual(
            self.client.get('/api/tickets/tickets/deleted/').data, [],
        )
        denied = self.client.post(f'/api/tickets/tickets/{self.ticket_a.id}/restore/')
        self.assertEqual(denied.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Ticket.all_objects.filter(
            pk=self.ticket_a.id, deleted_at__isnull=False,
        ).exists())

        # Company A cannot see or restore a deleted ticket from company B.
        self.client.delete(f'/api/tickets/tickets/{self.ticket_b.id}/')
        self.client.force_authenticate(user=self.owner_a)
        listed = self.client.get('/api/tickets/tickets/deleted/')
        self.assertNotIn(self.ticket_b.id, [row['id'] for row in listed.data])
        denied_b = self.client.post(f'/api/tickets/tickets/{self.ticket_b.id}/restore/')
        self.assertEqual(denied_b.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Ticket.all_objects.filter(
            pk=self.ticket_b.id, deleted_at__isnull=False,
        ).exists())

    def test_cannot_restore_an_active_ticket(self):
        res = self.client.post(f'/api/tickets/tickets/{self.ticket_a.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
