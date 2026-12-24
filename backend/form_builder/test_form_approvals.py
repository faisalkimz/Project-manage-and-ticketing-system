from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, Task
from tickets.models import Ticket
from users.models import Enterprise, User
from .models import Form, FormSubmission


class FormSubmissionApprovalTests(APITestCase):
    def setUp(self):
        self.org = Enterprise.objects.create(name='Approval Forms', domain='formapproval.test')
        self.other_org = Enterprise.objects.create(name='Other Forms', domain='otherformapproval.test')
        self.owner = User.objects.create_user(
            username='form_owner', email='owner@formapproval.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org,
        )
        self.manager = User.objects.create_user(
            username='form_manager', email='manager@formapproval.test',
            password='Password123!', role='MANAGER', enterprise=self.org,
        )
        self.peer = User.objects.create_user(
            username='form_peer', email='peer@formapproval.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org,
        )
        self.outsider = User.objects.create_user(
            username='form_outsider', email='out@otherformapproval.test',
            password='Password123!', role='ADMIN', enterprise=self.other_org,
        )
        self.project = Project.objects.create(
            name='Approval Intake', key='APF', created_by=self.owner,
        )
        self.project.members.add(self.owner)
        self.fields = [
            {'id': 'field_1', 'label': 'Title', 'type': 'text', 'required': True},
            {'id': 'field_2', 'label': 'Details', 'type': 'textarea', 'required': False},
        ]

    def _create_form(self, requires_approval=True, target_type='TASK'):
        self.client.force_authenticate(self.owner)
        payload = {
            'name': 'Reviewed intake',
            'target_type': target_type,
            'priority': 'HIGH',
            'requires_approval': requires_approval,
            'fields': self.fields,
        }
        if target_type == 'TASK':
            payload['project'] = self.project.id
        res = self.client.post('/api/forms/forms/', payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['requires_approval'], requires_approval)
        return Form.objects.get(pk=res.data['id'])

    def _submit(self, form, title='Reported issue'):
        self.client.force_authenticate(user=None)
        return self.client.post(
            f'/api/forms/public/{form.public_token}/',
            {'data': {'field_1': title, 'field_2': 'More detail'}},
            format='json',
        )

    def test_pending_submission_waits_for_approval_then_creates_task(self):
        form = self._create_form()
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(f'/api/forms/public/{form.public_token}/').data['requires_approval'],
            True,
        )

        res = self._submit(form)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['status'], 'PENDING')
        self.assertNotIn('task_id', res.data)
        submission = FormSubmission.objects.get(pk=res.data['id'])
        self.assertEqual(submission.status, 'PENDING')
        self.assertFalse(Task.objects.exists())

        self.client.force_authenticate(self.manager)
        listed = self.client.get('/api/forms/submissions/?status=PENDING')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [submission.id])
        self.assertTrue(listed.data[0]['can_decide'])

        approved = self.client.post(
            f'/api/forms/submissions/{submission.id}/approve/',
            {'note': 'Approved for the board'}, format='json',
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK, approved.data)
        self.assertEqual(approved.data['status'], 'APPROVED')
        self.assertEqual(approved.data['decision_note'], 'Approved for the board')
        task = Task.objects.get()
        self.assertEqual(task.title, 'Reported issue')
        self.assertEqual(task.project, self.project)
        self.assertEqual(task.priority, 'HIGH')
        submission.refresh_from_db()
        self.assertEqual(submission.task, task)
        self.assertEqual(submission.decided_by, self.manager)

        again = self.client.post(
            f'/api/forms/submissions/{submission.id}/approve/', {}, format='json',
        )
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

    def test_rejected_submission_creates_no_work_item(self):
        form = self._create_form(target_type='TICKET')
        res = self._submit(form)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        submission = FormSubmission.objects.get(pk=res.data['id'])

        # The form owner can decide a guest submission in their company.
        self.client.force_authenticate(self.owner)
        rejected = self.client.post(
            f'/api/forms/submissions/{submission.id}/reject/',
            {'note': 'Duplicate request'}, format='json',
        )
        self.assertEqual(rejected.status_code, status.HTTP_200_OK, rejected.data)
        self.assertEqual(rejected.data['status'], 'REJECTED')
        self.assertEqual(rejected.data['decided_by_username'], self.owner.username)
        self.assertFalse(Ticket.objects.exists())
        self.assertEqual(FormSubmission.objects.get(pk=submission.id).status, 'REJECTED')

    def test_submitter_cannot_decide_own_submission(self):
        form = self._create_form()
        self.client.force_authenticate(self.owner)
        res = self.client.post(
            f'/api/forms/public/{form.public_token}/',
            {'data': {'field_1': 'My own task'}}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        submission = FormSubmission.objects.get(pk=res.data['id'])
        self.assertEqual(submission.submitted_by, self.owner)

        own = self.client.post(
            f'/api/forms/submissions/{submission.id}/approve/', {}, format='json',
        )
        self.assertEqual(own.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Task.objects.exists())

        self.client.force_authenticate(self.manager)
        ok = self.client.post(
            f'/api/forms/submissions/{submission.id}/approve/', {}, format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK, ok.data)
        self.assertEqual(Task.objects.count(), 1)

    def test_company_isolation_and_peer_access(self):
        form = self._create_form()
        res = self._submit(form)
        submission_id = res.data['id']

        self.client.force_authenticate(self.peer)
        self.assertEqual(self.client.get('/api/forms/submissions/').data, [])
        self.assertEqual(
            self.client.post(
                f'/api/forms/submissions/{submission_id}/approve/', {}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get('/api/forms/submissions/').data, [])
        self.assertEqual(
            self.client.post(
                f'/api/forms/submissions/{submission_id}/reject/', {}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Forms without the approval step still create work at once.
        plain = self._create_form(requires_approval=False)
        self.client.force_authenticate(user=None)
        plain_res = self._submit(plain, title='Immediate task')
        self.assertEqual(plain_res.status_code, status.HTTP_201_CREATED, plain_res.data)
        self.assertEqual(plain_res.data['status'], 'APPROVED')
        self.assertIn('task_id', plain_res.data)
        self.assertEqual(Task.objects.count(), 1)
