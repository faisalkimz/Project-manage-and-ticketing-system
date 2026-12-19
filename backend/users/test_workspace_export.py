"""The workspace export only includes records the caller can already read."""
import json
import shutil
import tempfile

from django.contrib.contenttypes.models import ContentType
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import Attachment, AuditLog, Comment
from collaboration.models import MeetingNote
from integrations.models import CalendarConnection
from knowledge.models import Document, SavedView, WikiPage
from projects.models import Project, Tag, Task
from tickets.models import Ticket
from timetracking.models import TimeEntry
from users.models import Enterprise, User


class WorkspaceExportTests(APITestCase):
    @classmethod
    def setUpClass(cls):
        cls._media_root = tempfile.mkdtemp(prefix='workspace-export-media-')
        cls._media_override = override_settings(MEDIA_ROOT=cls._media_root)
        cls._media_override.enable()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls._media_override.disable()
        shutil.rmtree(cls._media_root, ignore_errors=True)

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Export A', domain='export-a.test')
        self.company_b = Enterprise.objects.create(name='Export B', domain='export-b.test')
        self.user_a = User.objects.create_user(
            username='export_user_a', email='user@export-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague_a = User.objects.create_user(
            username='export_colleague_a', email='colleague@export-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='export_outsider_b', email='admin@export-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )

        self.project_a = Project.objects.create(
            name='Alpha Project', key='WSA', created_by=self.user_a,
            visibility='PRIVATE',
        )
        self.project_a.members.add(self.user_a)
        self.project_hidden = Project.objects.create(
            name='Hidden Colleague Project', key='WSH', created_by=self.colleague_a,
            visibility='PRIVATE',
        )
        self.project_hidden.members.add(self.colleague_a)
        self.project_b = Project.objects.create(
            name='Beta Project', key='WSB', created_by=self.outsider_b,
            visibility='PRIVATE',
        )
        self.project_b.members.add(self.outsider_b)

        self.task_a = Task.objects.create(
            project=self.project_a, title='Alpha task', assigned_to=self.user_a,
        )
        self.task_hidden = Task.objects.create(
            project=self.project_hidden, title='Hidden task',
        )
        self.task_b = Task.objects.create(
            project=self.project_b, title='Beta task',
        )

        self.ticket_a = Ticket.objects.create(
            title='Alpha ticket', description='Help from A', submitted_by=self.user_a,
        )
        self.ticket_b = Ticket.objects.create(
            title='Beta ticket', description='Help from B', submitted_by=self.outsider_b,
        )

        project_ct = ContentType.objects.get_for_model(Project)
        self.doc_a = Document.objects.create(
            title='Alpha Doc', uploaded_by=self.user_a, is_public=True,
            content_type=project_ct, object_id=self.project_a.id,
        )
        self.doc_hidden = Document.objects.create(
            title='Hidden Colleague Doc', uploaded_by=self.colleague_a, is_public=True,
            content_type=project_ct, object_id=self.project_hidden.id,
        )
        self.doc_b = Document.objects.create(
            title='Beta Doc', uploaded_by=self.outsider_b, is_public=True,
        )
        self.wiki_a = WikiPage.objects.create(
            title='Alpha Wiki', slug='alpha-wiki', content='Alpha steps',
            created_by=self.user_a, is_public=True,
        )
        self.wiki_hidden = WikiPage.objects.create(
            title='Hidden Wiki', slug='hidden-wiki', content='Hidden steps',
            created_by=self.colleague_a, project=self.project_hidden, is_public=True,
        )
        self.wiki_b = WikiPage.objects.create(
            title='Beta Wiki', slug='beta-wiki', content='Beta steps',
            created_by=self.outsider_b, is_public=True,
        )

        task_ct = ContentType.objects.get_for_model(Task)
        self.comment_a = Comment.objects.create(
            user=self.user_a, text='Alpha comment', content_type=task_ct,
            object_id=self.task_a.id,
        )
        self.internal_comment = Comment.objects.create(
            user=self.user_a, text='Internal note', content_type=task_ct,
            object_id=self.task_a.id, is_internal=True,
        )
        self.comment_hidden = Comment.objects.create(
            user=self.colleague_a, text='Hidden comment', content_type=task_ct,
            object_id=self.task_hidden.id,
        )
        self.comment_b = Comment.objects.create(
            user=self.outsider_b, text='Beta comment', content_type=task_ct,
            object_id=self.task_b.id,
        )
        self.attachment_a = Attachment.objects.create(
            file=SimpleUploadedFile('alpha.txt', b'alpha'),
            uploaded_by=self.user_a, content_type=task_ct, object_id=self.task_a.id,
        )
        Attachment.objects.create(
            file=SimpleUploadedFile('beta.txt', b'beta'),
            uploaded_by=self.outsider_b, content_type=task_ct, object_id=self.task_b.id,
        )

        self.entry_a = TimeEntry.objects.create(
            user=self.user_a, project=self.project_a, duration_minutes=30,
            start_time=timezone.now(),
        )
        self.entry_hidden = TimeEntry.objects.create(
            user=self.colleague_a, project=self.project_hidden, duration_minutes=20,
            start_time=timezone.now(),
        )
        TimeEntry.objects.create(
            user=self.outsider_b, project=self.project_b, duration_minutes=10,
            start_time=timezone.now(),
        )
        self.note_a = MeetingNote.objects.create(
            project=self.project_a, title='Alpha meeting', created_by=self.user_a,
        )
        MeetingNote.objects.create(
            project=self.project_b, title='Beta meeting', created_by=self.outsider_b,
        )

        self.tag_a = Tag.objects.create(name='alpha-tag', enterprise=self.company_a)
        self.tag_b = Tag.objects.create(name='beta-tag', enterprise=self.company_b)

        SavedView.objects.create(
            user=self.user_a, name='My alpha view', view_type='task', is_shared=True,
        )
        SavedView.objects.create(
            user=self.colleague_a, name='Colleague shared view',
            view_type='task', is_shared=True,
        )
        SavedView.objects.create(
            user=self.outsider_b, name='Beta shared view',
            view_type='task', is_shared=True,
        )
        CalendarConnection.objects.create(
            provider='GOOGLE', user=self.user_a,
            access_token='super-secret-calendar-token',
        )
        self.client.force_authenticate(user=self.user_a)

    def _export(self, user):
        self.client.force_authenticate(user=user)
        res = self.client.get('/api/users/workspace-export/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        return res, json.loads(res.content)

    def test_export_is_a_download_with_matching_counts(self):
        res, data = self._export(self.user_a)
        self.assertIn('application/json', res['Content-Type'])
        today = timezone.now().date().isoformat()
        self.assertEqual(
            res['Content-Disposition'],
            f'attachment; filename="workspace-export-{today}.json"',
        )
        self.assertEqual(data['format'], 'kimz-pms-workspace-export')
        self.assertEqual(data['workspace']['user_id'], self.user_a.id)
        self.assertEqual(data['workspace']['enterprise_id'], self.company_a.id)
        self.assertEqual(data['workspace']['enterprise_name'], 'Export A')
        for name in (
            'projects', 'tasks', 'tickets', 'documents', 'wiki_pages',
            'comments', 'attachments', 'time_entries', 'meeting_notes',
        ):
            self.assertEqual(data['counts'][name], len(data[name]), name)
        self.assertTrue(
            AuditLog.objects.filter(
                user=self.user_a, action='EXPORT_WORKSPACE',
            ).exists()
        )

    def test_export_contains_only_the_callers_accessible_records(self):
        res, data = self._export(self.user_a)
        self.assertEqual([row['id'] for row in data['projects']], [self.project_a.id])
        self.assertEqual([row['id'] for row in data['tasks']], [self.task_a.id])
        self.assertEqual([row['id'] for row in data['tickets']], [self.ticket_a.id])
        self.assertEqual(
            [row['title'] for row in data['documents']], ['Alpha Doc']
        )
        self.assertEqual(
            [row['title'] for row in data['wiki_pages']], ['Alpha Wiki']
        )
        self.assertEqual(
            [row['text'] for row in data['comments']], ['Alpha comment']
        )
        self.assertEqual(
            [row['object_id'] for row in data['attachments']],
            [self.task_a.id],
        )
        self.assertEqual(
            [row['id'] for row in data['time_entries']], [self.entry_a.id]
        )
        self.assertEqual(
            [row['project'] for row in data['meeting_notes']],
            [self.project_a.id],
        )
        self.assertEqual([row['id'] for row in data['tags']], [self.tag_a.id])
        view_names = {row['name'] for row in data['saved_views']}
        self.assertIn('My alpha view', view_names)
        self.assertIn('Colleague shared view', view_names)
        self.assertNotIn('Beta shared view', view_names)
        self.assertNotIn('super-secret-calendar-token', res.content.decode())

    def test_colleague_export_excludes_another_users_private_project(self):
        res, data = self._export(self.colleague_a)
        self.assertEqual(
            [row['id'] for row in data['projects']], [self.project_hidden.id]
        )
        self.assertEqual(
            [row['id'] for row in data['tasks']], [self.task_hidden.id]
        )
        self.assertEqual(
            [row['title'] for row in data['documents']], ['Hidden Colleague Doc']
        )
        # Same-company public wiki pages stay readable; another company's do not.
        self.assertEqual(
            [row['title'] for row in data['wiki_pages']],
            ['Alpha Wiki', 'Hidden Wiki'],
        )
        self.assertEqual(
            [row['text'] for row in data['comments']], ['Hidden comment']
        )
        self.assertEqual(
            [row['id'] for row in data['time_entries']], [self.entry_hidden.id]
        )
        self.assertNotIn('Alpha Project', res.content.decode())
        self.assertNotIn('Beta Project', res.content.decode())

    def test_other_company_export_does_not_contain_any_company_a_records(self):
        res, data = self._export(self.outsider_b)
        self.assertEqual([row['id'] for row in data['projects']], [self.project_b.id])
        self.assertEqual([row['id'] for row in data['tasks']], [self.task_b.id])
        self.assertEqual([row['id'] for row in data['tickets']], [self.ticket_b.id])
        self.assertEqual(
            [row['title'] for row in data['documents']], ['Beta Doc']
        )
        self.assertEqual(
            [row['title'] for row in data['wiki_pages']], ['Beta Wiki']
        )
        self.assertEqual(
            [row['text'] for row in data['comments']], ['Beta comment']
        )
        self.assertEqual([row['id'] for row in data['tags']], [self.tag_b.id])
        view_names = {row['name'] for row in data['saved_views']}
        self.assertEqual(view_names, {'Beta shared view'})
        body = res.content.decode()
        for secret in ('Alpha Project', 'Alpha task', 'Alpha Doc', 'Alpha Wiki',
                       'Alpha comment', 'Colleague shared view'):
            self.assertNotIn(secret, body)

    def test_unauthenticated_export_is_refused(self):
        self.client.force_authenticate(user=None)
        res = self.client.get('/api/users/workspace-export/')
        self.assertIn(
            res.status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )
