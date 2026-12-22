from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, Task
from users.models import Enterprise, Team, User

from .models import Document


class DocumentLinkingTests(APITestCase):
    """Documents link to visible projects and tasks, inside the caller's company."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(
            name='Link A', domain='link-a.test',
        )
        self.company_b = Enterprise.objects.create(
            name='Link B', domain='link-b.test',
        )
        self.member = User.objects.create_user(
            username='link_member', email='member@link-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='link_outsider', email='out@link-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.team = Team.objects.create(name='Link Team', enterprise=self.company_a)
        self.team.members.add(self.member)
        self.project = Project.objects.create(
            name='Link Board', key='LNKA', created_by=self.member,
            visibility='PRIVATE', team=self.team,
        )
        self.project.members.add(self.member)
        self.task = Task.objects.create(
            project=self.project, title='Write launch notes',
        )
        self.foreign_project = Project.objects.create(
            name='Foreign Board', key='LNKF', created_by=self.outsider,
            visibility='PRIVATE',
        )
        self.foreign_task = Task.objects.create(
            project=self.foreign_project, title='Foreign task',
        )
        self.client.force_authenticate(user=self.member)

    def test_link_targets_show_only_visible_projects_and_tasks(self):
        res = self.client.get('/api/knowledge/documents/link-targets/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        project_ids = [row['id'] for row in res.data['projects']]
        task_ids = [row['id'] for row in res.data['tasks']]
        self.assertIn(self.project.id, project_ids)
        self.assertNotIn(self.foreign_project.id, project_ids)
        self.assertIn(self.task.id, task_ids)
        self.assertNotIn(self.foreign_task.id, task_ids)
        task_row = next(r for r in res.data['tasks'] if r['id'] == self.task.id)
        self.assertEqual(task_row['project_id'], self.project.id)
        self.assertEqual(task_row['project_name'], self.project.name)
        self.assertEqual(task_row['key'], self.task.key)

    def test_document_can_link_to_project_then_task_and_unlink(self):
        created = self.client.post('/api/knowledge/documents/', {
            'title': 'Launch spec',
            'content_type_name': 'project',
            'object_id': self.project.id,
        }, format='multipart')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(created.data['linked_type'], 'project')
        self.assertEqual(created.data['linked_title'], self.project.name)
        self.assertEqual(created.data['linked_project_id'], self.project.id)
        self.assertEqual(created.data['linked_url'], f'/projects/{self.project.id}')
        doc_id = created.data['id']

        linked_task = self.client.patch(
            f'/api/knowledge/documents/{doc_id}/',
            {'content_type_name': 'task', 'object_id': self.task.id},
            format='json',
        )
        self.assertEqual(linked_task.status_code, status.HTTP_200_OK, linked_task.data)
        self.assertEqual(linked_task.data['linked_type'], 'task')
        self.assertEqual(linked_task.data['linked_id'], self.task.id)
        self.assertEqual(linked_task.data['linked_title'], self.task.title)
        self.assertEqual(linked_task.data['linked_key'], self.task.key)
        self.assertEqual(linked_task.data['linked_project_id'], self.project.id)
        self.assertEqual(
            linked_task.data['linked_project_name'], self.project.name,
        )
        self.assertEqual(
            linked_task.data['linked_url'],
            f'/projects/{self.project.id}/tasks/{self.task.id}',
        )

        unlinked = self.client.patch(
            f'/api/knowledge/documents/{doc_id}/',
            {'content_type_name': '', 'object_id': None},
            format='json',
        )
        self.assertEqual(unlinked.status_code, status.HTTP_200_OK, unlinked.data)
        self.assertIsNone(unlinked.data['linked_type'])
        self.assertIsNone(unlinked.data['linked_title'])
        self.assertIsNone(unlinked.data['linked_project_id'])
        document = Document.objects.get(pk=doc_id)
        self.assertIsNone(document.content_type_id)
        self.assertIsNone(document.object_id)

    def test_document_cannot_link_to_foreign_task_or_unknown_type(self):
        document = Document.objects.create(
            title='Own notes', uploaded_by=self.member,
        )
        detail = f'/api/knowledge/documents/{document.id}/'
        blocked = self.client.patch(detail, {
            'content_type_name': 'task', 'object_id': self.foreign_task.id,
        }, format='json')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        document.refresh_from_db()
        self.assertIsNone(document.object_id)

        invalid = self.client.patch(detail, {
            'content_type_name': 'not-a-target', 'object_id': 1,
        }, format='json')
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('content_type_name', invalid.data)
