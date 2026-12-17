import json
import tempfile
from datetime import timedelta
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase
from rest_framework import status
from rest_framework_simplejwt.tokens import AccessToken

from core_api.media import media_url
from users.models import User, Enterprise
from projects.models import Project, ProjectMember, ProjectStatus, Task
from tickets.models import Ticket
from .models import Form, FormSubmission, FormUpload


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


class FormUploadAndConditionalTests(APITestCase):
    """Conditional fields, file uploads, and company-scoped file access."""

    def setUp(self):
        self.media_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_dir.cleanup)
        self.media_override = override_settings(MEDIA_ROOT=self.media_dir.name)
        self.media_override.enable()
        self.addCleanup(self.media_override.disable)

        self.org_a = Enterprise.objects.create(name='FormUpload A', domain='formup-a.test')
        self.org_b = Enterprise.objects.create(name='FormUpload B', domain='formup-b.test')
        self.admin = User.objects.create_user(
            username='formup_admin', email='admin@formup-a.test',
            password='Password123!', role='ADMIN', enterprise=self.org_a,
        )
        self.employee = User.objects.create_user(
            username='formup_employee', email='emp@formup-a.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org_a,
        )
        self.viewer = User.objects.create_user(
            username='formup_viewer', email='viewer@formup-a.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='formup_outsider', email='out@formup-b.test',
            password='Password123!', role='ADMIN', enterprise=self.org_b,
        )
        self.project = Project.objects.create(
            name='Form upload project', created_by=self.employee,
        )
        self.project.members.add(self.employee, self.admin)
        ProjectStatus.objects.create(
            project=self.project, name='Triage', order=0, category='TODO',
        )

    def _fields(self, file_required=True):
        return [
            {'id': 'field_1', 'label': 'Title', 'type': 'text', 'required': True},
            {
                'id': 'field_2', 'label': 'Kind', 'type': 'select',
                'options': ['Bug', 'Feature'], 'required': True,
            },
            {
                'id': 'field_3', 'label': 'Steps', 'type': 'textarea',
                'required': True,
                'show_if': {
                    'field': 'field_2', 'operator': 'eq', 'value': 'Bug',
                },
            },
            {
                'id': 'field_4', 'label': 'Screenshot', 'type': 'file',
                'required': file_required,
                'show_if': {
                    'field': 'field_2', 'operator': 'eq', 'value': 'Bug',
                },
            },
        ]

    def _create_form(self, fields=None, expect=status.HTTP_201_CREATED):
        self.client.force_authenticate(self.employee)
        res = self.client.post('/api/forms/forms/', {
            'name': 'Bug intake uploads',
            'target_type': 'TASK',
            'project': self.project.id,
            'priority': 'HIGH',
            'fields': fields if fields is not None else self._fields(),
        }, format='json')
        if expect is not None:
            self.assertEqual(res.status_code, expect, res.data)
        if res.status_code != status.HTTP_201_CREATED:
            return res
        return Form.objects.get(pk=res.data['id'])

    def _download_status(self, name, viewer):
        res = self.client.get(media_url(name, viewer))
        code = res.status_code
        res.close()
        return code

    def _public_url(self, form):
        return f'/api/forms/public/{form.public_token}/'

    def _submit_json(self, form, answers):
        self.client.force_authenticate(user=None)
        return self.client.post(
            self._public_url(form), {'data': answers}, format='json',
        )

    def _submit_file(self, form, answers, upload=None, filename='field_4'):
        self.client.force_authenticate(user=None)
        payload = {'data': json.dumps(answers)}
        if upload is not None:
            payload[filename] = upload
        return self.client.post(self._public_url(form), payload, format='multipart')

    def test_conditional_and_file_fields_are_saved_and_returned(self):
        form = self._create_form()
        fields = form.fields
        self.assertEqual(fields[2]['show_if'], {
            'field': 'field_2', 'operator': 'eq', 'value': 'Bug',
        })
        self.assertEqual(fields[3]['type'], 'file')
        self.assertEqual(fields[3]['show_if']['field'], 'field_2')

        self.client.force_authenticate(user=None)
        res = self.client.get(self._public_url(form))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['fields'][3]['type'], 'file')
        self.assertEqual(res.data['fields'][2]['show_if']['value'], 'Bug')

        bad_rules = [
            {'field': 'field_3', 'operator': 'eq', 'value': 'x'},
            {'field': 'missing', 'operator': 'eq', 'value': 'x'},
            {'field': 'field_1', 'operator': 'unknown', 'value': 'x'},
            {'field': 'field_1', 'operator': 'eq', 'value': ''},
        ]
        for rule in bad_rules:
            fields = self._fields()
            fields[1]['show_if'] = rule
            res = self._create_form(fields, expect=None)
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, rule)

        res = self._create_form([
            {'id': 'field_1', 'label': 'Title', 'type': 'file', 'required': True},
        ], expect=None)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_hidden_required_fields_are_not_required(self):
        form = self._create_form(self._fields(file_required=False))

        # Feature hides both Steps and the Screenshot file.
        res = self._submit_json(form, {'field_1': 'Add export', 'field_2': 'Feature'})
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        submission = FormSubmission.objects.get(pk=res.data['id'])
        self.assertNotIn('field_3', submission.data)
        task = Task.objects.get(pk=res.data['task_id'])
        self.assertNotIn('Steps:', task.description)

        # Bug shows Steps, so the required field is checked.
        res = self._submit_json(form, {'field_1': 'Crash', 'field_2': 'Bug'})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('"Steps" is required.', res.data['data'])

        res = self._submit_json(form, {
            'field_1': 'Crash', 'field_2': 'Bug', 'field_3': 'Open the app',
        })
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        task = Task.objects.get(pk=res.data['task_id'])
        self.assertIn('Steps: Open the app', task.description)
        self.assertIn('Submitted through form: Bug intake uploads', task.description)

        # An is_answered condition reacts to a filled optional field.
        fields = [
            {'id': 'field_1', 'label': 'Title', 'type': 'text', 'required': True},
            {'id': 'field_2', 'label': 'Extra info', 'type': 'text', 'required': False},
            {
                'id': 'field_3', 'label': 'Explain extra info', 'type': 'text',
                'required': True,
                'show_if': {'field': 'field_2', 'operator': 'is_answered'},
            },
        ]
        form2 = self._create_form(fields)
        res = self._submit_json(form2, {'field_1': 'Only title'})
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        res = self._submit_json(form2, {'field_1': 'With extra', 'field_2': 'More'})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('"Explain extra info" is required.', res.data['data'])

    def test_file_upload_is_stored_and_limited_to_company_scope(self):
        form = self._create_form()
        upload = SimpleUploadedFile('screen.png', b'png-image-data', content_type='image/png')
        res = self._submit_file(form, {
            'field_1': 'Crash on start',
            'field_2': 'Bug',
            'field_3': 'Open the app',
            'field_4': 'screen.png',
        }, upload=upload)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        submission = FormSubmission.objects.get(pk=res.data['id'])
        saved = FormUpload.objects.get(submission=submission)
        self.assertEqual(saved.field_id, 'field_4')
        self.assertEqual(saved.original_name, 'screen.png')
        self.assertEqual(saved.file_size, len(b'png-image-data'))
        self.assertEqual(saved.content_type, 'image/png')
        task = Task.objects.get(pk=res.data['task_id'])
        self.assertIn('Screenshot: screen.png', task.description)

        # The form owner sees the upload link and can download the file.
        self.client.force_authenticate(self.employee)
        res = self.client.get(f'/api/forms/forms/{form.id}/submissions/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        links = res.data[0]['uploads']
        self.assertEqual(len(links), 1)
        self.assertEqual(links[0]['original_name'], 'screen.png')
        self.assertTrue(links[0]['file_url'])
        self.assertEqual(
            self._download_status(saved.file.name, self.employee),
            status.HTTP_200_OK,
        )
        # The same-company admin can also download it.
        self.assertEqual(
            self._download_status(saved.file.name, self.admin),
            status.HTTP_200_OK,
        )
        # A project member can download the file linked to the project's task.
        self.project.members.add(self.viewer)
        self.assertEqual(
            self._download_status(saved.file.name, self.viewer),
            status.HTTP_200_OK,
        )
        # Another company cannot list the submissions or download the file.
        self.client.force_authenticate(self.outsider)
        self.assertEqual(
            self.client.get(f'/api/forms/forms/{form.id}/submissions/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self._download_status(saved.file.name, self.outsider),
            status.HTTP_404_NOT_FOUND,
        )

    def test_file_field_validation_and_required_file(self):
        form = self._create_form()
        # Bug shows the required file field, so a missing file is refused.
        res = self._submit_file(form, {
            'field_1': 'Crash', 'field_2': 'Bug', 'field_3': 'Steps',
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('"Screenshot" is required.', res.data['data'])

        # Feature hides the required file field, so no file is needed.
        res = self._submit_json(form, {'field_1': 'Idea', 'field_2': 'Feature'})
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        # A blocked file type is refused and no work item is made.
        count_before = Task.objects.count()
        bad = SimpleUploadedFile('page.html', b'<script>alert(1)</script>', content_type='text/html')
        res = self._submit_file(form, {
            'field_1': 'Crash', 'field_2': 'Bug', 'field_3': 'Steps',
        }, upload=bad)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(any('Cannot upload' in msg for msg in res.data['data']))
        self.assertEqual(Task.objects.count(), count_before)
        self.assertFalse(FormUpload.objects.filter(original_name='page.html').exists())

        # Files over the size limit are refused.
        small = SimpleUploadedFile('notes.txt', b'0123456789', content_type='text/plain')
        with patch('form_builder.services.MAX_UPLOAD_BYTES', 4):
            res = self._submit_file(form, {
                'field_1': 'Crash', 'field_2': 'Bug', 'field_3': 'Steps',
            }, upload=small)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(any('50 MB or smaller' in msg for msg in res.data['data']))
        self.assertEqual(Task.objects.count(), count_before)
