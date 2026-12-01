from rest_framework.test import APITestCase
from rest_framework import status
from django.utils import timezone
from datetime import timedelta
from users.models import User, Enterprise
from projects.models import Project
from .models import Ticket, SLAPolicy


class TicketAndSLATests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='SupportOrg', domain='support.com')
        self.user = User.objects.create_user(
            username='agent', email='agent@support.com', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.client.force_authenticate(user=self.user)
        SLAPolicy.objects.create(priority='HIGH', response_time_hours=2, resolution_time_hours=8)
        Project.objects.create(name='Escalation Board', key='ESC', created_by=self.user)

    def test_ticket_creation_calculates_sla_and_escalates(self):
        res = self.client.post('/api/tickets/tickets/', {
            'title': 'Checkout timeout error',
            'description': 'Payment API throws 504 intermittently',
            'priority': 'HIGH',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        ticket = Ticket.objects.get(id=res.data['id'])
        self.assertIsNotNone(ticket.sla_due_date)

        # Force breach in past and trigger auto-escalate
        ticket.sla_due_date = timezone.now() - timedelta(hours=3)
        ticket.save()

        esc_res = self.client.post('/api/tickets/tickets/auto-escalate/', {}, format='json')
        self.assertEqual(esc_res.status_code, status.HTTP_200_OK)
        self.assertEqual(esc_res.data['escalated_count'], 1)
        ticket.refresh_from_db()
        self.assertTrue(ticket.sla_breached)
        self.assertTrue(ticket.escalated)
        self.assertEqual(ticket.priority, 'CRITICAL')
