import importlib
from datetime import date, timedelta

from django.apps import apps as django_apps
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework import status
from activity.models import AuditLog
from users.models import User, Enterprise
from .models import (
    ApprovalRequest, Deliverable, Milestone, Portfolio, Program, Project, ProjectCategory,
    ProjectGoal, ProjectMember, ProjectRisk, ProjectPhase, ProjectStatus, Release,
    Sprint, SprintCapacity, SprintRetrospective, Tag, Task, TaskChecklistItem, TaskTemplate,
)


class ProjectCreatorRoleTests(APITestCase):
    """Employees may start a project; guests stay read-only."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='RoleOrg', domain='role.org')
        self.employee = User.objects.create_user(
            username='creator_employee', email='employee@role.org', password='Password123!',
            role='EMPLOYEE', enterprise=self.enterprise,
        )
        self.guest = User.objects.create_user(
            username='creator_guest', email='guest@role.org', password='Password123!',
            role='GUEST', enterprise=self.enterprise,
        )

    def test_employee_can_create_a_project_and_joins_it(self):
        self.client.force_authenticate(user=self.employee)
        res = self.client.post(
            '/api/projects/projects/', {'name': 'Employee Project'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        project = Project.objects.get(pk=res.data['id'])
        self.assertEqual(project.created_by, self.employee)
        self.assertTrue(project.members.filter(pk=self.employee.pk).exists())

    def test_guest_cannot_create_a_project(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.post(
            '/api/projects/projects/', {'name': 'Guest Project'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Project.objects.filter(name='Guest Project').exists())


class ProjectRiskAndBudgetTests(APITestCase):
    """A project stores budget fields and a risk register managed by project writers."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Risk Co', domain='risk.test')
        self.other_enterprise = Enterprise.objects.create(name='Other Risk Co', domain='other-risk.test')
        self.owner = User.objects.create_user(
            username='risk_owner', email='owner@risk.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.viewer = User.objects.create_user(
            username='risk_viewer', email='viewer@risk.test', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='risk_outsider', email='outsider@other-risk.test', password='Password123!',
            role='ADMIN', enterprise=self.other_enterprise,
        )
        self.project = Project.objects.create(
            name='Risk Board', key='RISK', created_by=self.owner,
        )
        self.project.members.add(self.owner, self.viewer)
        ProjectMember.objects.create(project=self.project, user=self.viewer, role='VIEWER')
        self.client.force_authenticate(user=self.owner)

    def test_project_budget_fields_are_saved_and_negative_values_are_refused(self):
        res = self.client.patch(
            f'/api/projects/projects/{self.project.id}/',
            {'budget': '25000.00', 'budget_currency': 'EUR', 'actual_cost': '12000.50'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.project.refresh_from_db()
        self.assertEqual(str(self.project.budget), '25000.00')
        self.assertEqual(self.project.budget_currency, 'EUR')
        self.assertEqual(str(self.project.actual_cost), '12000.50')

        bad = self.client.patch(
            f'/api/projects/projects/{self.project.id}/', {'budget': '-5'}, format='json',
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('budget', bad.data)

    def test_actual_cost_comes_from_billable_time_entries(self):
        res = self.client.patch(
            f'/api/projects/projects/{self.project.id}/',
            {'hourly_rate': '50.00', 'budget': '1000.00'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        from timetracking.models import TimeEntry

        TimeEntry.objects.create(
            project=self.project, user=self.owner, duration_minutes=120, is_billable=True,
        )
        TimeEntry.objects.create(
            project=self.project, user=self.owner, duration_minutes=60, is_billable=False,
        )
        TimeEntry.objects.create(
            project=self.project, user=self.owner, duration_minutes=60,
            is_billable=True, approval_status='REJECTED',
        )
        TimeEntry.objects.create(
            project=self.project, user=self.owner, duration_minutes=30,
            is_billable=True, hourly_rate='80.00',
        )

        res = self.client.get(f'/api/projects/projects/{self.project.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        # 2h at 50 plus 0.5h at the entry rate 80 = 140.
        self.assertEqual(res.data['time_cost'], '140.00')
        self.assertEqual(res.data['total_actual_cost'], '140.00')

    def test_negative_hourly_rate_is_refused(self):
        res = self.client.patch(
            f'/api/projects/projects/{self.project.id}/',
            {'hourly_rate': '-1'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('hourly_rate', res.data)

        res = self.client.post('/api/timetracking/entries/', {
            'project': self.project.id, 'duration_minutes': 60, 'hourly_rate': '-1',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('hourly_rate', res.data)

    def test_risk_is_created_with_a_score_and_listed_by_project(self):
        res = self.client.post('/api/projects/risks/', {
            'project': self.project.id,
            'title': 'Vendor delay',
            'probability': 4,
            'impact': 5,
            'owner': self.owner.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['score'], 20)
        self.assertEqual(res.data['status'], 'OPEN')
        self.assertEqual(res.data['owner_details']['username'], 'risk_owner')
        risk = ProjectRisk.objects.get(pk=res.data['id'])
        self.assertEqual(risk.created_by, self.owner)

        listed = self.client.get(f'/api/projects/risks/?project_id={self.project.id}')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [risk.id])

    def test_risk_probability_and_impact_must_be_between_one_and_five(self):
        res = self.client.post('/api/projects/risks/', {
            'project': self.project.id, 'title': 'Bad risk', 'probability': 6,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('probability', res.data)

        res = self.client.post('/api/projects/risks/', {
            'project': self.project.id, 'title': 'Bad risk', 'impact': 0,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('impact', res.data)

    def test_project_viewer_can_read_risks_but_not_change_them(self):
        risk = ProjectRisk.objects.create(
            project=self.project, title='Read only risk', created_by=self.owner,
        )
        self.client.force_authenticate(user=self.viewer)
        self.assertEqual(
            self.client.get(f'/api/projects/risks/?project_id={self.project.id}').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.patch(f'/api/projects/risks/{risk.id}/', {'status': 'CLOSED'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/projects/risks/', {
                'project': self.project.id, 'title': 'Viewer risk',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(f'/api/projects/risks/{risk.id}/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_other_company_cannot_see_or_change_a_risk(self):
        risk = ProjectRisk.objects.create(
            project=self.project, title='Private risk', created_by=self.owner,
        )
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.get(f'/api/projects/risks/?project_id={self.project.id}').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(self.client.get('/api/projects/risks/').data, [])
        self.assertEqual(
            self.client.patch(f'/api/projects/risks/{risk.id}/', {'title': 'Hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/projects/risks/{risk.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )


class MyTasksEndpointTests(APITestCase):
    """My Tasks returns real assigned work, and never crosses company or project access."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='My Tasks Org A', domain='mytasks-a.test')
        self.org_b = Enterprise.objects.create(name='My Tasks Org B', domain='mytasks-b.test')
        self.alice = User.objects.create_user(
            username='mytasks_alice', email='alice@mytasks-a.test', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.bob = User.objects.create_user(
            username='mytasks_bob', email='bob@mytasks-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='mytasks_outsider', email='outsider@mytasks-b.test', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.project_a = Project.objects.create(
            name='Private Alpha', key='MYA', created_by=self.alice, visibility='PRIVATE',
        )
        self.project_a.members.add(self.alice)
        self.project_b = Project.objects.create(
            name='Other Beta', key='MYB', created_by=self.outsider, visibility='PRIVATE',
        )
        self.project_b.members.add(self.outsider)
        self.url = '/api/projects/tasks/my-tasks/'

    def test_returns_only_tasks_assigned_to_the_caller_and_hides_archived(self):
        own = Task.objects.create(
            project=self.project_a, title='Own task', assigned_to=self.alice,
            due_date=timezone.now() + timedelta(days=1),
        )
        multi = Task.objects.create(project=self.project_a, title='Shared task')
        multi.assignees.add(self.alice)
        done = Task.objects.create(
            project=self.project_a, title='Done task', assigned_to=self.alice, status='DONE',
        )
        other_user_task = Task.objects.create(
            project=self.project_a, title='Other user task', assigned_to=self.bob,
        )
        Task.objects.create(project=self.project_a, title='Unassigned task')
        archived = Task.objects.create(
            project=self.project_a, title='Archived task', assigned_to=self.alice, is_archived=True,
        )

        self.client.force_authenticate(user=self.alice)
        res = self.client.get(self.url)

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [row['id'] for row in res.data]
        self.assertIn(own.id, ids)
        self.assertIn(multi.id, ids)
        self.assertIn(done.id, ids)
        self.assertNotIn(archived.id, ids)
        self.assertNotIn(other_user_task.id, ids)
        done_row = next(row for row in res.data if row['id'] == done.id)
        self.assertEqual(done_row['status_category'], 'DONE')

    def test_other_company_task_is_hidden_even_if_it_names_the_caller(self):
        foreign_task = Task.objects.create(
            project=self.project_a, title='Foreign assigned task', assigned_to=self.outsider,
        )
        own_task = Task.objects.create(
            project=self.project_b, title='Own company task', assigned_to=self.outsider,
        )

        self.client.force_authenticate(user=self.outsider)
        res = self.client.get(self.url)

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in res.data], [own_task.id])
        filtered = self.client.get(f'{self.url}?project_id={self.project_a.id}')
        self.assertEqual(filtered.status_code, status.HTTP_200_OK)
        self.assertEqual(filtered.data, [])
        self.assertEqual(
            self.client.get(f'/api/projects/tasks/{foreign_task.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_same_company_user_without_project_access_does_not_see_assigned_task(self):
        task = Task.objects.create(
            project=self.project_a, title='Private assigned task', assigned_to=self.bob,
        )
        self.client.force_authenticate(user=self.bob)

        self.assertEqual(self.client.get(self.url).data, [])

        self.project_a.members.add(self.bob)
        self.assertEqual(
            [row['id'] for row in self.client.get(self.url).data], [task.id],
        )

        self.project_a.members.remove(self.bob)
        self.assertEqual(self.client.get(self.url).data, [])

    def test_search_and_authentication_are_enforced(self):
        Task.objects.create(project=self.project_a, title='Fix login', assigned_to=self.alice)
        Task.objects.create(project=self.project_a, title='Write notes', assigned_to=self.alice)
        self.client.force_authenticate(user=self.alice)

        res = self.client.get(f'{self.url}?search=login')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['title'] for row in res.data], ['Fix login'])

        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_401_UNAUTHORIZED)


class ApprovalWorkflowTests(APITestCase):
    """Project and task approvals use real requests, manager decisions and company scope."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Approval Org A', domain='approval-a.test')
        self.org_b = Enterprise.objects.create(name='Approval Org B', domain='approval-b.test')
        self.owner = User.objects.create_user(
            username='approval_owner', email='owner@approval-a.test', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.manager = User.objects.create_user(
            username='approval_manager', email='manager@approval-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.member = User.objects.create_user(
            username='approval_member', email='member@approval-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.viewer = User.objects.create_user(
            username='approval_viewer', email='viewer@approval-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.stranger = User.objects.create_user(
            username='approval_stranger', email='stranger@approval-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='approval_outsider', email='outsider@approval-b.test', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.project = Project.objects.create(
            name='Approval Project', key='APRV', created_by=self.owner, visibility='PRIVATE',
        )
        self.project.members.add(
            self.owner, self.manager, self.member, self.viewer,
        )
        ProjectMember.objects.create(project=self.project, user=self.manager, role='MANAGER')
        ProjectMember.objects.create(project=self.project, user=self.member, role='MEMBER')
        ProjectMember.objects.create(project=self.project, user=self.viewer, role='VIEWER')
        self.task = Task.objects.create(project=self.project, title='Release the build')
        self.other_project = Project.objects.create(
            name='Outsider Board', key='OTHR', created_by=self.outsider,
        )
        self.other_project.members.add(self.outsider)
        self.second_project = Project.objects.create(
            name='Second Approval Project', key='APR2', created_by=self.owner,
        )
        self.second_task = Task.objects.create(
            project=self.second_project, title='Task in another project',
        )
        self.url = '/api/projects/approvals/'

    def _create(self, user, **payload):
        self.client.force_authenticate(user=user)
        data = {'project': self.project.id, 'title': 'Approve release'}
        data.update(payload)
        return self.client.post(self.url, data, format='json')

    def test_member_can_request_project_and_task_approval(self):
        res = self._create(self.member, note='Plan is ready')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['kind'], 'PROJECT')
        self.assertEqual(res.data['status'], 'PENDING')
        self.assertEqual(res.data['requested_by'], self.member.id)
        self.assertEqual(res.data['project_name'], 'Approval Project')
        self.assertTrue(res.data['can_cancel'])
        self.assertFalse(res.data['can_decide'])
        self.assertIsNone(res.data['task_title'])

        task_res = self._create(
            self.member, task=self.task.id, title='Approve the task release',
        )
        self.assertEqual(task_res.status_code, status.HTTP_201_CREATED, task_res.data)
        self.assertEqual(task_res.data['kind'], 'TASK')
        self.assertEqual(task_res.data['task_title'], self.task.title)
        self.assertEqual(task_res.data['task_key'], self.task.key)

    def test_member_cannot_decide_and_manager_can_approve(self):
        created = self._create(self.member)
        approval_id = created.data['id']

        self.client.force_authenticate(user=self.member)
        self.assertEqual(
            self.client.post(f'{self.url}{approval_id}/approve/', {}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.manager)
        res = self.client.post(
            f'{self.url}{approval_id}/approve/', {'note': 'Looks good'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['status'], 'APPROVED')
        self.assertEqual(res.data['decided_by'], self.manager.id)
        self.assertEqual(res.data['decision_note'], 'Looks good')
        self.assertIsNotNone(res.data['decided_at'])
        self.assertFalse(res.data['can_decide'])
        self.assertTrue(
            AuditLog.objects.filter(action='APPROVE_REQUEST', object_id=approval_id).exists()
        )

        again = self.client.post(f'{self.url}{approval_id}/reject/', {}, format='json')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(ApprovalRequest.objects.get(pk=approval_id).status, 'APPROVED')

    def test_requester_cannot_approve_their_own_request(self):
        created = self._create(self.manager, title='My own request')
        approval_id = created.data['id']
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)

        self.client.force_authenticate(user=self.manager)
        self.assertEqual(
            self.client.post(f'{self.url}{approval_id}/approve/', {}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.owner)
        res = self.client.post(f'{self.url}{approval_id}/approve/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

    def test_reject_and_cancel_keep_a_decision_history(self):
        created = self._create(self.member, title='Reject me')
        approval_id = created.data['id']
        self.client.force_authenticate(user=self.manager)
        rejected = self.client.post(
            f'{self.url}{approval_id}/reject/', {'note': 'Missing budget'}, format='json',
        )
        self.assertEqual(rejected.status_code, status.HTTP_200_OK, rejected.data)
        self.assertEqual(rejected.data['status'], 'REJECTED')
        self.assertEqual(rejected.data['decision_note'], 'Missing budget')
        self.assertTrue(
            AuditLog.objects.filter(action='REJECT_REQUEST', object_id=approval_id).exists()
        )

        second = self._create(self.member, title='Cancel me')
        second_id = second.data['id']
        self.client.force_authenticate(user=self.manager)
        self.assertEqual(
            self.client.post(f'{self.url}{second_id}/cancel/', {}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.member)
        cancelled = self.client.post(f'{self.url}{second_id}/cancel/', {}, format='json')
        self.assertEqual(cancelled.status_code, status.HTTP_200_OK, cancelled.data)
        self.assertEqual(cancelled.data['status'], 'CANCELLED')
        self.assertEqual(
            self.client.post(f'{self.url}{second_id}/cancel/', {}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_duplicate_pending_and_wrong_task_are_refused(self):
        first = self._create(self.member, task=self.task.id)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        again = self._create(self.member, task=self.task.id)
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

        mismatch = self._create(self.member, task=self.second_task.id)
        self.assertEqual(mismatch.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('task', mismatch.data)

    def test_viewer_stranger_and_guest_cannot_request(self):
        self.assertEqual(self._create(self.viewer).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self._create(self.stranger).status_code, status.HTTP_403_FORBIDDEN)

        guest = User.objects.create_user(
            username='approval_guest', email='guest@approval-a.test', password='Password123!',
            role='GUEST', enterprise=self.org_a,
        )
        self.project.members.add(guest)
        ProjectMember.objects.create(project=self.project, user=guest, role='MEMBER')
        self.assertEqual(self._create(guest).status_code, status.HTTP_403_FORBIDDEN)

    def test_other_company_cannot_read_or_change_an_approval(self):
        created = self._create(
            self.member, task=self.task.id, title='Company A private approval',
        )
        approval_id = created.data['id']
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)

        self.client.force_authenticate(user=self.outsider)
        listed = self.client.get(self.url)
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data, [])
        filtered = self.client.get(f'{self.url}?project_id={self.project.id}')
        self.assertEqual(filtered.data, [])
        detail = f'{self.url}{approval_id}/'
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.post(f'{detail}approve/', {}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(f'{detail}cancel/', {}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # A project-level request has no duplicate clash, so access is checked.
        create_foreign = self.client.post(self.url, {
            'project': self.project.id, 'title': 'Foreign request',
        }, format='json')
        self.assertEqual(create_foreign.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(
            ApprovalRequest.objects.filter(title='Foreign request').exists()
        )

    def test_direct_change_or_delete_is_not_allowed(self):
        created = self._create(self.member)
        approval_id = created.data['id']
        self.client.force_authenticate(user=self.owner)
        detail = f'{self.url}{approval_id}/'
        self.assertEqual(
            self.client.patch(detail, {'status': 'APPROVED'}, format='json').status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            self.client.delete(detail).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(ApprovalRequest.objects.get(pk=approval_id).status, 'PENDING')


class TaskKeyReuseTests(APITestCase):
    """A deleted project key stays reserved, so old task keys are not reused."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Key Co', domain='key.test')
        self.owner = User.objects.create_user(
            username='key_owner', email='owner@key.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.client.force_authenticate(user=self.owner)

    def test_a_new_project_does_not_reuse_the_key_of_a_deleted_project(self):
        old_project = Project.objects.create(name='Collide Test', created_by=self.owner)
        old_key = old_project.key
        old_task = Task.objects.create(project=old_project, title='Old task')

        res = self.client.delete(f'/api/projects/projects/{old_project.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        # Deleting a project hides it and its tasks, but keeps them for restore.
        self.assertFalse(Project.objects.filter(pk=old_project.pk).exists())
        self.assertTrue(Project.all_objects.filter(pk=old_project.pk).exists())
        self.assertTrue(Task.all_objects.filter(pk=old_task.pk).exists())
        listed = self.client.get('/api/projects/tasks/')
        self.assertNotIn(old_task.id, [row['id'] for row in listed.data])

        res = self.client.post(
            '/api/projects/projects/', {'name': 'Collide Test'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        new_project = Project.objects.get(pk=res.data['id'])
        self.assertNotEqual(new_project.key, old_key)

        res = self.client.post('/api/projects/tasks/', {
            'project': new_project.id, 'title': 'New task',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertNotEqual(res.data['key'], old_task.key)

    def test_a_deleted_project_key_cannot_be_given_again(self):
        project = Project.objects.create(
            name='Collide Test', key='OLDP', created_by=self.owner,
        )
        project.delete()

        res = self.client.post('/api/projects/projects/', {
            'name': 'Another Name', 'key': 'OLDP',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('key', res.data)


class ProjectAndTaskApiTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='TestOrg', domain='testorg.com')
        self.user = User.objects.create_user(
            username='pm_user', email='pm@testorg.com', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.client.force_authenticate(user=self.user)
        self.proj_a = Project.objects.create(name='Alpha Project', key='ALP', created_by=self.user)
        self.proj_b = Project.objects.create(name='Beta Project', key='BET', created_by=self.user, parent_project=self.proj_a)

    def test_visibility_watch_dependency_and_subprojects(self):
        vis_res = self.client.patch(f'/api/projects/projects/{self.proj_a.id}/set_visibility/', {'visibility': 'PUBLIC'}, format='json')
        self.assertEqual(vis_res.status_code, status.HTTP_200_OK)
        self.proj_a.refresh_from_db()
        self.assertEqual(self.proj_a.visibility, 'PUBLIC')

        watch_res = self.client.post(f'/api/projects/projects/{self.proj_a.id}/toggle_watch/')
        self.assertEqual(watch_res.status_code, status.HTTP_200_OK)
        self.assertTrue(watch_res.data['is_watching'])

        dep_res = self.client.post(f'/api/projects/projects/{self.proj_a.id}/toggle_dependency/', {'target_id': self.proj_b.id, 'action': 'add'}, format='json')
        self.assertEqual(dep_res.status_code, status.HTTP_200_OK)
        self.assertTrue(self.proj_a.dependencies.filter(id=self.proj_b.id).exists())

        sub_res = self.client.get(f'/api/projects/projects/{self.proj_a.id}/subprojects/')
        self.assertEqual(sub_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sub_res.data), 1)
        self.assertEqual(sub_res.data[0]['id'], self.proj_b.id)

    def test_epic_and_task_crud(self):
        epic_res = self.client.post('/api/projects/tasks/', {
            'project': self.proj_a.id,
            'title': 'Platform Migration Epic',
            'issue_type': 'EPIC',
            'priority': 'HIGH',
        }, format='json')
        self.assertEqual(epic_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(epic_res.data['issue_type'], 'EPIC')

        list_res = self.client.get(f'/api/projects/tasks/?project_id={self.proj_a.id}')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 1)


class CustomStatusTests(APITestCase):
    """A project can run its tasks on its own status names."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='StatusOrg', domain='statusorg.com')
        self.user = User.objects.create_user(
            username='status_admin', email='admin@statusorg.com',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.client.force_authenticate(user=self.user)
        self.project = Project.objects.create(
            name='Workflow Board', key='WFB', created_by=self.user,
        )
        self.other_project = Project.objects.create(
            name='Other Board', key='OTB', created_by=self.user,
        )
        self.review = ProjectStatus.objects.create(
            project=self.project, name='QA Review', category='REVIEW', order=1,
        )
        self.shipped = ProjectStatus.objects.create(
            project=self.project, name='Shipped', category='DONE', order=2,
        )
        self.task = Task.objects.create(project=self.project, title='Wire the board')

    def _patch_status(self, task, value):
        return self.client.patch(
            f'/api/projects/tasks/{task.id}/', {'status': value}, format='json',
        )

    def test_task_takes_a_custom_status_of_its_project(self):
        res = self._patch_status(self.task, 'QA Review')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'QA Review')
        self.assertEqual(res.data['status_category'], 'REVIEW')

    def test_the_stored_name_wins_over_a_different_case(self):
        res = self._patch_status(self.task, 'qa review')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'QA Review')

    def test_task_refuses_another_projects_status(self):
        ProjectStatus.objects.create(project=self.other_project, name='Foreign', category='TODO')
        res = self._patch_status(self.task, 'Foreign')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('status', res.data)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'TODO')

    def test_task_refuses_an_unknown_status(self):
        res = self._patch_status(self.task, 'ARCHIVED')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('status', res.data)

    def _bulk_status(self, ids, value):
        return self.client.post('/api/projects/tasks/bulk_operation/', {
            'ids': ids, 'operation': 'update_status', 'value': value,
        }, format='json')

    def test_bulk_update_takes_a_custom_status_of_the_project(self):
        second = Task.objects.create(project=self.project, title='Second task')

        res = self._bulk_status([self.task.id, second.id], 'Shipped')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.task.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(self.task.status, 'Shipped')
        self.assertEqual(second.status, 'Shipped')

    def test_bulk_update_refuses_a_status_the_project_does_not_have(self):
        res = self._bulk_status([self.task.id], 'ARCHIVED')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'TODO')

    def test_bulk_update_refuses_when_one_project_lacks_the_status(self):
        other_task = Task.objects.create(project=self.other_project, title='Other task')

        res = self._bulk_status([self.task.id, other_task.id], 'QA Review')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('error', res.data)
        self.task.refresh_from_db()
        other_task.refresh_from_db()
        self.assertEqual(self.task.status, 'TODO')
        self.assertEqual(other_task.status, 'TODO')

    def test_a_done_column_counts_as_done_in_the_project_stats(self):
        self.task.status = 'Shipped'
        self.task.save()

        res = self.client.get(f'/api/projects/projects/{self.project.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['task_stats']['done'], 1)
        self.assertEqual(res.data['task_stats']['percentage'], 100.0)


class ProjectMembershipTests(APITestCase):
    """Members can be removed, and a project role decides what they may do."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='MemberOrg', domain='memberorg.com')
        self.owner = User.objects.create_user(
            username='member_owner', email='owner@memberorg.com',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.colleague = User.objects.create_user(
            username='member_colleague', email='colleague@memberorg.com',
            password='Password123!', role='MEMBER', enterprise=self.enterprise,
        )
        self.viewer = User.objects.create_user(
            username='member_viewer', email='viewer@memberorg.com',
            password='Password123!', role='MEMBER', enterprise=self.enterprise,
        )
        self.project = Project.objects.create(
            name='Member Board', key='MBR', created_by=self.owner,
        )
        self.project.members.add(self.owner)
        self.task = Task.objects.create(project=self.project, title='First task')
        self.client.force_authenticate(user=self.owner)

    def _add(self, user, role=None):
        data = {'user_id': user.id}
        if role:
            data['role'] = role
        return self.client.post(
            f'/api/projects/projects/{self.project.id}/add_member/', data, format='json',
        )

    def _remove(self, user):
        return self.client.post(
            f'/api/projects/projects/{self.project.id}/remove_member/',
            {'user_id': user.id}, format='json',
        )

    def test_owner_adds_and_removes_a_member(self):
        self.assertEqual(self._add(self.colleague, 'MEMBER').status_code, status.HTTP_200_OK)
        self.assertTrue(self.project.members.filter(pk=self.colleague.pk).exists())

        res = self._remove(self.colleague)
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertFalse(self.project.members.filter(pk=self.colleague.pk).exists())
        self.assertFalse(
            self.project.member_roles.filter(user=self.colleague).exists()
        )

    def test_add_member_saves_the_chosen_role(self):
        res = self._add(self.colleague, 'MANAGER')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['role'], 'MANAGER')

        row = self.project.member_roles.get(user=self.colleague)
        self.assertEqual(row.role, 'MANAGER')

    def test_add_member_without_a_role_uses_member(self):
        res = self._add(self.colleague)
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(self.project.member_roles.get(user=self.colleague).role, 'MEMBER')

    def test_removed_member_loses_access(self):
        self._add(self.colleague, 'MEMBER')
        self._remove(self.colleague)

        self.client.force_authenticate(user=self.colleague)
        self.assertEqual(
            self.client.get(f'/api/projects/projects/{self.project.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_creator_cannot_be_removed(self):
        res = self._remove(self.owner)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(self.project.members.filter(pk=self.owner.pk).exists())

    def test_cannot_add_a_person_with_no_company(self):
        """Two accounts without a company are not in the same workspace."""
        solo = User.objects.create_user(
            username='member_solo', email='solo@own.test',
            password='Password123!', role='ADMIN',
        )
        stranger = User.objects.create_user(
            username='member_stranger', email='stranger@else.test',
            password='Password123!', role='MEMBER',
        )
        project = Project.objects.create(name='Solo board', key='SOLO', created_by=solo)
        project.members.add(solo)
        self.client.force_authenticate(user=solo)

        res = self.client.post(
            f'/api/projects/projects/{project.id}/add_member/',
            {'user_id': stranger.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN, res.data)
        self.assertFalse(project.members.filter(pk=stranger.pk).exists())

    def test_public_project_without_a_team_stays_in_its_workspace(self):
        creator = User.objects.create_user(
            username='public_creator', email='creator@one.test',
            password='Password123!', role='ADMIN',
        )
        stranger = User.objects.create_user(
            username='public_stranger', email='stranger@two.test',
            password='Password123!', role='MEMBER',
        )
        project = Project.objects.create(
            name='Public board', key='PUBL', created_by=creator,
            visibility='PUBLIC',
        )
        project.members.add(creator)

        self.client.force_authenticate(user=stranger)
        self.assertNotIn(
            project.id,
            [row['id'] for row in self.client.get('/api/projects/projects/').data],
        )
        self.assertEqual(
            self.client.get(f'/api/projects/projects/{project.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_plain_member_cannot_change_the_member_list(self):
        self._add(self.colleague, 'MEMBER')
        self.client.force_authenticate(user=self.colleague)

        self.assertEqual(self._remove(self.viewer).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self._add(self.viewer).status_code, status.HTTP_403_FORBIDDEN)

    def test_project_admin_can_manage_the_member_list(self):
        self._add(self.colleague, 'ADMIN')
        self.client.force_authenticate(user=self.colleague)

        self.assertEqual(self._add(self.viewer, 'VIEWER').status_code, status.HTTP_200_OK)
        self.assertEqual(self._remove(self.viewer).status_code, status.HTTP_200_OK)

    def test_set_member_role_changes_what_the_person_may_do(self):
        self._add(self.colleague, 'MEMBER')
        self.client.force_authenticate(user=self.colleague)
        self.assertEqual(
            self.client.post('/api/projects/tasks/', {
                'project': self.project.id, 'title': 'From a member',
            }, format='json').status_code,
            status.HTTP_201_CREATED,
        )

        self.client.force_authenticate(user=self.owner)
        res = self.client.post(
            f'/api/projects/projects/{self.project.id}/set-member-role/',
            {'user_id': self.colleague.id, 'role': 'VIEWER'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

        self.client.force_authenticate(user=self.colleague)
        self.assertEqual(
            self.client.post('/api/projects/tasks/', {
                'project': self.project.id, 'title': 'From a viewer',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_project_detail_exposes_roles_for_the_member_screen(self):
        self._add(self.colleague, 'MANAGER')

        res = self.client.get(f'/api/projects/projects/{self.project.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['my_role'], 'ADMIN')
        roles = {row['user']: row['role'] for row in res.data['member_roles']}
        self.assertEqual(roles[self.colleague.id], 'MANAGER')

    def test_set_member_role_rejects_an_unknown_role(self):
        self._add(self.colleague, 'MEMBER')

        res = self.client.post(
            f'/api/projects/projects/{self.project.id}/set-member-role/',
            {'user_id': self.colleague.id, 'role': 'OWNER'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, res.data)

    def test_set_member_role_keeps_the_creator_as_admin(self):
        res = self.client.post(
            f'/api/projects/projects/{self.project.id}/set-member-role/',
            {'user_id': self.owner.id, 'role': 'VIEWER'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, res.data)

    def test_project_viewer_can_read_but_not_change_tasks(self):
        self.project.members.add(self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role='VIEWER',
        )
        self.client.force_authenticate(user=self.viewer)

        self.assertEqual(
            self.client.get(f'/api/projects/tasks/{self.task.id}/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/projects/tasks/{self.task.id}/', {'title': 'Moved'}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/projects/tasks/bulk_operation/', {
                'ids': [self.task.id], 'operation': 'update_status', 'value': 'DONE',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_project_viewer_is_read_only_in_settings_sprints_and_statuses(self):
        self.project.members.add(self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role='VIEWER',
        )
        sprint = Sprint.objects.create(
            project=self.project, name='Sprint 1',
            start_date=date.today(), end_date=date.today() + timedelta(days=14),
        )
        status_column = ProjectStatus.objects.create(
            project=self.project, name='QA Review', category='REVIEW',
        )
        self.client.force_authenticate(user=self.viewer)
        base = f'/api/projects/projects/{self.project.id}/'

        self.assertEqual(
            self.client.patch(base, {'name': 'Renamed board'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/projects/sprints/', {
                'project': self.project.id, 'name': 'Sprint 2',
                'start_date': str(date.today()),
                'end_date': str(date.today() + timedelta(days=7)),
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(f'/api/projects/sprints/{sprint.id}/start_sprint/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/projects/statuses/', {
                'project': self.project.id, 'name': 'Blocked',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/projects/statuses/{status_column.id}/',
                {'name': 'Blocked'}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Reading the same records still works.
        self.assertEqual(self.client.get(base).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.get(
                f'/api/projects/sprints/?project_id={self.project.id}'
            ).status_code,
            status.HTTP_200_OK,
        )

    def test_project_viewer_is_read_only_in_planning_records(self):
        self.project.members.add(self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role='VIEWER',
        )
        sprint = Sprint.objects.create(
            project=self.project, name='Sprint 1',
            start_date=date.today(), end_date=date.today() + timedelta(days=14),
        )
        milestone = Milestone.objects.create(
            project=self.project, name='M1', due_date=date.today() + timedelta(days=30),
        )
        goal = ProjectGoal.objects.create(project=self.project, title='Ship v1')
        deliverable = Deliverable.objects.create(
            project=self.project, name='Release notes',
        )
        retro = SprintRetrospective.objects.create(
            sprint=sprint, went_well='Pace', could_be_improved='Tests',
            action_items='Add CI',
        )
        capacity = SprintCapacity.objects.create(sprint=sprint, user=self.owner)

        self.client.force_authenticate(user=self.viewer)
        paths = [
            f'/api/projects/milestones/{milestone.id}/',
            f'/api/projects/goals/{goal.id}/',
            f'/api/projects/deliverables/{deliverable.id}/',
            f'/api/projects/retrospectives/{retro.id}/',
            f'/api/projects/capacities/{capacity.id}/',
        ]
        for path in paths:
            with self.subTest(path=path):
                self.assertEqual(
                    self.client.patch(path, {}, format='json').status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        self.assertEqual(
            self.client.post('/api/projects/milestones/', {
                'project': self.project.id, 'name': 'M2',
                'due_date': str(date.today() + timedelta(days=60)),
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/projects/goals/', {
                'project': self.project.id, 'title': 'Ship v2',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/projects/deliverables/', {
                'project': self.project.id, 'name': 'Beta notes',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # The viewer can still read the planning records.
        self.assertEqual(
            self.client.get(f'/api/projects/milestones/?project_id={self.project.id}').status_code,
            status.HTTP_200_OK,
        )

    def test_project_serializer_reports_the_callers_role(self):
        self.project.members.add(self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role='VIEWER',
        )
        self.client.force_authenticate(user=self.viewer)

        res = self.client.get(f'/api/projects/projects/{self.project.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['my_role'], 'VIEWER')
        self.assertEqual(
            [m['role'] for m in res.data['member_roles'] if m['user'] == self.viewer.id],
            ['VIEWER'],
        )


class ProjectObjectAuthorizationTests(APITestCase):
    """Another company's projects, tasks and their relations stay out of reach."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Org A', domain='org-a.com')
        self.org_b = Enterprise.objects.create(name='Org B', domain='org-b.com')
        self.owner = User.objects.create_user(
            username='owner_a', email='owner@org-a.com', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='outsider_b', email='outsider@org-b.com', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.project = Project.objects.create(
            name='Org A Secret', key='SEC', created_by=self.owner,
            visibility='TEAM_ONLY',
        )
        self.project.members.add(self.owner)
        self.task = Task.objects.create(project=self.project, title='Org A secret task')
        self.sprint = Sprint.objects.create(
            project=self.project, name='Sprint 1',
            start_date=date.today(), end_date=date.today() + timedelta(days=14),
        )
        self.milestone = Milestone.objects.create(
            project=self.project, name='M1', due_date=date.today() + timedelta(days=30),
        )
        self.portfolio = Portfolio.objects.create(name='Org A Portfolio', owner=self.owner)
        self.own_project = Project.objects.create(
            name='Org B Board', key='ORGB', created_by=self.outsider,
        )
        self.client.force_authenticate(user=self.outsider)

    def test_other_company_project_is_invisible_and_immutable(self):
        self.assertEqual(
            self.client.get(f'/api/projects/projects/{self.project.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/projects/projects/{self.project.id}/',
                {'name': 'Renamed'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/projects/projects/{self.project.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        listed = self.client.get('/api/projects/projects/')
        self.assertNotIn(self.project.id, [p['id'] for p in listed.data])
        self.project.refresh_from_db()
        self.assertEqual(self.project.name, 'Org A Secret')

    def test_other_company_task_is_invisible_and_immutable(self):
        self.assertEqual(
            self.client.get(f'/api/projects/tasks/{self.task.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/projects/tasks/{self.task.id}/',
                {'title': 'Hijacked'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/projects/tasks/{self.task.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertNotIn(
            self.task.id,
            [t['id'] for t in self.client.get('/api/projects/tasks/').data],
        )
        self.task.refresh_from_db()
        self.assertEqual(self.task.title, 'Org A secret task')

    def test_task_cannot_reference_another_projects_sprint_or_milestone(self):
        create_res = self.client.post('/api/projects/tasks/', {
            'project': self.own_project.id,
            'title': 'Linked task',
            'sprint': self.sprint.id,
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)

        own_task = Task.objects.create(project=self.own_project, title='Own task')
        patch_res = self.client.patch(
            f'/api/projects/tasks/{own_task.id}/',
            {'milestone': self.milestone.id}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)

    def test_project_cannot_point_at_foreign_parent_or_portfolio(self):
        create_res = self.client.post('/api/projects/projects/', {
            'name': 'Nested',
            'parent_project': self.project.id,
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)

        patch_res = self.client.patch(
            f'/api/projects/projects/{self.own_project.id}/',
            {'portfolio': self.portfolio.id}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.get(f'/api/projects/portfolios/{self.portfolio.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_member_of_foreign_project_cannot_be_readded_via_own_projects_tasks(self):
        own_task = Task.objects.create(project=self.own_project, title='Own task')
        res = self.client.post('/api/projects/checklists/', {
            'task': self.task.id, 'text': 'injected',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        item = self.client.post('/api/projects/checklists/', {
            'task': own_task.id, 'text': 'mine',
        }, format='json')
        self.assertEqual(item.status_code, status.HTTP_201_CREATED)
        move = self.client.patch(
            f"/api/projects/checklists/{item.data['id']}/",
            {'task': self.task.id}, format='json',
        )
        self.assertEqual(move.status_code, status.HTTP_403_FORBIDDEN)


class TaxonomyEnterpriseScopeTests(APITestCase):
    """Project categories and tags are shared or owned by one company."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Org A', domain='tax-a.com')
        self.org_b = Enterprise.objects.create(name='Org B', domain='tax-b.com')
        self.admin_a = User.objects.create_user(
            username='tax_admin_a', email='tax@tax-a.com', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.admin_b = User.objects.create_user(
            username='tax_admin_b', email='tax@tax-b.com', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.category_a = ProjectCategory.objects.create(
            name='Org A category', enterprise=self.org_a,
        )
        self.category_b = ProjectCategory.objects.create(
            name='Org B category', enterprise=self.org_b,
        )
        self.shared_category = ProjectCategory.objects.create(name='Shared category')
        self.tag_a = Tag.objects.create(name='tag-a', enterprise=self.org_a)
        self.tag_b = Tag.objects.create(name='tag-b', enterprise=self.org_b)
        self.shared_tag = Tag.objects.create(name='tag-shared')
        self.project = Project.objects.create(
            name='Org A Board', key='TAXA', created_by=self.admin_a,
        )
        self.client.force_authenticate(user=self.admin_a)

    def test_category_list_is_company_scoped(self):
        res = self.client.get('/api/projects/categories/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertIn(self.category_a.id, ids)
        self.assertIn(self.shared_category.id, ids)
        self.assertNotIn(self.category_b.id, ids)

    def test_tag_list_is_company_scoped(self):
        res = self.client.get('/api/projects/tags/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = {row['id'] for row in res.data}
        self.assertIn(self.tag_a.id, ids)
        self.assertIn(self.shared_tag.id, ids)
        self.assertNotIn(self.tag_b.id, ids)

    def test_created_taxonomy_belongs_to_the_callers_company(self):
        category = self.client.post('/api/projects/categories/', {
            'name': 'New category',
            # The client cannot pick a company for the row.
            'enterprise': self.org_b.id,
        }, format='json')
        self.assertEqual(category.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            ProjectCategory.objects.get(id=category.data['id']).enterprise_id,
            self.org_a.id,
        )

        tag = self.client.post('/api/projects/tags/', {
            'name': 'new-tag', 'enterprise': self.org_b.id,
        }, format='json')
        self.assertEqual(tag.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Tag.objects.get(id=tag.data['id']).enterprise_id, self.org_a.id)

    def test_foreign_rows_are_invisible_and_shared_rows_are_platform_managed(self):
        foreign = f'/api/projects/categories/{self.category_b.id}/'
        self.assertEqual(self.client.get(foreign).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(foreign, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        shared = f'/api/projects/categories/{self.shared_category.id}/'
        self.assertEqual(self.client.get(shared).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.patch(shared, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(shared).status_code, status.HTTP_403_FORBIDDEN)
        self.shared_category.refresh_from_db()
        self.assertEqual(self.shared_category.name, 'Shared category')

    def test_project_cannot_reference_another_companys_category(self):
        res = self.client.patch(
            f'/api/projects/projects/{self.project.id}/',
            {'category': self.category_b.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.project.refresh_from_db()
        self.assertIsNone(self.project.category)

        ok = self.client.patch(
            f'/api/projects/projects/{self.project.id}/',
            {'category': self.shared_category.id}, format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)

    def test_task_cannot_reference_another_companys_tag(self):
        res = self.client.post('/api/projects/tasks/', {
            'project': self.project.id,
            'title': 'Tagged task',
            'tags': [self.tag_b.id],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Task.objects.filter(title='Tagged task').exists())

        ok = self.client.post('/api/projects/tasks/', {
            'project': self.project.id,
            'title': 'Tagged with shared',
            'tags': [self.shared_tag.id],
        }, format='json')
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)


class TaskCsvImportTests(APITestCase):
    """CSV import: good rows are saved, bad rows are reported, access is checked."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='ImportOrg', domain='import.org')
        self.other = Enterprise.objects.create(name='OtherOrg', domain='other.org')
        self.user = User.objects.create_user(
            username='import_admin', email='admin@import.org', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.dev = User.objects.create_user(
            username='dev_user', email='dev@import.org', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        self.guest = User.objects.create_user(
            username='import_guest', email='guest@import.org', password='Password123!',
            role='GUEST', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='import_outsider', email='outsider@other.org', password='Password123!',
            role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(
            name='Import Target', key='IMP', created_by=self.user, visibility='PRIVATE',
        )
        self.project.members.add(self.user)
        self.url = '/api/projects/tasks/import-csv/'
        self.client.force_authenticate(user=self.user)

    def _upload(self, text, name='tasks.csv'):
        return SimpleUploadedFile(name, text.encode('utf-8'), content_type='text/csv')

    def _post(self, text, name='tasks.csv', project=None):
        return self.client.post(
            self.url,
            {'project': (project or self.project).id, 'file': self._upload(text, name)},
            format='multipart',
        )

    def test_imports_jira_style_headers_and_maps_values(self):
        csv_text = (
            'Summary,Description,Status,Priority,Type,Due Date,Assignee,Story Points\n'
            'Fix login,Users cannot sign in,In Progress,High,Bug,2026-12-31,dev@import.org,3\n'
        )
        res = self._post(csv_text)

        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['imported'], 1)
        self.assertEqual(res.data['skipped'], 0)

        task = Task.objects.get(project=self.project, title='Fix login')
        self.assertEqual(task.description, 'Users cannot sign in')
        self.assertEqual(task.status, 'IN_PROGRESS')
        self.assertEqual(task.priority, 'HIGH')
        self.assertEqual(task.issue_type, 'BUG')
        self.assertEqual(task.story_points, 3)
        self.assertEqual(task.assigned_to, self.dev)
        self.assertEqual(task.due_date.date(), date(2026, 12, 31))
        self.assertEqual(task.history.count(), 1)

    def test_bad_rows_are_reported_and_good_rows_still_import(self):
        csv_text = (
            'title,status,priority,assignee\n'
            ',,,\n'
            'Bad status,Not a status,,\n'
            'Bad owner,,,stranger@nowhere.test\n'
            'Good row,Todo,Urgent,\n'
        )
        res = self._post(csv_text)

        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['imported'], 1)
        self.assertEqual(res.data['skipped'], 3)
        self.assertEqual(res.data['error_count'], 3)
        self.assertEqual(len(res.data['errors']), 3)
        self.assertIn('row 2', res.data['errors'][0])
        self.assertIn('row 4', res.data['errors'][2])
        self.assertTrue(Task.objects.filter(project=self.project, title='Good row').exists())
        self.assertFalse(Task.objects.filter(project=self.project, title='Bad status').exists())

    def test_second_import_of_the_same_file_adds_no_tasks(self):
        csv_text = (
            'title,status\n'
            'Repeat me,Todo\n'
            'repeat me,Done\n'
        )

        first = self._post(csv_text)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first.data['imported'], 1)
        self.assertEqual(first.data['duplicate_count'], 1)
        self.assertEqual(first.data['duplicates'], [{'row': 3, 'title': 'repeat me'}])
        self.assertEqual(Task.objects.filter(project=self.project).count(), 1)

        second = self._post(csv_text)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(second.data['imported'], 0)
        self.assertEqual(second.data['duplicate_count'], 2)
        self.assertEqual(second.data['skipped'], 2)
        self.assertEqual([row['row'] for row in second.data['duplicates']], [2, 3])
        self.assertEqual(Task.objects.filter(project=self.project).count(), 1)
        self.assertEqual(Task.objects.filter(title__iexact='repeat me').count(), 1)

    def test_same_title_with_a_different_description_is_a_new_task(self):
        csv_text = (
            'title,description,due date\n'
            'Write report,Weekly numbers,2026-12-20\n'
            'Write report,Annual numbers,2026-12-31\n'
            'Write report,Weekly numbers,2026-12-20\n'
        )

        res = self._post(csv_text)

        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['imported'], 2)
        self.assertEqual(res.data['duplicate_count'], 1)
        self.assertEqual(res.data['duplicates'], [{'row': 4, 'title': 'Write report'}])
        self.assertEqual(
            Task.objects.filter(project=self.project, title='Write report').count(), 2,
        )

    def test_file_without_a_title_column_is_refused(self):
        res = self._post('Foo,Bar\n1,2\n')

        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('title', res.data['error'])
        self.assertEqual(Task.objects.filter(project=self.project).count(), 0)

    def test_non_csv_and_empty_files_are_refused(self):
        wrong_type = self._post('title\nOne\n', name='tasks.txt')
        self.assertEqual(wrong_type.status_code, status.HTTP_400_BAD_REQUEST)

        empty = self._post('   ')
        self.assertEqual(empty.status_code, status.HTTP_400_BAD_REQUEST)

    def test_guest_and_other_company_cannot_import(self):
        csv_text = 'title\nHidden row\n'

        self.client.force_authenticate(user=self.guest)
        self.assertEqual(self._post(csv_text).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self._post(csv_text).status_code, status.HTTP_403_FORBIDDEN)

        self.assertFalse(Task.objects.filter(title='Hidden row').exists())


    def test_import_onto_a_board_with_custom_columns(self):
        project = Project.objects.create(
            name='Custom Import Board', key='CIMP', created_by=self.user, visibility='PRIVATE',
        )
        project.members.add(self.user)
        ProjectStatus.objects.create(project=project, name='Backlog', category='TODO', order=0)
        ProjectStatus.objects.create(project=project, name='Shipped', category='DONE', order=1)

        csv_text = (
            'title,status\n'
            'No status row,\n'
            'Todo row,Todo\n'
            'Done row,Done\n'
            'Custom row,Backlog\n'
        )
        res = self._post(csv_text, project=project)

        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['imported'], 4)
        self.assertEqual(Task.objects.get(project=project, title='No status row').status, 'Backlog')
        self.assertEqual(Task.objects.get(project=project, title='Todo row').status, 'Backlog')
        self.assertEqual(Task.objects.get(project=project, title='Done row').status, 'Shipped')
        self.assertEqual(Task.objects.get(project=project, title='Custom row').status, 'Backlog')

class StatusColumnTests(APITestCase):
    """A board's columns can be created, renamed, reordered and deleted."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Columns Co', domain='columns.test')
        self.owner = User.objects.create_user(
            username='columns_owner', email='owner@columns.test',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.project = Project.objects.create(name='Columns Board', key='COLS', created_by=self.owner)
        self.project.members.add(self.owner)
        self.client.force_authenticate(user=self.owner)
        self.url = '/api/projects/statuses/'

    def test_create_a_column(self):
        res = self.client.post(self.url, {
            'project': self.project.id, 'name': 'Blocked',
            'color': '#FF0000', 'category': 'IN_PROGRESS', 'order': 0,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        column = ProjectStatus.objects.get(project=self.project, name='Blocked')
        self.assertEqual(column.category, 'IN_PROGRESS')

    def test_duplicate_column_name_is_refused(self):
        ProjectStatus.objects.create(project=self.project, name='Blocked', category='TODO')
        res = self.client.post(self.url, {
            'project': self.project.id, 'name': 'blocked',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.project.custom_statuses.filter(name__iexact='blocked').count(), 1)

    def test_rename_moves_the_cards_with_the_column(self):
        column = ProjectStatus.objects.create(project=self.project, name='QA', category='REVIEW')
        task = Task.objects.create(project=self.project, title='Check the build', status='QA')

        res = self.client.patch(f'{self.url}{column.id}/', {'name': 'Ready for QA'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        column.refresh_from_db()
        task.refresh_from_db()
        self.assertEqual(column.name, 'Ready for QA')
        self.assertEqual(task.status, 'Ready for QA')

    def test_rename_moves_cards_with_a_different_status_case(self):
        column = ProjectStatus.objects.create(project=self.project, name='QA', category='REVIEW')
        Task.objects.create(project=self.project, title='Lower case card', status='qa')

        res = self.client.patch(f'{self.url}{column.id}/', {'name': 'Ready for QA'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

        task = Task.objects.get(title='Lower case card')
        self.assertEqual(task.status, 'Ready for QA')
        # Every card now names a column on the board, so none drops off it.
        column_names = set(self.project.custom_statuses.values_list('name', flat=True))
        self.assertEqual(set(self.project.tasks.values_list('status', flat=True)), column_names)

    def test_rename_to_an_existing_name_is_refused(self):
        first = ProjectStatus.objects.create(project=self.project, name='QA', category='REVIEW')
        ProjectStatus.objects.create(project=self.project, name='Blocked', category='TODO')
        res = self.client.patch(f'{self.url}{first.id}/', {'name': 'Blocked'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_delete_refuses_a_column_that_still_holds_cards(self):
        column = ProjectStatus.objects.create(project=self.project, name='QA', category='REVIEW')
        Task.objects.create(project=self.project, title='Still here', status='QA')

        res = self.client.delete(f'{self.url}{column.id}/')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(ProjectStatus.objects.filter(pk=column.pk).exists())

        Task.objects.filter(project=self.project).update(status='TODO')
        self.assertEqual(
            self.client.delete(f'{self.url}{column.id}/').status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_reorder_changes_the_column_order(self):
        first = ProjectStatus.objects.create(project=self.project, name='One', category='TODO', order=0)
        second = ProjectStatus.objects.create(project=self.project, name='Two', category='DONE', order=1)

        self.client.patch(f'{self.url}{first.id}/', {'order': 1}, format='json')
        self.client.patch(f'{self.url}{second.id}/', {'order': 0}, format='json')
        names = list(self.project.custom_statuses.values_list('name', flat=True))
        self.assertEqual(names, ['Two', 'One'])

    def test_from_defaults_seeds_columns_and_keeps_cards(self):
        Task.objects.create(project=self.project, title='Old open', status='TODO')
        Task.objects.create(project=self.project, title='Old done', status='DONE')

        res = self.client.post(f'{self.url}from-defaults/', {'project': self.project.id}, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        names = list(self.project.custom_statuses.values_list('name', flat=True))
        self.assertEqual(names, ['To Do', 'In Progress', 'Ready for Review', 'Done'])

        self.assertEqual(
            Task.objects.get(title='Old open').status, 'To Do'
        )
        self.assertEqual(Task.objects.get(title='Old done').status, 'Done')

        # Running it again is refused, so columns are never doubled.
        again = self.client.post(f'{self.url}from-defaults/', {'project': self.project.id}, format='json')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

    def test_from_defaults_keeps_cards_with_a_lowercase_status(self):
        Task.objects.create(project=self.project, title='Lower open', status='todo')

        res = self.client.post(f'{self.url}from-defaults/', {'project': self.project.id}, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        self.assertEqual(Task.objects.get(title='Lower open').status, 'To Do')
        column_names = set(self.project.custom_statuses.values_list('name', flat=True))
        self.assertTrue(
            set(self.project.tasks.values_list('status', flat=True)) <= column_names
        )


class BoardStatusRepairTests(APITestCase):
    """A card with an old status value finds a column again."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Repair Co', domain='repair.test')
        self.owner = User.objects.create_user(
            username='repair_owner', email='owner@repair.test',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.project = Project.objects.create(name='Repair Board', key='REPR', created_by=self.owner)
        self.project.members.add(self.owner)
        self.client.force_authenticate(user=self.owner)

    def _run_repair(self):
        module = importlib.import_module(
            'projects.migrations.0024_put_old_task_statuses_on_the_board'
        )
        module.put_old_statuses_on_the_board(django_apps, None)

    def test_old_status_values_move_onto_a_column(self):
        ProjectStatus.objects.create(project=self.project, name='To Do', category='TODO', order=0)
        ProjectStatus.objects.create(project=self.project, name='Done', category='DONE', order=1)
        Task.objects.create(project=self.project, title='Old lower', status='todo')
        Task.objects.create(project=self.project, title='Old built-in', status='DONE')
        Task.objects.create(project=self.project, title='Old deleted column', status='Legacy')

        self._run_repair()

        self.assertEqual(Task.objects.get(title='Old lower').status, 'To Do')
        self.assertEqual(Task.objects.get(title='Old built-in').status, 'Done')
        self.assertEqual(Task.objects.get(title='Old deleted column').status, 'To Do')
        column_names = set(self.project.custom_statuses.values_list('name', flat=True))
        self.assertTrue(
            set(self.project.tasks.values_list('status', flat=True)) <= column_names
        )

    def test_old_status_values_on_a_built_in_board(self):
        Task.objects.create(project=self.project, title='Old lower', status='done')
        Task.objects.create(project=self.project, title='Old unknown', status='Somewhere')

        self._run_repair()

        self.assertEqual(Task.objects.get(title='Old lower').status, 'DONE')
        self.assertEqual(Task.objects.get(title='Old unknown').status, 'TODO')

    def test_a_new_card_with_a_built_in_status_lands_on_the_column(self):
        ProjectStatus.objects.create(project=self.project, name='To Do', category='TODO', order=0)

        res = self.client.post('/api/projects/tasks/', {
            'title': 'New card', 'project': self.project.id, 'status': 'TODO',
        }, format='json')

        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['status'], 'To Do')


class TemplateCardStatusTests(APITestCase):
    """A card made from a template shows in a column of the project board."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Template Co', domain='template.test')
        self.owner = User.objects.create_user(
            username='template_owner', email='owner@template.test',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.project = Project.objects.create(name='Template Board', key='TMPL', created_by=self.owner)
        self.project.members.add(self.owner)
        self.template = TaskTemplate.objects.create(
            name='Release checklist', description='Steps to ship', created_by=self.owner,
        )
        self.client.force_authenticate(user=self.owner)

    def test_apply_template_uses_the_project_column(self):
        ProjectStatus.objects.create(project=self.project, name='Backlog', category='TODO', order=0)
        ProjectStatus.objects.create(project=self.project, name='Shipped', category='DONE', order=1)

        res = self.client.post(
            f'/api/projects/task-templates/{self.template.id}/apply/',
            {'project': self.project.id}, format='json',
        )

        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        task = Task.objects.get(project=self.project, title='Release checklist')
        self.assertEqual(task.status, 'Backlog')

    def test_save_as_template_keeps_the_card_column(self):
        ProjectStatus.objects.create(project=self.project, name='Backlog', category='TODO', order=0)
        ProjectStatus.objects.create(project=self.project, name='Shipped', category='DONE', order=1)
        Task.objects.create(project=self.project, title='Ship it', status='Backlog')
        Task.objects.create(project=self.project, title='Done card', status='Shipped')

        res = self.client.post(
            f'/api/projects/projects/{self.project.id}/save-as-template/',
            {'name': 'Ship Template'}, format='json',
        )

        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        saved = Project.objects.get(name='Ship Template')
        self.assertEqual(
            list(saved.custom_statuses.order_by('order').values_list('name', flat=True)),
            ['Backlog', 'Shipped'],
        )
        self.assertEqual(Task.objects.get(project=saved, title='Ship it').status, 'Backlog')
        self.assertEqual(Task.objects.get(project=saved, title='Done card').status, 'Shipped')

    def test_project_from_template_copies_the_columns(self):
        template_project = Project.objects.create(
            name='Old Template', key='OLDT', created_by=self.owner, is_template=True,
        )
        template_project.members.add(self.owner)
        ProjectStatus.objects.create(project=template_project, name='Backlog', category='TODO', order=0)
        ProjectStatus.objects.create(project=template_project, name='Shipped', category='DONE', order=1)
        Task.objects.create(project=template_project, title='Old card', status='Backlog')
        Task.objects.create(project=template_project, title='Done card', status='Shipped')

        res = self.client.post(
            f'/api/projects/projects/{template_project.id}/create_from_template/',
            {'name': 'Fresh Board'}, format='json',
        )

        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        new_project = Project.objects.get(name='Fresh Board')
        self.assertEqual(
            list(new_project.custom_statuses.order_by('order').values_list('name', flat=True)),
            ['Backlog', 'Shipped'],
        )
        self.assertEqual(Task.objects.get(project=new_project, title='Old card').status, 'Backlog')
        self.assertEqual(Task.objects.get(project=new_project, title='Done card').status, 'Shipped')


class NewCardStatusPathsTests(APITestCase):
    """Duplicate, mark-done and recurrence keep the card on the board."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Paths Co', domain='paths.test')
        self.user = User.objects.create_user(
            username='paths_admin', email='a@paths.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.project = Project.objects.create(
            name='Paths Board', key='PATH', created_by=self.user,
        )
        self.project.members.add(self.user)
        ProjectStatus.objects.create(project=self.project, name='Backlog', category='TODO', order=0)
        ProjectStatus.objects.create(project=self.project, name='Shipped', category='DONE', order=1)
        self.task = Task.objects.create(project=self.project, title='Original', status='Backlog')
        self.client.force_authenticate(user=self.user)

    def test_duplicate_lands_on_a_column(self):
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/duplicate/')

        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(Task.objects.get(title='Original (Copy)').status, 'Backlog')

    def test_mark_done_moves_to_a_done_column(self):
        res = self.client.post(f'/api/projects/tasks/{self.task.id}/mark_done/')

        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'Shipped')

    def test_mark_done_on_a_board_without_a_done_column_keeps_the_card(self):
        project = Project.objects.create(name='No Done Board', key='NDON', created_by=self.user)
        project.members.add(self.user)
        ProjectStatus.objects.create(project=project, name='Backlog', category='TODO', order=0)
        task = Task.objects.create(project=project, title='Stays', status='Backlog')
        self.client.force_authenticate(user=self.user)

        res = self.client.post(f'/api/projects/tasks/{task.id}/mark_done/')

        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        task.refresh_from_db()
        self.assertEqual(task.status, 'Backlog')

    def test_recurrence_creates_the_next_card_on_a_column(self):
        from datetime import date, timedelta
        recurring = Task.objects.create(
            project=self.project, title='Recurring', status='Backlog',
            is_recurring=True, recurrence_rule='DAILY',
            due_date=date.today() + timedelta(days=1),
        )

        res = self.client.patch(
            f'/api/projects/tasks/{recurring.id}/',
            {'status': 'Shipped'}, format='json',
        )

        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        follow_up = Task.objects.filter(
            project=self.project, title='Recurring',
        ).exclude(id=recurring.id).first()
        self.assertIsNotNone(follow_up)
        self.assertEqual(follow_up.status, 'Backlog')


class ProjectDuplicateTests(APITestCase):
    """A direct duplicate copies project structure and content safely."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Dup Co', domain='dup.test')
        self.other_enterprise = Enterprise.objects.create(name='Other Dup Co', domain='other-dup.test')
        self.owner = User.objects.create_user(
            username='dup_owner', email='owner@dup.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.member = User.objects.create_user(
            username='dup_member', email='member@dup.test', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        self.viewer = User.objects.create_user(
            username='dup_viewer', email='viewer@dup.test', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='dup_outsider', email='outsider@other-dup.test', password='Password123!',
            role='ADMIN', enterprise=self.other_enterprise,
        )
        self.project = Project.objects.create(
            name='Source Project', key='SRC', created_by=self.owner,
            description='Source description', visibility='PRIVATE',
            background_color='#123456', budget='5000.00', hourly_rate='75.00',
        )
        self.project.members.add(self.owner, self.member, self.viewer)
        ProjectMember.objects.create(project=self.project, user=self.member, role='MANAGER')
        ProjectMember.objects.create(project=self.project, user=self.viewer, role='VIEWER')

        ProjectStatus.objects.create(
            project=self.project, name='Backlog', category='TODO', order=0,
        )
        ProjectStatus.objects.create(
            project=self.project, name='Shipped', category='DONE', order=1,
        )
        self.phase = ProjectPhase.objects.create(
            project=self.project, name='Build', order=1, status='ACTIVE',
        )
        self.milestone = Milestone.objects.create(
            project=self.project, name='Launch', due_date=date.today(),
        )
        Deliverable.objects.create(
            project=self.project, milestone=self.milestone, name='Release notes',
        )
        self.sprint = Sprint.objects.create(
            project=self.project, name='Sprint 1',
            start_date=date.today(), end_date=date.today() + timedelta(days=7),
        )
        ProjectGoal.objects.create(project=self.project, title='Ship v1')
        Release.objects.create(
            project=self.project, name='v1', version='1.0', release_date=date.today(),
        )
        ProjectRisk.objects.create(
            project=self.project, title='Schedule risk', created_by=self.owner,
        )
        self.tag = Tag.objects.create(name='urgent', enterprise=self.enterprise)

        self.parent_task = Task.objects.create(
            project=self.project, title='Parent task', status='Backlog',
            assigned_to=self.member, milestone=self.milestone,
            sprint=self.sprint, phase=self.phase, story_points=5,
        )
        self.parent_task.assignees.add(self.member)
        self.parent_task.tags.add(self.tag)
        TaskChecklistItem.objects.create(task=self.parent_task, text='Check me')
        self.child_task = Task.objects.create(
            project=self.project, title='Child task', status='Shipped',
            parent_task=self.parent_task,
        )
        self.parent_task.dependencies.add(self.child_task)

    def test_owner_duplicates_project_with_structure(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.post(
            f'/api/projects/projects/{self.project.id}/duplicate/',
            {'name': 'Source Copy'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        copy_id = res.data['id']
        self.assertNotEqual(copy_id, self.project.id)
        copy = Project.objects.get(pk=copy_id)
        self.assertEqual(copy.name, 'Source Copy')
        self.assertEqual(copy.description, 'Source description')
        self.assertEqual(copy.visibility, 'PRIVATE')
        self.assertEqual(copy.background_color, '#123456')
        self.assertEqual(copy.created_by, self.owner)
        self.assertNotEqual(copy.key, self.project.key)
        self.assertFalse(copy.is_template)
        self.assertFalse(copy.is_archived)
        self.assertTrue(copy.members.filter(pk=self.member.pk).exists())
        self.assertEqual(
            ProjectMember.objects.get(project=copy, user=self.member).role, 'MANAGER',
        )
        self.assertEqual(
            ProjectMember.objects.get(project=copy, user=self.owner).role, 'ADMIN',
        )
        self.assertEqual(
            list(copy.custom_statuses.order_by('order').values_list('name', flat=True)),
            ['Backlog', 'Shipped'],
        )
        self.assertEqual(copy.phases.get().name, 'Build')
        self.assertEqual(copy.milestones.get().name, 'Launch')
        self.assertEqual(copy.deliverables.get().milestone.name, 'Launch')
        self.assertEqual(copy.sprints.get().name, 'Sprint 1')
        self.assertEqual(copy.goals.get().title, 'Ship v1')
        self.assertEqual(copy.releases.get().name, 'v1')
        self.assertEqual(copy.risks.get().title, 'Schedule risk')

        copied_parent = Task.objects.get(project=copy, title='Parent task')
        copied_child = Task.objects.get(project=copy, title='Child task')
        self.assertEqual(copied_parent.status, 'Backlog')
        self.assertEqual(copied_child.status, 'Shipped')
        self.assertEqual(copied_parent.phase.name, 'Build')
        self.assertEqual(copied_parent.milestone.name, 'Launch')
        self.assertEqual(copied_parent.sprint.name, 'Sprint 1')
        self.assertEqual(copied_child.parent_task, copied_parent)
        self.assertEqual(copied_parent.assigned_to, self.member)
        self.assertTrue(copied_parent.assignees.filter(pk=self.member.pk).exists())
        self.assertEqual(list(copied_parent.tags.values_list('name', flat=True)), ['urgent'])
        self.assertEqual(copied_parent.checklist_items.get().text, 'Check me')
        self.assertTrue(copied_parent.dependencies.filter(pk=copied_child.pk).exists())
        self.assertTrue(copied_parent.key.startswith(copy.key))

        # The source stays unchanged.
        self.assertEqual(self.project.tasks.count(), 2)
        self.assertEqual(self.project.custom_statuses.count(), 2)

    def test_default_name_and_access_checks(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.post(
            f'/api/projects/projects/{self.project.id}/duplicate/', {}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['name'], 'Copy of Source Project')

        self.client.force_authenticate(user=self.viewer)
        res = self.client.post(
            f'/api/projects/projects/{self.project.id}/duplicate/', {}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.outsider)
        res = self.client.post(
            f'/api/projects/projects/{self.project.id}/duplicate/', {}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)


class PortfolioAndProgramReportTests(APITestCase):
    """Portfolio and program reports combine visible projects only."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Report Org A', domain='report-a.test')
        self.org_b = Enterprise.objects.create(name='Report Org B', domain='report-b.test')
        self.owner = User.objects.create_user(
            username='report_owner', email='owner@report-a.test', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.member = User.objects.create_user(
            username='report_member', email='member@report-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='report_outsider', email='owner@report-b.test', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.portfolio = Portfolio.objects.create(name='Growth Portfolio', owner=self.owner)
        self.program = Program.objects.create(
            name='Web Program', owner=self.owner, portfolio=self.portfolio,
        )
        self.program2 = Program.objects.create(
            name='Mobile Program', owner=self.owner, portfolio=self.portfolio,
        )
        self.direct_project = Project.objects.create(
            name='Direct Project', key='RPTD', created_by=self.owner,
            portfolio=self.portfolio, budget='1000.00',
        )
        self.program_project = Project.objects.create(
            name='Program Project', key='RPTG', created_by=self.owner,
            program=self.program, budget='500.00',
        )
        self.unlinked_project = Project.objects.create(
            name='Unlinked Project', key='RPTU', created_by=self.owner,
            budget='9999.00',
        )
        for project in (self.direct_project, self.program_project, self.unlinked_project):
            project.members.add(self.owner, self.member)

        ProjectStatus.objects.create(
            project=self.direct_project, name='Shipped', category='DONE', order=0,
        )
        Task.objects.create(project=self.direct_project, title='Done custom', status='Shipped')
        Task.objects.create(
            project=self.direct_project, title='Late task', status='TODO',
            due_date=timezone.now() - timedelta(days=2),
        )
        Task.objects.create(project=self.program_project, title='Done built in', status='DONE')
        Task.objects.create(project=self.program_project, title='Open task', status='TODO')
        Task.objects.create(project=self.unlinked_project, title='Other task', status='DONE')

    def test_portfolio_report_groups_direct_and_program_projects(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.get(f'/api/projects/portfolios/{self.portfolio.id}/report/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        data = res.data
        self.assertEqual(data['scope'], 'portfolio')
        self.assertEqual(data['name'], 'Growth Portfolio')
        self.assertEqual(data['total_projects'], 2)
        self.assertEqual(data['total_tasks'], 4)
        self.assertEqual(data['completed_tasks'], 2)
        self.assertEqual(data['overdue_tasks'], 1)
        self.assertEqual(data['completion_rate'], 50.0)
        self.assertEqual(data['total_budget'], 1500.0)
        self.assertEqual(data['unique_members'], 2)
        self.assertEqual(
            sorted(row['name'] for row in data['projects_summary']),
            ['Direct Project', 'Program Project'],
        )
        self.assertEqual(
            {row['name']: row['project_count'] for row in data['programs_summary']},
            {'Web Program': 1, 'Mobile Program': 0},
        )
        direct_row = next(
            row for row in data['projects_summary'] if row['name'] == 'Direct Project'
        )
        self.assertEqual(direct_row['done_count'], 1)
        self.assertEqual(direct_row['overdue_count'], 1)
        self.assertEqual(direct_row['completion_rate'], 50.0)

    def test_program_report_only_counts_its_projects(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.get(f'/api/projects/programs/{self.program.id}/report/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        data = res.data
        self.assertEqual(data['scope'], 'program')
        self.assertEqual(data['program_name'], 'Web Program')
        self.assertEqual(data['portfolio_name'], 'Growth Portfolio')
        self.assertEqual(data['total_projects'], 1)
        self.assertEqual(data['total_tasks'], 2)
        self.assertEqual(data['completed_tasks'], 1)
        self.assertEqual(data['total_budget'], 500.0)
        self.assertEqual([row['name'] for row in data['projects_summary']], ['Program Project'])

        programs = self.client.get('/api/projects/programs/')
        self.assertEqual(programs.status_code, status.HTTP_200_OK)
        web = next(row for row in programs.data if row['id'] == self.program.id)
        self.assertEqual([project['name'] for project in web['projects']], ['Program Project'])

    def test_other_company_cannot_read_structure_reports(self):
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.get(f'/api/projects/portfolios/{self.portfolio.id}/report/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get(f'/api/projects/programs/{self.program.id}/report/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
