from datetime import timedelta

from rest_framework.test import APITestCase
from rest_framework import status
from rest_framework_simplejwt.tokens import AccessToken

from users.models import User, Enterprise
from projects.models import Project, ProjectMember, ProjectStatus, Task
from tickets.models import Ticket
from .models import Form, FormSubmission


class FormBuilderApiTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='FormOrg', domain='formorg.test')
        self.other_enterprise = Enterprise.objects.create(
            name='OtherFormOrg', domain='otherform.test',
        )
        self.admin = User.objects.create_user(
            username='form_admin', email='admin@formorg.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.employee = User.objects.create_user(
            username='form_employee', email='emp@formorg.test', password='Password123!',
            role='EMPLOYEE', enterprise=self.enterprise,
        )
        self.viewer = User.objects.create_user(
            username='form_viewer', email='viewer@formorg.test', password='Password123!',
            role='EMPLOYEE', enterprise=self.enterprise,
        )
        self.guest = User.objects.create_user(
            username='form_guest', email='guest@formorg.test', password='Password123!',
            role='GUEST', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='form_outsider', email='out@otherform.test', password='Password123!',
            role='ADMIN', enterprise=self.other_enterprise,
        )
        self.project = Project.objects.create(
            name='Intake Project', created_by=self.employee,
        )
        self.project.members.add(self.employee, self.admin)
        ProjectStatus.objects.create(
            project=self.project, name='Triage', order=0, category='TODO',
        )
        ProjectStatus.objects.create(
            project=self.project, name='Doing', order=1, category='IN_PROGRESS',
        )
        self.other_project = Project.objects.create(
            name='Other Project', created_by=self.outsider,
        )

    def _task_fields(self):
        return [
            {'id': 'field_1', 'label': 'Title', 'type': 'text', 'required': True},
            {'id': 'field_2', 'label': 'Details', 'type': 'textarea', 'required': False},
        ]

    def _ticket_fields(self):
        return [
            {'id': 'field_1', 'label': 'Title', 'type': 'text', 'required': True},
            {'id': 'field_2', 'label': 'Your name', 'type': 'text', 'required': False},
            {'id': 'field_3', 'label': 'Email', 'type': 'email', 'required': False},
            {'id': 'field_4', 'label': 'Describe the issue', 'type': 'textarea', 'required': True},
        ]

    def _create_form(self, payload):
        self.client.force_authenticate(self.employee)
        return self.client.post('/api/forms/forms/', payload, format='json')

    def _task_form(self):
        return self._create_form({
            'name': 'Bug intake',
            'target_type': 'TASK',
            'project': self.project.id,
            'priority': 'HIGH',
            'fields': self._task_fields(),
        })

    def _ticket_form(self):
        return self._create_form({
            'name': 'Support request',
            'description': 'Tell us what went wrong.',
            'target_type': 'TICKET',
            'priority': 'CRITICAL',
            'fields': self._ticket_fields(),
        })

    def test_task_form_public_submission_creates_task_on_board_column(self):
        res = self._task_form()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        form = Form.objects.get(pk=res.data['id'])
        self.assertEqual(form.enterprise, self.enterprise)
        self.assertEqual(form.created_by, self.employee)
        self.assertTrue(form.public_token)

        self.client.force_authenticate(user=None)
        res = self.client.post(
            f'/api/forms/public/{form.public_token}/',
            {'data': {'field_1': 'Fix the login button', 'field_2': 'It does nothing on click.'}},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['kind'], 'TASK')

        task = Task.objects.get(pk=res.data['task_id'])
        self.assertEqual(task.title, 'Fix the login button')
        self.assertIn('Details: It does nothing on click.', task.description)
        self.assertIn('Submitted through form: Bug intake', task.description)
        # The board has custom columns, so the new card goes on its To Do column.
        self.assertEqual(task.status, 'Triage')
        self.assertEqual(task.priority, 'HIGH')
        self.assertEqual(task.project, self.project)

        submission = FormSubmission.objects.get(pk=res.data['id'])
        self.assertEqual(submission.task, task)
        self.assertEqual(submission.data['field_1'], 'Fix the login button')

        self.client.force_authenticate(self.employee)
        res = self.client.get(f'/api/forms/forms/{form.pk}/submissions/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 1)
        self.assertEqual(res.data[0]['task_title'], 'Fix the login button')

    def test_ticket_form_public_submission_creates_ticket(self):
        res = self._ticket_form()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        form = Form.objects.get(pk=res.data['id'])
        self.assertIsNone(form.project)

        self.client.force_authenticate(user=None)
        res = self.client.get(f'/api/forms/public/{form.public_token}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['name'], 'Support request')
        self.assertEqual(len(res.data['fields']), 4)

        res = self.client.post(
            f'/api/forms/public/{form.public_token}/',
            {'data': {
                'field_1': 'Printer is jammed',
                'field_2': 'Jane Doe',
                'field_3': 'jane@example.com',
                'field_4': 'The printer shows an error on every job.',
            }},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['kind'], 'TICKET')

        ticket = Ticket.objects.get(pk=res.data['ticket_id'])
        self.assertEqual(ticket.title, 'Printer is jammed')
        self.assertEqual(ticket.priority, 'CRITICAL')
        self.assertEqual(ticket.guest_name, 'Jane Doe')
        self.assertEqual(ticket.guest_email, 'jane@example.com')
        self.assertEqual(ticket.submitted_by, self.employee)
        self.assertIn('Describe the issue: The printer shows an error', ticket.description)
        self.assertEqual(res.data['ticket_number'], ticket.ticket_number)

        submission = FormSubmission.objects.get(pk=res.data['id'])
        self.assertEqual(submission.ticket, ticket)
        self.assertEqual(submission.submitter_email, 'jane@example.com')

    def test_public_link_works_with_expired_or_bad_login_token(self):
        form_res = self._task_form()
        form = Form.objects.get(pk=form_res.data['id'])
        url = f'/api/forms/public/{form.public_token}/'

        expired = AccessToken.for_user(self.employee)
        expired.set_exp(lifetime=timedelta(seconds=-60))
        self.client.force_authenticate(user=None)

        for header in (f'Bearer {expired}', 'Bearer not-a-real-token'):
            res = self.client.get(url, HTTP_AUTHORIZATION=header)
            self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
            self.assertEqual(res.data['name'], 'Bug intake')
            res = self.client.post(
                url,
                {'data': {'field_1': f'Task with {header[:12]}', 'field_2': 'Sent from a stale tab.'}},
                format='json',
                HTTP_AUTHORIZATION=header,
            )
            self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
            self.assertEqual(res.data['kind'], 'TASK')
            task = Task.objects.get(pk=res.data['task_id'])
            self.assertEqual(task.project, self.project)
            submission = FormSubmission.objects.get(pk=res.data['id'])
            self.assertIsNone(submission.submitted_by)

        self.assertEqual(Task.objects.count(), 2)

    def test_public_submission_reports_bad_answers(self):
        form = Form.objects.get(pk=self._ticket_form().data['id'])
        self.client.force_authenticate(user=None)

        res = self.client.post(
            f'/api/forms/public/{form.public_token}/', {'data': {}}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        messages = res.data['data']
        self.assertIn('"Title" is required.', messages)
        self.assertIn('"Describe the issue" is required.', messages)

        res = self.client.post(
            f'/api/forms/public/{form.public_token}/',
            {'data': {'field_1': 'Broken', 'field_3': 'not-an-email', 'field_4': 'Help'}},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('"Email" must be an email address.', res.data['data'])

        self.assertFalse(Ticket.objects.exists())
        self.assertFalse(FormSubmission.objects.exists())

    def test_closed_and_unknown_form_links_return_not_found(self):
        form = Form.objects.get(pk=self._ticket_form().data['id'])
        form.is_active = False
        form.save(update_fields=['is_active'])
        self.client.force_authenticate(user=None)

        res = self.client.get(f'/api/forms/public/{form.public_token}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.post(
            f'/api/forms/public/{form.public_token}/',
            {'data': {'field_1': 'Broken', 'field_4': 'Help'}},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.get('/api/forms/public/not-a-real-token/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_company_isolation_and_form_management_rules(self):
        form_id = self._task_form().data['id']

        # A company admin sees the form their employee made.
        self.client.force_authenticate(self.admin)
        res = self.client.get('/api/forms/forms/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn(form_id, [row['id'] for row in res.data])
        res = self.client.patch(
            f'/api/forms/forms/{form_id}/', {'name': 'Employee bug intake'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['name'], 'Employee bug intake')

        # Another company sees nothing and cannot read or change the form.
        self.client.force_authenticate(self.outsider)
        res = self.client.get('/api/forms/forms/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn(form_id, [row['id'] for row in res.data])
        res = self.client.get(f'/api/forms/forms/{form_id}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.get(f'/api/forms/forms/{form_id}/submissions/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

        # Their own form never shows up for our admin.
        self.client.force_authenticate(self.outsider)
        other_form = self.client.post('/api/forms/forms/', {
            'name': 'Other company form', 'target_type': 'TICKET',
            'fields': self._ticket_fields(),
        }, format='json')
        self.assertEqual(other_form.status_code, status.HTTP_201_CREATED, other_form.data)
        self.client.force_authenticate(self.admin)
        res = self.client.get('/api/forms/forms/')
        self.assertNotIn(other_form.data['id'], [row['id'] for row in res.data])

        # Guests are read-only and cannot create forms.
        self.client.force_authenticate(self.guest)
        res = self.client.post('/api/forms/forms/', {
            'name': 'Guest form', 'target_type': 'TICKET',
            'fields': self._ticket_fields(),
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_task_form_needs_a_writable_project(self):
        res = self._create_form({
            'name': 'No project', 'target_type': 'TASK', 'fields': self._task_fields(),
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('project', res.data)

        res = self._create_form({
            'name': 'Other project', 'target_type': 'TASK',
            'project': self.other_project.id, 'fields': self._task_fields(),
        })
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.project.members.add(self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role='VIEWER',
        )
        self.client.force_authenticate(self.viewer)
        res = self.client.post('/api/forms/forms/', {
            'name': 'Viewer form', 'target_type': 'TASK',
            'project': self.project.id, 'fields': self._task_fields(),
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('project', res.data)

    def test_form_needs_valid_fields(self):
        res = self._create_form({
            'name': 'Empty form', 'target_type': 'TICKET', 'fields': [],
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('fields', res.data)

        res = self._create_form({
            'name': 'Optional title', 'target_type': 'TICKET',
            'fields': [{'label': 'Title', 'type': 'text', 'required': False}],
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('fields', res.data)

        res = self._create_form({
            'name': 'Bad select', 'target_type': 'TICKET',
            'fields': [
                {'label': 'Title', 'type': 'text', 'required': True},
                {'label': 'Kind', 'type': 'select', 'options': []},
            ],
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('fields', res.data)
