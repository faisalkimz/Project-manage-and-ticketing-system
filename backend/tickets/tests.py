from rest_framework.test import APITestCase
from rest_framework import status
from django.utils import timezone
from datetime import timedelta
from users.models import User, Enterprise
from projects.models import Project, Task
from .models import Ticket, TicketQueue, SLAPolicy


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


class TicketObjectAuthorizationTests(APITestCase):
    """Tickets, their linked tasks and queue config stay inside a company."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Org A', domain='org-a.com')
        self.org_b = Enterprise.objects.create(name='Org B', domain='org-b.com')
        self.owner = User.objects.create_user(
            username='agent_a', email='agent@org-a.com', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='agent_b', email='agent@org-b.com', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.member = User.objects.create_user(
            username='member_a', email='member@org-a.com', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.project = Project.objects.create(
            name='Org A Support', key='SUP', created_by=self.owner,
        )
        self.task = Task.objects.create(project=self.project, title='Org A task')
        self.ticket = Ticket.objects.create(
            title='Org A ticket', description='private', submitted_by=self.owner,
        )
        self.queue = TicketQueue.objects.create(name='Org A Queue', enterprise=self.org_a)
        self.client.force_authenticate(user=self.outsider)

    def test_other_company_ticket_is_invisible_and_immutable(self):
        self.assertEqual(
            self.client.get(f'/api/tickets/tickets/{self.ticket.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/tickets/tickets/{self.ticket.id}/',
                {'title': 'Hijacked'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/tickets/tickets/{self.ticket.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.ticket.refresh_from_db()
        self.assertEqual(self.ticket.title, 'Org A ticket')

    def test_ticket_cannot_link_another_companys_task(self):
        res = self.client.post('/api/tickets/tickets/', {
            'title': 'Linked to foreign task',
            'description': 'attempt',
            'project_task': self.task.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Ticket.objects.filter(title='Linked to foreign task').exists())

        own_ticket = Ticket.objects.create(
            title='Org B ticket', description='mine', submitted_by=self.outsider,
        )
        patch_res = self.client.patch(
            f'/api/tickets/tickets/{own_ticket.id}/',
            {'project_task': self.task.id}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)
        own_ticket.refresh_from_db()
        self.assertIsNone(own_ticket.project_task)

    def test_ticket_cannot_be_handed_to_another_companys_user(self):
        # Creating with a foreign assignee is refused outright.
        res = self.client.post('/api/tickets/tickets/', {
            'title': 'Cross-company assignee',
            'description': 'attempt',
            'assigned_to': self.owner.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(
            Ticket.objects.filter(title='Cross-company assignee').exists()
        )

        own_ticket = Ticket.objects.create(
            title='Org B ticket', description='mine', submitted_by=self.outsider,
        )
        patch_res = self.client.patch(
            f'/api/tickets/tickets/{own_ticket.id}/',
            {'assigned_to': self.owner.id}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)
        own_ticket.refresh_from_db()
        self.assertIsNone(own_ticket.assigned_to)

        escalate_res = self.client.patch(
            f'/api/tickets/tickets/{own_ticket.id}/',
            {'escalated_to': self.owner.id}, format='json',
        )
        self.assertEqual(escalate_res.status_code, status.HTTP_403_FORBIDDEN)
        own_ticket.refresh_from_db()
        self.assertIsNone(own_ticket.escalated_to)

        # A colleague from the same company is still allowed.
        colleague = User.objects.create_user(
            username='member_b', email='member@org-b.com', password='Password123!',
            role='MEMBER', enterprise=self.org_b,
        )
        ok = self.client.patch(
            f'/api/tickets/tickets/{own_ticket.id}/',
            {'assigned_to': colleague.id}, format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        own_ticket.refresh_from_db()
        self.assertEqual(own_ticket.assigned_to_id, colleague.id)

    def test_only_managers_can_change_shared_queues(self):
        self.client.force_authenticate(user=self.member)
        self.assertEqual(
            self.client.patch(
                f'/api/tickets/queues/{self.queue.id}/',
                {'name': 'Renamed by member'}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(f'/api/tickets/queues/{self.queue.id}/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertTrue(TicketQueue.objects.filter(id=self.queue.id).exists())

        self.client.force_authenticate(user=self.owner)
        self.assertEqual(
            self.client.patch(
                f'/api/tickets/queues/{self.queue.id}/',
                {'name': 'Renamed by admin'}, format='json',
            ).status_code,
            status.HTTP_200_OK,
        )

    def test_another_companys_admin_cannot_touch_the_queue(self):
        self.client.force_authenticate(user=self.outsider)
        detail = f'/api/tickets/queues/{self.queue.id}/'
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.queue.refresh_from_db()
        self.assertEqual(self.queue.name, 'Org A Queue')

    def test_created_queue_belongs_to_the_creators_company(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.post('/api/tickets/queues/', {
            'name': 'Org A Support',
            # The client cannot pick a company for the queue.
            'enterprise': self.org_b.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(TicketQueue.objects.get(id=res.data['id']).enterprise_id, self.org_a.id)

    def test_ticket_cannot_be_routed_into_another_companys_queue(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.post('/api/tickets/tickets/', {
            'title': 'Misrouted', 'description': 'attempt', 'queue': self.queue.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Ticket.objects.filter(title='Misrouted').exists())

    def test_ticket_update_cannot_reroute_into_another_companys_queue(self):
        self.client.force_authenticate(user=self.outsider)
        own_ticket = Ticket.objects.create(
            title='Org B ticket', description='mine', submitted_by=self.outsider,
        )
        res = self.client.patch(
            f'/api/tickets/tickets/{own_ticket.id}/',
            {'queue': self.queue.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        own_ticket.refresh_from_db()
        self.assertIsNone(own_ticket.queue)

        # Their own company's queue is still allowed.
        own_queue = TicketQueue.objects.create(name='Org B Queue', enterprise=self.org_b)
        ok = self.client.patch(
            f'/api/tickets/tickets/{own_ticket.id}/',
            {'queue': own_queue.id}, format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        own_ticket.refresh_from_db()
        self.assertEqual(own_ticket.queue_id, own_queue.id)

    def test_shared_queues_are_superuser_only(self):
        shared = TicketQueue.objects.create(name='Platform Queue')
        detail = f'/api/tickets/queues/{shared.id}/'

        # A company admin can see it but neither rename nor delete it.
        self.client.force_authenticate(user=self.owner)
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.patch(detail, {'name': 'Taken over'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN)
        shared.refresh_from_db()
        self.assertEqual(shared.name, 'Platform Queue')

        # An unaffiliated manager is no exception.
        unaffiliated = User.objects.create_user(
            username='freelancer', email='free@example.com', password='Password123!',
            role='MANAGER',
        )
        self.client.force_authenticate(user=unaffiliated)
        self.assertEqual(
            self.client.patch(detail, {'name': 'Taken over'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # The platform itself can.
        root = User.objects.create_superuser(
            username='root', email='root@example.com', password='Password123!',
        )
        self.client.force_authenticate(user=root)
        self.assertEqual(
            self.client.patch(detail, {'name': 'Platform Queue'}, format='json').status_code,
            status.HTTP_200_OK,
        )

    def test_shared_queue_ticket_count_is_company_scoped(self):
        from .models import Ticket as TicketModel

        shared = TicketQueue.objects.create(name='Platform Queue')
        TicketModel.objects.create(
            title='Org A ticket', description='a', submitted_by=self.owner, queue=shared,
        )
        TicketModel.objects.create(
            title='Org B ticket', description='b', submitted_by=self.outsider, queue=shared,
        )
        detail = f'/api/tickets/queues/{shared.id}/'

        self.client.force_authenticate(user=self.owner)
        self.assertEqual(self.client.get(detail).data['ticket_count'], 1)

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(detail).data['ticket_count'], 1)

        root = User.objects.create_superuser(
            username='root', email='root@example.com', password='Password123!',
        )
        self.client.force_authenticate(user=root)
        self.assertEqual(self.client.get(detail).data['ticket_count'], 2)

        # A company-owned queue is not affected.
        self.client.force_authenticate(user=self.owner)
        TicketModel.objects.create(
            title='Org A queued', description='c', submitted_by=self.owner, queue=self.queue,
        )
        self.assertEqual(
            self.client.get(f'/api/tickets/queues/{self.queue.id}/').data['ticket_count'], 1,
        )
