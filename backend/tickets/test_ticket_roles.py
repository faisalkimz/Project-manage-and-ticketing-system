"""Ticket actions respect project roles and company boundaries."""
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task
from tickets.models import Ticket
from users.models import Enterprise, User


class TicketRoleTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='TicketRole A', domain='trole-a.test')
        self.company_b = Enterprise.objects.create(name='TicketRole B', domain='trole-b.test')
        self.admin = User.objects.create_user(
            username='tr_admin', email='admin@trole-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.writer = User.objects.create_user(
            username='tr_writer', email='writer@trole-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.viewer = User.objects.create_user(
            username='tr_viewer', email='viewer@trole-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.other_member = User.objects.create_user(
            username='tr_other', email='other@trole-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='tr_outsider', email='admin@trole-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Support Board', key='TRB', created_by=self.admin,
        )
        self.project.members.add(self.admin, self.writer, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer,
            role=ProjectMember.Role.VIEWER,
        )
        self.ticket = Ticket.objects.create(
            title='Login fails', description='Users cannot sign in',
            submitted_by=self.admin, priority='HIGH',
        )
        self.client.force_authenticate(user=self.viewer)

    def _breach(self, ticket):
        ticket.sla_due_date = timezone.now() - timedelta(hours=2)
        ticket.save(update_fields=['sla_due_date'])

    # --- convert to task -------------------------------------------------

    def test_viewer_cannot_convert_a_ticket_to_a_task(self):
        res = self.client.post(
            f'/api/tickets/tickets/{self.ticket.id}/convert-to-task/',
            {'project_id': self.project.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Task.objects.filter(title='Login fails').exists())

    def test_writer_can_convert_a_ticket_to_a_task(self):
        self.client.force_authenticate(user=self.writer)
        res = self.client.post(
            f'/api/tickets/tickets/{self.ticket.id}/convert-to-task/',
            {'project_id': self.project.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(Task.objects.filter(project=self.project, title='Login fails').exists())

    def test_other_company_cannot_convert_a_ticket(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.post(
            f'/api/tickets/tickets/{self.ticket.id}/convert-to-task/',
            {'project_id': self.project.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(Task.objects.filter(title='Login fails').exists())

    # --- auto escalate ---------------------------------------------------

    def test_member_cannot_run_auto_escalate(self):
        self._breach(self.ticket)
        self.client.force_authenticate(user=self.writer)
        res = self.client.post('/api/tickets/tickets/auto-escalate/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.ticket.refresh_from_db()
        self.assertFalse(self.ticket.escalated)
        self.assertEqual(self.ticket.priority, 'HIGH')

    def test_manager_cannot_auto_escalate_into_a_read_only_project(self):
        self._breach(self.ticket)
        self.client.force_authenticate(user=self.admin)
        res = self.client.post(
            '/api/tickets/tickets/auto-escalate/',
            {'project_id': self.project.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['tasks_created_count'], 1)
        self.assertTrue(Task.objects.filter(title__startswith='[SLA ESCALATION]').exists())

        # A manager who is only a viewer on the target project is refused.
        second = Project.objects.create(
            name='Read Only Board', key='ROB', created_by=self.other_member,
        )
        second.members.add(self.admin, self.other_member)
        ProjectMember.objects.create(
            project=second, user=self.admin, role=ProjectMember.Role.VIEWER,
        )
        other_ticket = Ticket.objects.create(
            title='Second breach', description='Still broken',
            submitted_by=self.admin, priority='HIGH',
        )
        self._breach(other_ticket)
        res = self.client.post(
            '/api/tickets/tickets/auto-escalate/',
            {'project_id': second.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        other_ticket.refresh_from_db()
        self.assertFalse(other_ticket.escalated)

    def test_auto_escalate_ignores_other_company_tickets(self):
        foreign = Ticket.objects.create(
            title='Foreign breach', description='Not ours',
            submitted_by=self.outsider, priority='HIGH',
        )
        self._breach(foreign)
        self.client.force_authenticate(user=self.admin)
        res = self.client.post('/api/tickets/tickets/auto-escalate/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        foreign.refresh_from_db()
        self.assertFalse(foreign.escalated)
        self.assertEqual(foreign.priority, 'HIGH')

    # --- delete ----------------------------------------------------------

    def test_unrelated_member_cannot_delete_a_ticket(self):
        self.client.force_authenticate(user=self.other_member)
        res = self.client.delete(f'/api/tickets/tickets/{self.ticket.id}/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Ticket.objects.filter(pk=self.ticket.id).exists())

    def test_requester_assignee_and_manager_can_delete_a_ticket(self):
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(
            self.client.delete(f'/api/tickets/tickets/{self.ticket.id}/').status_code,
            status.HTTP_204_NO_CONTENT,
        )

        requested = Ticket.objects.create(
            title='My request', description='Mine', submitted_by=self.other_member,
        )
        self.client.force_authenticate(user=self.other_member)
        self.assertEqual(
            self.client.delete(f'/api/tickets/tickets/{requested.id}/').status_code,
            status.HTTP_204_NO_CONTENT,
        )

        assigned = Ticket.objects.create(
            title='Assigned work', description='For me',
            submitted_by=self.admin, assigned_to=self.other_member,
        )
        self.client.force_authenticate(user=self.other_member)
        self.assertEqual(
            self.client.delete(f'/api/tickets/tickets/{assigned.id}/').status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_other_company_cannot_delete_a_ticket(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.delete(f'/api/tickets/tickets/{self.ticket.id}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Ticket.objects.filter(pk=self.ticket.id).exists())
