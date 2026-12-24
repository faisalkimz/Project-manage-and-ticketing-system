from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectStatus, Task
from tickets.models import Ticket
from users.models import Enterprise, User
from .models import Form, FormSubmission


class FormAssignmentRoutingTests(APITestCase):
    def setUp(self):
        self.org = Enterprise.objects.create(name='Assign Forms', domain='formassign.test')
        self.other_org = Enterprise.objects.create(
            name='Other Assign Forms', domain='otherassign.test',
        )
        self.owner = User.objects.create_user(
            username='assign_owner', email='owner@formassign.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org,
        )
        self.manager = User.objects.create_user(
            username='assign_manager', email='manager@formassign.test',
            password='Password123!', role='MANAGER', enterprise=self.org,
        )
        self.teammate = User.objects.create_user(
            username='assign_teammate', email='teammate@formassign.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org,
        )
        self.inactive = User.objects.create_user(
            username='assign_inactive', email='inactive@formassign.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org,
        )
        self.inactive.is_active = False
        self.inactive.save(update_fields=['is_active'])
        self.outsider = User.objects.create_user(
            username='assign_outsider', email='out@otherassign.test',
            password='Password123!', role='ADMIN', enterprise=self.other_org,
        )
        self.project = Project.objects.create(
            name='Assign Tasks', key='ASG', created_by=self.owner,
        )
        self.project.members.add(self.owner, self.manager, self.teammate)
        ProjectStatus.objects.create(
            project=self.project, name='Triage', order=0, category='TODO',
        )
        self.fields = [
            {'id': 'field_1', 'label': 'Title', 'type': 'text', 'required': True},
            {'id': 'field_2', 'label': 'Details', 'type': 'textarea', 'required': False},
        ]

    def _create_form(self, payload):
        self.client.force_authenticate(self.owner)
        body = {
            'name': 'Assignment form',
            'target_type': 'TASK',
            'project': self.project.id,
            'priority': 'MEDIUM',
            'fields': self.fields,
        }
        body.update(payload)
        return self.client.post('/api/forms/forms/', body, format='json')

    def _submit(self, form, category=None, title='Request title'):
        self.client.force_authenticate(user=None)
        payload = {'data': {'field_1': title, 'field_2': 'More detail'}}
        if category is not None:
            payload['category'] = category
        return self.client.post(
            f'/api/forms/public/{form.public_token}/', payload, format='json',
        )

    def test_form_default_assignee_assigns_new_task_and_ticket(self):
        res = self._create_form({'assignee': self.teammate.id})
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['assignee'], self.teammate.id)
        self.assertEqual(res.data['assignee_username'], self.teammate.username)
        form = Form.objects.get(pk=res.data['id'])
        self.assertEqual(form.assignee, self.teammate)

        task_res = self._submit(form)
        self.assertEqual(task_res.status_code, status.HTTP_201_CREATED, task_res.data)
        task = Task.objects.get(pk=task_res.data['task_id'])
        self.assertEqual(task.assigned_to, self.teammate)

        ticket_form = Form.objects.get(pk=self._create_form({
            'name': 'Ticket form', 'target_type': 'TICKET', 'project': None,
            'assignee': self.manager.id,
        }).data['id'])
        ticket_res = self._submit(ticket_form, title='Ticket title')
        self.assertEqual(ticket_res.status_code, status.HTTP_201_CREATED, ticket_res.data)
        ticket = Ticket.objects.get(pk=ticket_res.data['ticket_id'])
        self.assertEqual(ticket.assigned_to, self.manager)

        plain = Form.objects.get(pk=self._create_form({'assignee': None}).data['id'])
        plain_res = self._submit(plain, title='No assignee')
        self.assertEqual(plain_res.status_code, status.HTTP_201_CREATED, plain_res.data)
        self.assertIsNone(Task.objects.get(pk=plain_res.data['task_id']).assigned_to)

    def test_category_assignee_overrides_the_form_default(self):
        categories = [
            {
                'id': 'bug', 'label': 'Bug report', 'target_type': 'TASK',
                'project': self.project.id, 'priority': 'HIGH',
                'assignee': self.teammate.id,
            },
            {
                'id': 'question', 'label': 'Question', 'target_type': 'TICKET',
                'priority': 'LOW',
            },
        ]
        res = self._create_form({'assignee': self.manager.id, 'categories': categories})
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        form = Form.objects.get(pk=res.data['id'])
        self.assertEqual(form.categories[0]['assignee'], self.teammate.id)
        self.assertIsNone(form.categories[1]['assignee'])

        bug = self._submit(form, 'bug', 'Crash on load')
        self.assertEqual(bug.status_code, status.HTTP_201_CREATED, bug.data)
        task = Task.objects.get(pk=bug.data['task_id'])
        self.assertEqual(task.project, self.project)
        self.assertEqual(task.priority, 'HIGH')
        self.assertEqual(task.assigned_to, self.teammate)

        question = self._submit(form, 'question', 'How to reset')
        self.assertEqual(question.status_code, status.HTTP_201_CREATED, question.data)
        ticket = Ticket.objects.get(pk=question.data['ticket_id'])
        self.assertEqual(ticket.assigned_to, self.manager)

    def test_public_form_does_not_expose_assignees(self):
        categories = [{
            'id': 'bug', 'label': 'Bug report', 'target_type': 'TICKET',
            'assignee': self.teammate.id,
        }]
        form = Form.objects.get(pk=self._create_form({
            'assignee': self.teammate.id, 'categories': categories,
        }).data['id'])
        self.client.force_authenticate(user=None)
        res = self.client.get(f'/api/forms/public/{form.public_token}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['categories'], [{'id': 'bug', 'label': 'Bug report'}])
        self.assertNotIn('assignee', res.data)

    def test_assignee_must_be_active_and_in_the_form_company(self):
        res = self._create_form({'assignee': self.outsider.id})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('assignee', res.data)

        res = self._create_form({'assignee': self.inactive.id})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('assignee', res.data)

        res = self._create_form({'assignee': 999999})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('assignee', res.data)

        res = self._create_form({'categories': [{
            'id': 'bug', 'label': 'Bug', 'target_type': 'TICKET',
            'assignee': self.outsider.id,
        }]})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('categories', res.data)
        self.assertFalse(Form.objects.exists())

    def test_pending_submission_keeps_assignee_after_form_changes(self):
        categories = [{
            'id': 'bug', 'label': 'Bug report', 'target_type': 'TASK',
            'project': self.project.id, 'priority': 'HIGH',
            'assignee': self.teammate.id,
        }]
        form = Form.objects.get(pk=self._create_form({
            'requires_approval': True, 'assignee': self.manager.id,
            'categories': categories,
        }).data['id'])
        res = self._submit(form, 'bug', 'Needs review')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        submission = FormSubmission.objects.get(pk=res.data['id'])
        self.assertEqual(submission.route['assignee'], self.teammate.id)

        self.client.force_authenticate(self.owner)
        changed = self.client.patch(f'/api/forms/forms/{form.id}/', {
            'assignee': self.manager.id,
            'categories': [{
                'id': 'bug', 'label': 'Bug report', 'target_type': 'TASK',
                'project': self.project.id, 'priority': 'HIGH',
                'assignee': self.manager.id,
            }],
        }, format='json')
        self.assertEqual(changed.status_code, status.HTTP_200_OK, changed.data)
        self.assertEqual(changed.data['assignee'], self.manager.id)

        self.client.force_authenticate(self.manager)
        approved = self.client.post(
            f"/api/forms/submissions/{res.data['id']}/approve/", {}, format='json',
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK, approved.data)
        task = Task.objects.get()
        self.assertEqual(task.assigned_to, self.teammate)

    def test_inactive_assignee_is_not_applied_at_delivery(self):
        form = Form.objects.get(pk=self._create_form({
            'requires_approval': True, 'assignee': self.teammate.id,
        }).data['id'])
        res = self._submit(form, title='Review after leave')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        self.teammate.is_active = False
        self.teammate.save(update_fields=['is_active'])
        self.client.force_authenticate(self.manager)
        approved = self.client.post(
            f"/api/forms/submissions/{res.data['id']}/approve/", {}, format='json',
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK, approved.data)
        self.assertIsNone(Task.objects.get().assigned_to)
