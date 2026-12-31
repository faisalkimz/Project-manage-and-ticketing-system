from unittest import mock

from django.conf import settings
from django.core import mail
from django.db import transaction
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase, override_settings
from rest_framework.test import APITestCase
from rest_framework import status
from django.utils import timezone
from datetime import timedelta
from users.models import User, Enterprise
from django.contrib.contenttypes.models import ContentType
from collaboration.models import Notification
from notifications.models import OutboundEmail
from projects.models import Project, ProjectStatus, Tag, Task
from .models import InboundEmail, Ticket, TicketCategory, TicketQueue, SLAPolicy


class PruneInboundEmailsTests(TestCase):
    def test_deletes_rows_older_than_90_days(self):
        enterprise = Enterprise.objects.create(name='MailOrg', domain='mail.com')
        user = User.objects.create_user(
            username='mail_agent', email='mail@mail.com', password='Password123!',
            role='ADMIN', enterprise=enterprise,
        )
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline', submitted_by=user,
        )
        old = InboundEmail.objects.create(
            message_key='a' * 64, ticket=ticket, action='created',
        )
        fresh = InboundEmail.objects.create(
            message_key='b' * 64, ticket=ticket, action='replied',
        )
        InboundEmail.objects.filter(pk=old.pk).update(
            created_at=timezone.now() - timedelta(days=91),
        )
        InboundEmail.objects.filter(pk=fresh.pk).update(
            created_at=timezone.now() - timedelta(days=89),
        )

        call_command('prune_inbound_emails')

        self.assertEqual(
            list(InboundEmail.objects.values_list('pk', flat=True)), [fresh.pk],
        )
        self.assertTrue(Ticket.objects.filter(pk=ticket.pk).exists())


class SchedulerTests(TestCase):
    def test_one_pass_runs_both_jobs(self):
        enterprise = Enterprise.objects.create(name='TimerOrg', domain='timer.com')
        agent = User.objects.create_user(
            username='timer_agent', email='timer@timer.com', password='Password123!',
            role='ADMIN', enterprise=enterprise,
        )
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline', assigned_to=agent,
        )
        Ticket.objects.filter(pk=ticket.pk).update(
            sla_due_date=timezone.now() - timedelta(hours=1),
        )
        old = InboundEmail.objects.create(
            message_key='c' * 64, ticket=ticket, action='created',
        )
        InboundEmail.objects.filter(pk=old.pk).update(
            created_at=timezone.now() - timedelta(days=91),
        )

        call_command('run_scheduler', '--once')

        ticket.refresh_from_db()
        self.assertTrue(ticket.sla_breached)
        self.assertFalse(InboundEmail.objects.filter(pk=old.pk).exists())

    def test_the_15_minute_and_daily_timers_fire(self):
        start = timezone.now()
        clock = [start]
        calls = []

        def fake_now():
            return clock[0]

        def fake_sleep(seconds):
            clock[0] += timedelta(seconds=seconds)
            if clock[0] - start > timedelta(days=1):
                raise KeyboardInterrupt  # stop the endless loop

        def fake_call(name, *args, **kwargs):
            calls.append((name, clock[0]))

        with mock.patch(
            'tickets.management.commands.run_scheduler.timezone.now',
            side_effect=fake_now,
        ), mock.patch(
            'tickets.management.commands.run_scheduler.call_command',
            side_effect=fake_call,
        ), mock.patch('time.sleep', side_effect=fake_sleep):
            call_command('run_scheduler')

        sla_times = [when for name, when in calls if name == 'check_sla_breaches']
        prune_times = [when for name, when in calls if name == 'prune_inbound_emails']
        digest_times = [when for name, when in calls if name == 'send_digest_emails']

        # 0, 15, 30 ... 1440 minutes: 97 runs in one day.
        self.assertEqual(len(sla_times), 97)
        self.assertEqual(sla_times[1] - sla_times[0], timedelta(minutes=15))
        self.assertEqual(sla_times[-1] - sla_times[0], timedelta(days=1))
        # One run at the start, then one a day later.
        self.assertEqual(len(prune_times), 2)
        self.assertEqual(prune_times[1] - prune_times[0], timedelta(days=1))
        self.assertEqual(len(digest_times), 2)
        self.assertEqual(digest_times[1] - digest_times[0], timedelta(days=1))

    def test_daily_digest_is_queued_for_enabled_users(self):
        enterprise = Enterprise.objects.create(name='DigestOrg', domain='digest.com')
        user = User.objects.create_user(
            username='digest_user', email='digest@digest.com', password='Password123!',
            role='ADMIN', enterprise=enterprise, digest_enabled=True,
        )
        quiet = User.objects.create_user(
            username='no_digest', email='quiet@digest.com', password='Password123!',
            role='ADMIN', enterprise=enterprise, digest_enabled=False,
        )
        for target in (user, quiet):
            Notification.objects.create(
                user=target, verb='commented on',
                content_type=ContentType.objects.get_for_model(Project),
                object_id=1, description='A task changed.',
            )

        call_command('send_digest_emails')

        queued = OutboundEmail.objects.filter(status=OutboundEmail.Status.PENDING)
        self.assertEqual(list(queued.values_list('recipient', flat=True)), [user.email])
        self.assertIn('Daily Digest', queued.first().subject)
        self.assertIn('commented on', queued.first().body)

    def test_daily_digest_skips_read_and_old_notifications(self):
        enterprise = Enterprise.objects.create(name='OldOrg', domain='old.com')
        user = User.objects.create_user(
            username='old_user', email='old@old.com', password='Password123!',
            role='ADMIN', enterprise=enterprise, digest_enabled=True,
        )
        notification = Notification.objects.create(
            user=user, verb='commented on',
            content_type=ContentType.objects.get_for_model(Project),
            object_id=1, description='Old news.',
        )
        Notification.objects.filter(pk=notification.pk).update(
            created_at=timezone.now() - timedelta(days=2),
        )

        call_command('send_digest_emails')

        self.assertFalse(OutboundEmail.objects.exists())

    def test_a_failing_job_is_logged_and_the_next_job_still_runs(self):
        enterprise = Enterprise.objects.create(name='FailOrg', domain='fail.com')
        agent = User.objects.create_user(
            username='fail_agent', email='fail@fail.com', password='Password123!',
            role='ADMIN', enterprise=enterprise,
        )
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline', assigned_to=agent,
        )
        old = InboundEmail.objects.create(
            message_key='d' * 64, ticket=ticket, action='created',
        )
        InboundEmail.objects.filter(pk=old.pk).update(
            created_at=timezone.now() - timedelta(days=91),
        )
        real_call = call_command

        def fake_call(name, *args, **kwargs):
            if name == 'check_sla_breaches':
                raise RuntimeError('smtp is down')
            return real_call(name, *args, **kwargs)

        with mock.patch(
            'tickets.management.commands.run_scheduler.call_command',
            side_effect=fake_call,
        ):
            with self.assertLogs(
                'tickets.management.commands.run_scheduler', level='ERROR',
            ) as logs:
                call_command('run_scheduler', '--once')

        self.assertIn('check_sla_breaches failed', '\n'.join(logs.output))
        self.assertFalse(InboundEmail.objects.filter(pk=old.pk).exists())


class SlaBreachCommandTests(TestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='SlaOrg', domain='sla.com')
        self.agent = User.objects.create_user(
            username='sla_agent', email='sla_agent@sla.com', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.owner = User.objects.create_user(
            username='sla_owner', email='sla_owner@sla.com', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )

    def _overdue_ticket(self):
        ticket = Ticket.objects.create(
            title='Server is down', description='No response since 08:00',
            priority='HIGH', assigned_to=self.agent, submitted_by=self.owner,
        )
        # Backdate without save(), so the model does not flag the breach early.
        Ticket.objects.filter(pk=ticket.pk).update(
            sla_due_date=timezone.now() - timedelta(hours=2),
        )
        ticket.refresh_from_db()
        mail.outbox.clear()
        OutboundEmail.objects.all().delete()  # drop the assignment mail
        return ticket

    def test_marks_the_ticket_and_emails_the_assignee(self):
        ticket = self._overdue_ticket()

        call_command('check_sla_breaches')

        ticket.refresh_from_db()
        self.assertTrue(ticket.sla_breached)
        self.assertEqual(len(mail.outbox), 0)
        queued = OutboundEmail.objects.get()
        self.assertEqual(queued.recipient, 'sla_agent@sla.com')
        self.assertIn(f'[{ticket.ticket_number}]', queued.subject)

    def test_a_second_run_sends_no_new_mail(self):
        self._overdue_ticket()
        call_command('check_sla_breaches')
        self.assertEqual(OutboundEmail.objects.count(), 1)

        call_command('check_sla_breaches')

        self.assertEqual(OutboundEmail.objects.count(), 1)

    def test_a_resolved_ticket_is_left_alone(self):
        ticket = self._overdue_ticket()
        Ticket.objects.filter(pk=ticket.pk).update(status=Ticket.Status.RESOLVED)

        call_command('check_sla_breaches')

        ticket.refresh_from_db()
        self.assertFalse(ticket.sla_breached)
        self.assertEqual(OutboundEmail.objects.count(), 0)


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


class TicketTaxonomyScopeTests(APITestCase):
    """Ticket categories and tags stay inside a company, or are shared."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Org A', domain='ttax-a.com')
        self.org_b = Enterprise.objects.create(name='Org B', domain='ttax-b.com')
        self.owner = User.objects.create_user(
            username='taxi_a', email='taxi@ttax-a.com', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='taxi_b', email='taxi@ttax-b.com', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.category_a = TicketCategory.objects.create(
            name='Org A category', enterprise=self.org_a,
        )
        self.category_b = TicketCategory.objects.create(
            name='Org B category', enterprise=self.org_b,
        )
        self.shared_category = TicketCategory.objects.create(name='Shared category')
        self.tag_a = Tag.objects.create(name='ticket-tag-a', enterprise=self.org_a)
        self.tag_b = Tag.objects.create(name='ticket-tag-b', enterprise=self.org_b)
        self.shared_tag = Tag.objects.create(name='ticket-tag-shared')
        self.client.force_authenticate(user=self.owner)

    def test_ticket_category_list_is_company_scoped(self):
        res = self.client.get('/api/tickets/categories/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertIn(self.category_a.id, ids)
        self.assertIn(self.shared_category.id, ids)
        self.assertNotIn(self.category_b.id, ids)

    def test_created_ticket_category_belongs_to_the_callers_company(self):
        res = self.client.post('/api/tickets/categories/', {
            'name': 'New ticket category',
            'enterprise': self.org_b.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            TicketCategory.objects.get(id=res.data['id']).enterprise_id,
            self.org_a.id,
        )

    def test_foreign_ticket_category_is_hidden_and_shared_is_platform_managed(self):
        foreign = f'/api/tickets/categories/{self.category_b.id}/'
        self.assertEqual(self.client.get(foreign).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(foreign, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        shared = f'/api/tickets/categories/{self.shared_category.id}/'
        self.assertEqual(self.client.get(shared).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.patch(shared, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_ticket_cannot_use_foreign_category_or_tag(self):
        foreign_category = self.client.post('/api/tickets/tickets/', {
            'title': 'Foreign category',
            'description': 'attempt',
            'ticket_category': self.category_b.id,
        }, format='json')
        self.assertEqual(foreign_category.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Ticket.objects.filter(title='Foreign category').exists())

        foreign_tag = self.client.post('/api/tickets/tickets/', {
            'title': 'Foreign tag',
            'description': 'attempt',
            'tags': [self.tag_b.id],
        }, format='json')
        self.assertEqual(foreign_tag.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Ticket.objects.filter(title='Foreign tag').exists())

        own_ticket = Ticket.objects.create(
            title='Own ticket', description='mine', submitted_by=self.owner,
        )
        patch_res = self.client.patch(
            f'/api/tickets/tickets/{own_ticket.id}/',
            {'ticket_category': self.category_b.id}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)
        own_ticket.refresh_from_db()
        self.assertIsNone(own_ticket.ticket_category)

        ok = self.client.post('/api/tickets/tickets/', {
            'title': 'Shared taxonomy',
            'description': 'allowed',
            'ticket_category': self.shared_category.id,
            'tags': [self.shared_tag.id],
        }, format='json')
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)


class TicketCreatedEmailTests(APITestCase):
    """The requester gets a confirmation whose subject carries the ticket number."""

    public_url = '/api/tickets/tickets/public-submit/'
    inbound_url = '/api/tickets/tickets/inbound-email/'

    def setUp(self):
        cache.clear()

    def test_public_form_sends_a_tagged_confirmation(self):
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.post(
                self.public_url,
                {
                    'title': 'The dashboard is empty',
                    'description': 'No data since this morning',
                    'guest_email': 'guest@example.com',
                },
                format='json', REMOTE_ADDR='198.51.100.21',
            )

        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        queued = OutboundEmail.objects.get()
        self.assertEqual(queued.recipient, 'guest@example.com')
        self.assertTrue(
            queued.subject.startswith(f"[{res.data['ticket_number']}]"),
            queued.subject,
        )
        self.assertIn(res.data['ticket_number'], queued.body)
        self.assertEqual(queued.status, OutboundEmail.Status.PENDING)
        # A request must not wait for the mail server.
        self.assertEqual(len(mail.outbox), 0)

    @override_settings(INBOUND_EMAIL_SECRET='s3cret')
    def test_email_ticket_gets_a_confirmation_but_a_reply_does_not(self):
        with self.captureOnCommitCallbacks(execute=True):
            first = self.client.post(
                self.inbound_url,
                {
                    'from_email': 'guest@example.com',
                    'subject': 'Printer is down',
                    'body': 'It is offline',
                    'Message-ID': '<confirm-one@mail.example>',
                },
                format='json', HTTP_X_INBOUND_EMAIL_SECRET='s3cret',
            )

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(OutboundEmail.objects.count(), 1)
        confirmation = OutboundEmail.objects.get()
        self.assertTrue(
            confirmation.subject.startswith(f"[{first.data['ticket_number']}]"),
            confirmation.subject,
        )

        reply = self.client.post(
            self.inbound_url,
            {
                'from_email': 'guest@example.com',
                'subject': f"Re: [{first.data['ticket_number']}] Printer is down",
                'body': 'Any update?',
                'Message-ID': '<confirm-two@mail.example>',
            },
            format='json', HTTP_X_INBOUND_EMAIL_SECRET='s3cret',
        )

        self.assertEqual(reply.data['action'], 'replied')
        self.assertEqual(OutboundEmail.objects.count(), 1)

    def test_a_rolled_back_import_sends_no_mail(self):
        from tickets.email_inbound import handle_inbound_email

        with self.captureOnCommitCallbacks(execute=True):
            with self.assertRaises(RuntimeError):
                with transaction.atomic():
                    ticket, action, _ = handle_inbound_email(
                        'guest@example.com', 'Printer is down', 'It is offline',
                        '<rollback@mail.example>',
                    )
                    self.assertEqual(action, 'created')
                    self.assertEqual(OutboundEmail.objects.count(), 0)
                    raise RuntimeError('force a rollback')

        self.assertEqual(OutboundEmail.objects.count(), 0)
        self.assertEqual(Ticket.objects.filter(guest_email='guest@example.com').count(), 0)


class InboundEmailSecretTests(APITestCase):
    """The inbound-email webhook must prove it holds the shared secret."""

    url = '/api/tickets/tickets/inbound-email/'

    def payload(self):
        return {'from_email': 'guest@example.com', 'subject': 'Help', 'body': 'Hi'}

    def post(self, secret=None):
        headers = {} if secret is None else {'HTTP_X_INBOUND_EMAIL_SECRET': secret}
        return self.client.post(self.url, self.payload(), format='json', **headers)

    @override_settings(INBOUND_EMAIL_SECRET='s3cret')
    def test_missing_or_wrong_secret_is_refused(self):
        self.assertEqual(self.post().status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.post('wrong').status_code, status.HTTP_403_FORBIDDEN)
        # A non-ASCII header must be refused too, not raise an error.
        self.assertEqual(self.post('sécret').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Ticket.objects.count(), 0)

    @override_settings(INBOUND_EMAIL_SECRET='s3cret')
    def test_correct_secret_creates_ticket(self):
        res = self.post('s3cret')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Ticket.objects.count(), 1)

    @override_settings(INBOUND_EMAIL_SECRET='sécret')
    def test_non_ascii_secret_is_compared_safely(self):
        self.assertEqual(self.post('sécret').status_code, status.HTTP_201_CREATED)
        self.assertEqual(Ticket.objects.count(), 1)

    @override_settings(INBOUND_EMAIL_SECRET='')
    def test_empty_setting_refuses_every_request(self):
        self.assertEqual(self.post('').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Ticket.objects.count(), 0)


@override_settings(INBOUND_EMAIL_SECRET='s3cret')
class InboundEmailReplyTests(APITestCase):
    """A reply lands on the ticket; a stranger or an unclear reply starts a new one."""

    url = '/api/tickets/tickets/inbound-email/'

    def setUp(self):
        self.ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline',
            guest_email='guest@example.com', is_public=True,
        )

    def post(self, subject, from_email='guest@example.com', body='Any update?', message_id=None):
        payload = {'from_email': from_email, 'subject': subject, 'body': body}
        if message_id is not None:
            payload['Message-ID'] = message_id
        return self.client.post(
            self.url, payload,
            format='json', HTTP_X_INBOUND_EMAIL_SECRET='s3cret',
        )

    def test_reply_with_the_ticket_number_adds_a_comment(self):
        res = self.post(f'Re: [{self.ticket.ticket_number}] Printer is down')

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['action'], 'replied')
        self.assertEqual(Ticket.objects.count(), 1)

        comment = self.ticket.comments.get()
        self.assertIsNone(comment.user)
        self.assertEqual(comment.author_email, 'guest@example.com')
        self.assertEqual(comment.text, 'Any update?')
        self.assertFalse(comment.is_internal)

    def test_reply_without_the_ticket_number_uses_the_only_open_ticket(self):
        res = self.post('Re: printer still down')

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['action'], 'replied')
        self.assertEqual(self.ticket.comments.count(), 1)

    def test_reply_from_a_stranger_starts_a_new_ticket(self):
        res = self.post(
            f'Re: [{self.ticket.ticket_number}] Printer is down',
            from_email='stranger@example.com',
        )

        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['action'], 'created')
        self.assertEqual(self.ticket.comments.count(), 0)
        self.assertEqual(Ticket.objects.count(), 2)

    def test_reply_with_two_open_tickets_starts_a_new_ticket(self):
        Ticket.objects.create(
            title='Laptop', description='No boot',
            guest_email='guest@example.com', is_public=True,
        )

        res = self.post('Re: still broken')

        self.assertEqual(res.data['action'], 'created')
        self.assertEqual(Ticket.objects.count(), 3)

    def test_email_without_an_at_sign_is_refused(self):
        res = self.post('Re: printer', from_email='not-an-address')

        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Ticket.objects.count(), 1)

    def test_resending_the_same_message_adds_no_second_comment(self):
        subject = f'Re: [{self.ticket.ticket_number}] Printer is down'

        first = self.post(subject, message_id='<abc@mail.example>')
        second = self.post(subject, message_id='<abc@mail.example>')

        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertFalse(first.data['duplicate'])
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertTrue(second.data['duplicate'])
        self.assertEqual(second.data['action'], 'replied')
        self.assertEqual(second.data['ticket_number'], self.ticket.ticket_number)
        self.assertEqual(self.ticket.comments.count(), 1)
        self.assertEqual(self.ticket.inbound_emails.count(), 1)

        # The provider may spell the header with an underscore.
        third = self.client.post(
            self.url,
            {
                'from_email': 'guest@example.com',
                'subject': subject,
                'body': 'Any update?',
                'message_id': '<abc@mail.example>',
            },
            format='json', HTTP_X_INBOUND_EMAIL_SECRET='s3cret',
        )
        self.assertTrue(third.data['duplicate'])
        self.assertEqual(self.ticket.comments.count(), 1)

    def test_resending_a_new_ticket_message_adds_no_second_ticket(self):
        first = self.post('Printer is down', message_id='<new@mail.example>')
        second = self.post('Printer is down', message_id='<new@mail.example>')

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertTrue(second.data['duplicate'])
        self.assertEqual(Ticket.objects.count(), 2)

    def test_the_same_id_from_another_sender_is_a_new_message(self):
        subject = f'Re: [{self.ticket.ticket_number}] Printer is down'

        self.post(subject, message_id='<shared@mail.example>')
        res = self.post(
            subject, from_email='stranger@example.com',
            message_id='<shared@mail.example>',
        )

        self.assertFalse(res.data['duplicate'])
        self.assertEqual(self.ticket.comments.count(), 1)
        self.assertEqual(Ticket.objects.count(), 2)

    def test_two_messages_with_different_ids_are_both_saved(self):
        subject = f'Re: [{self.ticket.ticket_number}] Printer is down'

        self.post(subject, message_id='<one@mail.example>')
        self.post(subject, message_id='<two@mail.example>')

        self.assertEqual(self.ticket.comments.count(), 2)
        self.assertEqual(self.ticket.inbound_emails.count(), 2)


# Pin the rate so a local .env value cannot change the test.
@override_settings(REST_FRAMEWORK={
    **settings.REST_FRAMEWORK,
    'DEFAULT_THROTTLE_RATES': {'public_submit': '5/hour'},
})
class PublicSubmitThrottleTests(APITestCase):
    """The public ticket form has a rate limit per client."""

    url = '/api/tickets/tickets/public-submit/'

    def setUp(self):
        cache.clear()

    def post(self, ip='203.0.113.7', forwarded=None):
        extra = {} if forwarded is None else {'HTTP_X_FORWARDED_FOR': forwarded}
        return self.client.post(self.url, {
            'title': 'Help',
            'description': 'The page is broken',
            'guest_email': 'guest@example.com',
        }, format='json', REMOTE_ADDR=ip, **extra)

    def test_a_client_cannot_flood_the_form(self):
        for _ in range(5):
            self.assertEqual(self.post().status_code, status.HTTP_201_CREATED)

        self.assertEqual(self.post().status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertEqual(Ticket.objects.count(), 5)

        # Another client is not affected.
        self.assertEqual(self.post('198.51.100.9').status_code, status.HTTP_201_CREATED)

    @override_settings(TRUSTED_PROXY_IPS=['10.0.0.5'])
    def test_trusted_proxy_uses_the_forwarded_client(self):
        for _ in range(5):
            self.assertEqual(
                self.post('10.0.0.5', forwarded='203.0.113.50').status_code,
                status.HTTP_201_CREATED,
            )

        # The same forwarded client is now over its limit.
        self.assertEqual(
            self.post('10.0.0.5', forwarded='203.0.113.50').status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )
        # A second client behind the same proxy keeps its own count.
        self.assertEqual(
            self.post('10.0.0.5', forwarded='203.0.113.51').status_code,
            status.HTTP_201_CREATED,
        )

    def test_untrusted_peer_cannot_spoof_the_header(self):
        for _ in range(5):
            self.assertEqual(
                self.post('198.51.100.7', forwarded='1.2.3.4').status_code,
                status.HTTP_201_CREATED,
            )

        # A new fake header from the same peer does not reset the count.
        self.assertEqual(
            self.post('198.51.100.7', forwarded='5.6.7.8').status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )


class TicketConversionBoardStatusTests(APITestCase):
    """A task made from a ticket lands on a column the board shows."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Convert Co', domain='convert.test')
        self.user = User.objects.create_user(
            username='convert_agent', email='agent@convert.test',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.project = Project.objects.create(
            name='Convert Board', key='CNVT', created_by=self.user,
        )
        self.project.members.add(self.user)
        self.client.force_authenticate(user=self.user)

    def _convert(self):
        ticket = Ticket.objects.create(
            title='Printer is down', description='It is offline',
            submitted_by=self.user,
        )
        res = self.client.post(
            f'/api/tickets/tickets/{ticket.id}/convert-to-task/',
            {'project_id': self.project.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        ticket.refresh_from_db()
        return ticket.project_task

    def test_converted_task_uses_the_to_do_column(self):
        ProjectStatus.objects.create(project=self.project, name='Backlog', category='TODO', order=0)
        ProjectStatus.objects.create(project=self.project, name='Shipped', category='DONE', order=1)

        task = self._convert()

        self.assertEqual(task.status, 'Backlog')

    def test_converted_task_uses_a_column_when_the_board_has_no_to_do(self):
        ProjectStatus.objects.create(project=self.project, name='Doing', category='IN_PROGRESS', order=0)

        task = self._convert()

        self.assertEqual(task.status, 'Doing')
