from django.core.cache import cache
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectStatus, Task
from tickets.models import Ticket
from users.models import Enterprise, User
from .models import Form, FormSubmission


class FormCategoryRoutingTests(APITestCase):
    def setUp(self):
        self.org = Enterprise.objects.create(name='Category Forms', domain='formcategory.test')
        self.other_org = Enterprise.objects.create(name='Other Category Forms', domain='othercategory.test')
        self.owner = User.objects.create_user(
            username='category_owner', email='owner@formcategory.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org,
        )
        self.manager = User.objects.create_user(
            username='category_manager', email='manager@formcategory.test',
            password='Password123!', role='MANAGER', enterprise=self.org,
        )
        self.outsider = User.objects.create_user(
            username='category_outsider', email='out@othercategory.test',
            password='Password123!', role='ADMIN', enterprise=self.other_org,
        )
        self.project = Project.objects.create(
            name='Support Tasks', key='SUP', created_by=self.owner,
        )
        self.project.members.add(self.owner, self.manager)
        ProjectStatus.objects.create(
            project=self.project, name='Triage', order=0, category='TODO',
        )
        self.other_project = Project.objects.create(
            name='Other Company Tasks', key='OTH', created_by=self.outsider,
        )
        cache.clear()
        self.fields = [
            {'id': 'field_1', 'label': 'Title', 'type': 'text', 'required': True},
            {'id': 'field_2', 'label': 'Details', 'type': 'textarea', 'required': False},
        ]
        self.categories = [
            {
                'id': 'bug', 'label': 'Bug report', 'target_type': 'TASK',
                'project': self.project.id, 'priority': 'HIGH',
            },
            {
                'id': 'question', 'label': 'Question', 'target_type': 'TICKET',
                'project': self.project.id, 'priority': 'LOW',
            },
        ]

    def tearDown(self):
        cache.clear()

    def _create_form(self, requires_approval=False, categories=None):
        self.client.force_authenticate(self.owner)
        res = self.client.post('/api/forms/forms/', {
            'name': 'Request desk',
            'target_type': 'TICKET',
            'priority': 'CRITICAL',
            'requires_approval': requires_approval,
            'categories': self.categories if categories is None else categories,
            'fields': self.fields,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        return Form.objects.get(pk=res.data['id'])

    def _submit(self, form, category=None, title='Request title'):
        self.client.force_authenticate(user=None)
        payload = {'data': {'field_1': title, 'field_2': 'More detail'}}
        if category is not None:
            payload['category'] = category
        return self.client.post(
            f'/api/forms/public/{form.public_token}/', payload, format='json',
        )

    def test_category_routes_each_submission_to_its_target(self):
        form = self._create_form()
        task_category = form.categories[0]
        ticket_category = form.categories[1]
        self.assertEqual(task_category['project'], self.project.id)
        self.assertEqual(task_category['priority'], 'HIGH')
        self.assertIsNone(ticket_category['project'])
        self.assertEqual(ticket_category['priority'], 'LOW')

        self.client.force_authenticate(user=None)
        public = self.client.get(f'/api/forms/public/{form.public_token}/')
        self.assertEqual(public.data['categories'], [
            {'id': 'bug', 'label': 'Bug report'},
            {'id': 'question', 'label': 'Question'},
        ])

        task_res = self._submit(form, 'bug', 'Fix the login')
        self.assertEqual(task_res.status_code, status.HTTP_201_CREATED, task_res.data)
        self.assertEqual(task_res.data['kind'], 'TASK')
        task = Task.objects.get(pk=task_res.data['task_id'])
        self.assertEqual(task.project, self.project)
        self.assertEqual(task.priority, 'HIGH')
        self.assertEqual(task.title, 'Fix the login')
        self.assertEqual(FormSubmission.objects.get(pk=task_res.data['id']).category, 'Bug report')

        ticket_res = self._submit(form, 'question', 'How do I reset my password?')
        self.assertEqual(ticket_res.status_code, status.HTTP_201_CREATED, ticket_res.data)
        self.assertEqual(ticket_res.data['kind'], 'TICKET')
        ticket = Ticket.objects.get(pk=ticket_res.data['ticket_id'])
        self.assertEqual(ticket.priority, 'LOW')
        self.assertEqual(FormSubmission.objects.get(pk=ticket_res.data['id']).category, 'Question')

    def test_category_form_requires_a_known_category(self):
        form = self._create_form()

        missing = self._submit(form)
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('category', missing.data)

        unknown = self._submit(form, 'not-a-category')
        self.assertEqual(unknown.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('category', unknown.data)
        self.assertFalse(Task.objects.exists())
        self.assertFalse(Ticket.objects.exists())
        self.assertFalse(FormSubmission.objects.exists())

    def test_category_validation_checks_labels_projects_and_priorities(self):
        self.client.force_authenticate(self.owner)

        duplicate = self.client.post('/api/forms/forms/', {
            'name': 'Duplicate labels', 'target_type': 'TICKET', 'fields': self.fields,
            'categories': [
                {'id': 'one', 'label': 'Bug', 'target_type': 'TICKET'},
                {'id': 'two', 'label': 'bug', 'target_type': 'TICKET'},
            ],
        }, format='json')
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('categories', duplicate.data)

        no_project = self.client.post('/api/forms/forms/', {
            'name': 'Missing project', 'target_type': 'TICKET', 'fields': self.fields,
            'categories': [{'id': 'task', 'label': 'Task', 'target_type': 'TASK'}],
        }, format='json')
        self.assertEqual(no_project.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('categories', no_project.data)

        foreign_project = self.client.post('/api/forms/forms/', {
            'name': 'Foreign project', 'target_type': 'TICKET', 'fields': self.fields,
            'categories': [{
                'id': 'task', 'label': 'Task', 'target_type': 'TASK',
                'project': self.other_project.id,
            }],
        }, format='json')
        self.assertEqual(foreign_project.status_code, status.HTTP_403_FORBIDDEN)

        bad_priority = self.client.post('/api/forms/forms/', {
            'name': 'Bad priority', 'target_type': 'TICKET', 'fields': self.fields,
            'categories': [{
                'id': 'ticket', 'label': 'Ticket', 'target_type': 'TICKET',
                'priority': 'URGENT',
            }],
        }, format='json')
        self.assertEqual(bad_priority.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('categories', bad_priority.data)

    def test_pending_category_submission_keeps_route_after_approval(self):
        form = self._create_form(requires_approval=True)
        res = self._submit(form, 'bug', 'Needs review')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['status'], 'PENDING')
        submission = FormSubmission.objects.get(pk=res.data['id'])
        self.assertEqual(submission.route, {
            'target_type': 'TASK',
            'project': self.project.id,
            'priority': 'HIGH',
            'assignee': None,
        })
        self.assertFalse(Task.objects.exists())

        self.client.force_authenticate(self.manager)
        approved = self.client.post(
            f"/api/forms/submissions/{res.data['id']}/approve/", {}, format='json',
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK, approved.data)
        task = Task.objects.get()
        self.assertEqual(task.project, self.project)
        self.assertEqual(task.priority, 'HIGH')
        self.assertEqual(task.title, 'Needs review')

    def test_pending_submission_keeps_route_when_form_changes(self):
        form = self._create_form(requires_approval=True)
        res = self._submit(form, 'bug', 'Keep my route')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['status'], 'PENDING')

        self.client.force_authenticate(self.owner)
        changed = self.client.patch(f'/api/forms/forms/{form.id}/', {
            'target_type': 'TICKET',
            'priority': 'LOW',
            'categories': [],
        }, format='json')
        self.assertEqual(changed.status_code, status.HTTP_200_OK, changed.data)

        self.client.force_authenticate(self.manager)
        approved = self.client.post(
            f"/api/forms/submissions/{res.data['id']}/approve/", {}, format='json',
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK, approved.data)
        task = Task.objects.get()
        self.assertEqual(task.project, self.project)
        self.assertEqual(task.priority, 'HIGH')
        self.assertEqual(task.title, 'Keep my route')
        self.assertFalse(Ticket.objects.exists())
