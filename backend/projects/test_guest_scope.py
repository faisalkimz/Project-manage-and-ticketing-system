from rest_framework import status
from rest_framework.test import APITestCase

from tickets.models import Ticket
from users.models import Enterprise, User

from .models import Project, ProjectMember, Task


class GuestProjectScopeTests(APITestCase):
    """A guest sees only the projects shared with them, and stays read-only."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(
            name='GuestOrg', domain='guest.org',
        )
        self.other_enterprise = Enterprise.objects.create(
            name='OtherGuestOrg', domain='other-guest.org',
        )
        self.admin = User.objects.create_user(
            username='guest_admin', email='admin@guest.org',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.member = User.objects.create_user(
            username='guest_member', email='member@guest.org',
            password='Password123!', role='MEMBER', enterprise=self.enterprise,
        )
        self.guest = User.objects.create_user(
            username='guest_user', email='guest@guest.org',
            password='Password123!', role='GUEST', enterprise=self.enterprise,
        )
        self.outsider_guest = User.objects.create_user(
            username='outsider_guest', email='guest@other-guest.org',
            password='Password123!', role='GUEST', enterprise=self.other_enterprise,
        )

        # A company-wide public project the guest is not a member of.
        self.public_project = Project.objects.create(
            name='Company Public', key='PUBG', created_by=self.admin,
            visibility=Project.Visibility.PUBLIC,
            budget='5000.00', hourly_rate='100.00', actual_cost='250.00',
        )
        self.public_project.members.add(self.admin, self.member)

        # A private project the guest is explicitly invited to. The guest holds
        # an elevated project role to prove the guest company role still wins.
        self.shared_project = Project.objects.create(
            name='Shared With Guest', key='SHG', created_by=self.admin,
            visibility=Project.Visibility.PRIVATE,
            budget='9000.00', hourly_rate='120.00', actual_cost='400.00',
        )
        self.shared_project.members.add(self.admin, self.guest)
        ProjectMember.objects.create(
            project=self.shared_project, user=self.guest,
            role=ProjectMember.Role.ADMIN,
        )

        self.shared_task = Task.objects.create(
            project=self.shared_project, title='Shared task', status='TODO',
        )
        self.public_task = Task.objects.create(
            project=self.public_project, title='Private company task', status='TODO',
        )

        self.shared_ticket = Ticket.objects.create(
            title='Ticket on shared work', description='Visible to the guest',
            submitted_by=self.admin, project_task=self.shared_task,
        )
        self.public_ticket = Ticket.objects.create(
            title='Ticket on company work', description='Hidden from the guest',
            submitted_by=self.admin, project_task=self.public_task,
        )

    def _rows(self, response):
        if isinstance(response.data, dict) and 'results' in response.data:
            return response.data['results']
        return response.data

    def test_guest_sees_only_shared_projects(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.get('/api/projects/projects/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in self._rows(res)}
        self.assertEqual(ids, {self.shared_project.id})

        hidden = self.client.get(f'/api/projects/projects/{self.public_project.id}/')
        self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)
        shared = self.client.get(f'/api/projects/projects/{self.shared_project.id}/')
        self.assertEqual(shared.status_code, status.HTTP_200_OK)

    def test_guest_hides_project_money_fields(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.get(f'/api/projects/projects/{self.shared_project.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        for key in ('budget', 'hourly_rate', 'actual_cost', 'time_cost', 'total_actual_cost'):
            self.assertNotIn(key, res.data)

        # A normal company member still sees these fields.
        self.client.force_authenticate(user=self.member)
        res = self.client.get(f'/api/projects/projects/{self.public_project.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(float(res.data['budget']), 5000.0)

    def test_guest_task_list_is_scoped_to_shared_projects(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.get('/api/projects/tasks/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in self._rows(res)}
        self.assertIn(self.shared_task.id, ids)
        self.assertNotIn(self.public_task.id, ids)

    def test_guest_stays_read_only_even_with_a_project_admin_role(self):
        self.client.force_authenticate(user=self.guest)
        project_url = f'/api/projects/projects/{self.shared_project.id}/'

        self.assertEqual(
            self.client.patch(project_url, {'name': 'Renamed'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/projects/tasks/', {
                'project': self.shared_project.id, 'title': 'Guest task',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.put(
                f'{project_url}whiteboard/', {'shapes': []}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                f'{project_url}add_member/',
                {'user_id': self.member.id, 'role': 'MEMBER'}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertFalse(
            self.shared_project.members.filter(pk=self.member.pk).exists(),
        )
        self.shared_project.refresh_from_db()
        self.assertEqual(self.shared_project.name, 'Shared With Guest')

    def test_guest_tickets_are_scoped_to_shared_projects(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.get('/api/tickets/tickets/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in self._rows(res)}
        self.assertIn(self.shared_ticket.id, ids)
        self.assertNotIn(self.public_ticket.id, ids)

        hidden = self.client.get(f'/api/tickets/tickets/{self.public_ticket.id}/')
        self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)

    def test_removing_the_guest_ends_project_access(self):
        self.client.force_authenticate(user=self.guest)
        ok = self.client.get('/api/projects/projects/')
        self.assertEqual(len(self._rows(ok)), 1)

        self.shared_project.members.remove(self.guest)
        ProjectMember.objects.filter(
            project=self.shared_project, user=self.guest,
        ).delete()

        res = self.client.get('/api/projects/projects/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(self._rows(res), [])
        detail = self.client.get(f'/api/projects/projects/{self.shared_project.id}/')
        self.assertEqual(detail.status_code, status.HTTP_404_NOT_FOUND)

    def test_other_company_guest_has_no_access(self):
        self.client.force_authenticate(user=self.outsider_guest)
        res = self.client.get('/api/projects/projects/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(self._rows(res), [])
        self.assertEqual(
            self.client.get(f'/api/projects/projects/{self.shared_project.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
