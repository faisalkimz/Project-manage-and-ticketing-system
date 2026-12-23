"""Automation actions for adding labels and updating project details."""
from django.contrib.contenttypes.models import ContentType
from rest_framework import status
from rest_framework.test import APITestCase

from automation.models import WorkflowRule
from automation.utils import execute_action, execute_workflow_rule
from knowledge.models import Document
from projects.models import Project, Tag, Task
from users.models import Enterprise, User


class LabelAndProjectActionTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Action Org', domain='action-org.test')
        self.other_company = Enterprise.objects.create(
            name='Other Action Org', domain='other-action-org.test',
        )
        self.admin = User.objects.create_user(
            username='action_admin', email='admin@action-org.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='action_outside', email='outside@other-action-org.test',
            password='Password123!', role='ADMIN', enterprise=self.other_company,
        )
        self.project = Project.objects.create(
            name='Action Board', key='ACTB', created_by=self.admin,
            status='PLANNING', health_status='HEALTHY',
        )
        self.task = Task.objects.create(project=self.project, title='Action task')
        self.task_ct = ContentType.objects.get_for_model(Task)
        self.label = Tag.objects.create(
            name='urgent', color='#EF4444', enterprise=self.company,
        )
        self.foreign_label = Tag.objects.create(
            name='foreign', color='#EF4444', enterprise=self.other_company,
        )

    def _execute(self, action, target=None):
        return execute_action(action['type'], action, target or self.task)

    def test_add_label_by_id_and_by_name(self):
        result = self._execute({'type': 'add_label', 'tag_id': self.label.id})
        self.assertTrue(result['success'], result)
        self.assertIn(self.label, self.task.tags.all())

        result = self._execute({'type': 'add_label', 'tag_name': 'customer'})
        self.assertTrue(result['success'], result)
        created = Tag.objects.get(name='customer')
        self.assertEqual(created.enterprise_id, self.company.id)
        self.assertIn(created, self.task.tags.all())

    def test_add_label_refuses_another_company_label_and_unsupported_items(self):
        result = self._execute({'type': 'add_label', 'tag_id': self.foreign_label.id})
        self.assertFalse(result['success'])
        self.assertNotIn(self.foreign_label, self.task.tags.all())

        document = Document.objects.create(title='Doc', uploaded_by=self.admin)
        result = self._execute({'type': 'add_label', 'tag_id': self.label.id}, document)
        self.assertTrue(result['success'], result)
        self.assertIn(self.label, document.tags.all())

        result = self._execute({'type': 'update_project', 'fields': {'status': 'ACTIVE'}}, document)
        self.assertFalse(result['success'])

    def test_update_project_details_from_task_and_project(self):
        result = self._execute({
            'type': 'update_project',
            'fields': {
                'name': 'Renamed Board',
                'description': 'Updated by automation',
                'status': 'ACTIVE',
                'health_status': 'AT_RISK',
                'end_date': '2027-01-31',
            },
        })
        self.assertTrue(result['success'], result)
        self.project.refresh_from_db()
        self.assertEqual(self.project.name, 'Renamed Board')
        self.assertEqual(self.project.description, 'Updated by automation')
        self.assertEqual(self.project.status, 'ACTIVE')
        self.assertEqual(self.project.health_status, 'AT_RISK')
        self.assertEqual(str(self.project.end_date), '2027-01-31')

        result = self._execute(
            {'type': 'update_project', 'fields': {'status': 'ON_HOLD'}},
            self.project,
        )
        self.assertTrue(result['success'], result)
        self.project.refresh_from_db()
        self.assertEqual(self.project.status, 'ON_HOLD')

    def test_update_project_rejects_bad_values(self):
        result = self._execute({
            'type': 'update_project',
            'fields': {'status': 'NOT_A_STATUS'},
        })
        self.assertFalse(result['success'])
        self.project.refresh_from_db()
        self.assertEqual(self.project.status, 'PLANNING')

        result = self._execute({'type': 'update_project', 'fields': {}})
        self.assertFalse(result['success'])

    def test_rule_runs_add_label_and_update_project_actions(self):
        rule = WorkflowRule.objects.create(
            name='Close and label',
            target_content_type=self.task_ct,
            trigger_type='UPDATED',
            actions=[
                {'type': 'add_label', 'tag_id': self.label.id},
                {'type': 'update_project', 'fields': {'status': 'COMPLETED'}},
            ],
            created_by=self.admin,
            is_active=True,
        )
        execution = execute_workflow_rule(rule, self.task, triggered_by=self.admin)
        self.assertEqual(execution.status, 'SUCCESS')
        self.assertTrue(all(item['result']['success'] for item in execution.actions_executed))
        self.assertIn(self.label, self.task.tags.all())
        self.project.refresh_from_db()
        self.assertEqual(self.project.status, 'COMPLETED')

    def test_rule_api_accepts_new_actions(self):
        self.client.force_authenticate(user=self.admin)
        res = self.client.post('/api/automation/rules/', {
            'name': 'API label rule',
            'target_model': 'task',
            'trigger_type': 'UPDATED',
            'actions': [
                {'type': 'add_label', 'tag_id': self.label.id},
                {'type': 'update_project', 'fields': {'status': 'ACTIVE'}},
            ],
            'is_active': True,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
