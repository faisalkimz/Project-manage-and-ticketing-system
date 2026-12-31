"""Workspace import makes new records from an export inside the caller's company."""
import json
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import AuditLog
from knowledge.models import Folder, WikiPage
from projects.models import (
    Milestone, Project, ProjectMember, ProjectStatus, Sprint, Tag, Task,
    TaskChecklistItem,
)
from tickets.models import Ticket
from users.models import Enterprise, User


class WorkspaceImportTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Import A', domain='import-a.test')
        self.company_b = Enterprise.objects.create(name='Import B', domain='import-b.test')
        self.user_a = User.objects.create_user(
            username='import_user_a', email='user@import-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.colleague_a = User.objects.create_user(
            username='import_colleague_a', email='colleague@import-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.user_b = User.objects.create_user(
            username='import_user_b', email='user@import-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.guest = User.objects.create_user(
            username='import_guest', email='guest@import-b.test',
            password='Password123!', role='GUEST', enterprise=self.company_b,
        )

        self.tag = Tag.objects.create(name='Urgent', color='#FF0000', enterprise=self.company_a)
        self.project = Project.objects.create(
            name='Alpha Project', key='IMP', created_by=self.user_a,
            visibility='PRIVATE', description='Alpha work',
        )
        self.project.members.add(self.user_a, self.colleague_a)
        ProjectMember.objects.create(
            project=self.project, user=self.colleague_a, role='MANAGER',
        )
        self.status = ProjectStatus.objects.create(
            project=self.project, name='Shipped', category='DONE', order=3,
        )
        self.milestone = Milestone.objects.create(
            project=self.project, name='Beta launch',
            due_date=timezone.localdate(),
        )
        self.phase = self.project.phases.create(name='Delivery', order=1)
        self.sprint = Sprint.objects.create(
            project=self.project, name='Sprint 1',
            start_date=timezone.localdate(),
            end_date=timezone.localdate() + timedelta(days=13),
        )
        self.parent_task = Task.objects.create(
            project=self.project, title='Parent task', assigned_to=self.colleague_a,
            status='Shipped',
        )
        self.parent_task.tags.add(self.tag)
        self.child_task = Task.objects.create(
            project=self.project, title='Child task',
            parent_task=self.parent_task, milestone=self.milestone,
            phase=self.phase, sprint=self.sprint,
        )
        self.child_task.dependencies.add(self.parent_task)
        TaskChecklistItem.objects.create(task=self.child_task, text='Write tests')
        self.ticket = Ticket.objects.create(
            title='Alpha ticket', description='Help please',
            submitted_by=self.user_a, project_task=self.child_task,
        )
        self.wiki = WikiPage.objects.create(
            title='Alpha Wiki', slug='alpha-wiki', content='Steps',
            project=self.project, created_by=self.user_a, is_public=True,
        )
        self.child_wiki = WikiPage.objects.create(
            title='Child Wiki', slug='child-wiki', content='More steps',
            parent_page=self.wiki, created_by=self.user_a, is_public=True,
        )
        Folder.objects.create(
            name='Alpha folder', project=self.project, created_by=self.user_a,
        )

    def _export(self, user):
        self.client.force_authenticate(user=user)
        res = self.client.get('/api/users/workspace-export/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        return json.loads(res.content)

    def _import(self, user, payload):
        self.client.force_authenticate(user=user)
        return self.client.post(
            '/api/users/workspace-import/', payload, format='json',
        )

    def test_export_import_round_trip_into_another_company(self):
        payload = self._export(self.user_a)
        res = self._import(self.user_b, payload)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        created = res.data['created']
        self.assertEqual(created['projects'], 1)
        self.assertEqual(created['tasks'], 2)
        self.assertEqual(created['tickets'], 1)
        self.assertEqual(created['wiki_pages'], 2)
        self.assertEqual(created['folders'], 1)
        self.assertEqual(created['task_checklist_items'], 1)
        # Company A keeps its own records; company B gets new ones.
        self.assertEqual(Project.objects.filter(name='Alpha Project').count(), 2)
        copy = Project.objects.exclude(pk=self.project.pk).get(name='Alpha Project')
        self.assertEqual(copy.created_by, self.user_b)
        self.assertTrue(copy.workspace.members.filter(pk=self.user_b.pk).exists())
        # People from another company never join the new project.
        self.assertFalse(copy.members.exists())
        self.assertEqual(created['project_members'], 0)
        self.assertEqual(res.data['skipped']['project_members'], 1)

        copy_parent = Task.objects.get(project=copy, title='Parent task')
        copy_child = Task.objects.get(project=copy, title='Child task')
        self.assertEqual(copy_parent.status, 'Shipped')
        self.assertIsNone(copy_parent.assigned_to)
        self.assertNotEqual(copy_parent.key, self.parent_task.key)
        self.assertEqual(copy_child.parent_task, copy_parent)
        self.assertIn(copy_parent, copy_child.dependencies.all())
        self.assertEqual(copy_child.milestone.name, 'Beta launch')
        self.assertEqual(copy_child.sprint.name, 'Sprint 1')
        self.assertEqual(copy_child.phase.name, 'Delivery')
        self.assertEqual(copy_child.status, 'TODO')
        self.assertEqual(copy_child.checklist_items.get().text, 'Write tests')
        self.assertEqual(copy_parent.tags.get().name, 'Urgent')
        self.assertTrue(Tag.objects.filter(name='Urgent', enterprise=self.company_b).exists())

        ticket = Ticket.objects.get(pk__gt=self.ticket.pk, title='Alpha ticket')
        self.assertEqual(ticket.project_task, copy_child)
        self.assertEqual(ticket.submitted_by, self.user_b)

        wiki = WikiPage.objects.get(pk__gt=self.child_wiki.pk, title='Alpha Wiki')
        child_wiki = WikiPage.objects.get(pk__gt=self.child_wiki.pk, title='Child Wiki')
        self.assertEqual(child_wiki.parent_page, wiki)
        self.assertNotEqual(wiki.slug, 'alpha-wiki')
        self.assertEqual(Folder.objects.filter(name='Alpha folder', project=copy).count(), 1)
        self.assertEqual(
            AuditLog.objects.filter(user=self.user_b).first().action, 'IMPORT_WORKSPACE',
        )

    def test_import_reports_skipped_sections(self):
        payload = self._export(self.user_a)
        payload['comments'] = [{'id': 1, 'text': 'hi'}]
        payload['documents'] = [{'id': 1, 'title': 'Doc'}]
        res = self._import(self.user_a, payload)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['skipped']['comments'], 1)
        self.assertEqual(res.data['skipped']['documents'], 1)

    def test_import_makes_copies_in_the_same_company(self):
        payload = self._export(self.user_a)
        res = self._import(self.user_a, payload)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Project.objects.filter(name='Alpha Project').count(), 2)
        copy = Project.objects.exclude(pk=self.project.pk).get(name='Alpha Project')
        # The exported member resolves to the same company user.
        self.assertIn(self.colleague_a, copy.members.all())
        self.assertEqual(copy.created_by, self.user_a)
        role = ProjectMember.objects.get(project=copy, user=self.colleague_a)
        self.assertEqual(role.role, 'MANAGER')
        copy_parent = Task.objects.get(project=copy, title='Parent task')
        self.assertEqual(copy_parent.assigned_to, self.colleague_a)

    def test_bad_payloads_are_refused(self):
        self.client.force_authenticate(user=self.user_b)
        res = self.client.post(
            '/api/users/workspace-import/', {'format': 'other'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        res = self.client.post(
            '/api/users/workspace-import/',
            {'format': 'kimz-pms-workspace-export', 'version': 99}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        res = self.client.post(
            '/api/users/workspace-import/',
            {'format': 'kimz-pms-workspace-export', 'version': 1, 'tasks': 'nope'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        res = self.client.post(
            '/api/users/workspace-import/', [1, 2], format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_guests_and_anonymous_users_cannot_import(self):
        payload = self._export(self.user_a)
        res = self._import(self.guest, payload)
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(user=None)
        res = self.client.post('/api/users/workspace-import/', payload, format='json')
        self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))
        self.assertEqual(Project.objects.count(), 1)
