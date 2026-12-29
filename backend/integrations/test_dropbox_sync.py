import json
from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qs, urlparse

from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from knowledge.models import Document
from projects.models import Project
from users.models import Enterprise, User

from .dropbox_sync import MAX_FILE_BYTES
from .models import DropboxConnection, DropboxFile, DropboxFolder


class FakeResponse:
    def __init__(self, data, status_code=200, content=None):
        self.status_code = status_code
        self._data = data
        self.text = json.dumps(data)
        self.ok = status_code < 400
        self.content = content if content is not None else self.text.encode('utf-8')

    def json(self):
        return self._data


@override_settings(
    DROPBOX_APP_KEY='dropbox-key',
    DROPBOX_APP_SECRET='dropbox-secret',
    DROPBOX_REDIRECT_URI='http://testserver/api/integrations/dropbox/connections/callback/',
    FRONTEND_URL='http://localhost:5173',
)
class DropboxSyncTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Dropbox Co', domain='dropbox.test')
        self.other = Enterprise.objects.create(name='Other Dropbox Co', domain='other-dropbox.test')
        self.user = User.objects.create_user(
            username='dropbox_user', email='drop@dropbox.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='dropbox_out', email='out@other-dropbox.test', password='Password123!',
            role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(name='Dropbox Board', key='DBX', created_by=self.user)
        self.project.members.add(self.user)
        self.other_project = Project.objects.create(
            name='Other Board', key='OTH', created_by=self.outsider,
        )
        self.other_project.members.add(self.outsider)
        self.client.force_authenticate(user=self.user)

    def _connection(self, **kwargs):
        defaults = {
            'user': self.user,
            'account_id': 'dbid:1',
            'account_email': 'ana@dropbox.test',
            'access_token': 'db-live',
            'refresh_token': 'db-refresh',
            'scopes': 'account_info.read files.metadata.read files.content.read',
            'enterprise': self.enterprise,
        }
        defaults.update(kwargs)
        return DropboxConnection.objects.create(**defaults)

    def _folder(self, connection, **kwargs):
        defaults = {
            'connection': connection,
            'folder_id': '/project docs',
            'name': 'Project docs',
            'sync_enabled': True,
            'project': self.project,
        }
        defaults.update(kwargs)
        return DropboxFolder.objects.create(**defaults)

    def _entries(self, file_id='id:file1', name='Spec.txt', modified='2026-12-28T10:00:00Z'):
        return [
            {'.tag': 'folder', 'name': 'Project docs', 'path_lower': '/project docs'},
            {'.tag': 'folder', 'name': 'Design', 'path_lower': '/design'},
            {
                '.tag': 'file', 'id': file_id, 'name': name,
                'path_lower': f'/project docs/{name.lower()}', 'size': 9,
                'server_modified': modified,
            },
        ]

    def _fake_post(self, entries, downloads=None, export_content=b'Paper body'):
        downloads = downloads or {'/project docs/spec.txt': b'Spec body'}

        def fake_post(url, headers=None, data=None, timeout=None):
            if url.endswith('/oauth2/token'):
                return FakeResponse({
                    'access_token': 'db-renewed',
                    'refresh_token': 'db-renewed-refresh',
                    'expires_in': 14400,
                })
            if url.endswith('/users/get_current_account'):
                return FakeResponse({
                    'account_id': 'dbid:9', 'email': 'ana@dropbox.test',
                    'name': {'display_name': 'Ana'},
                })
            if url.endswith('/files/list_folder'):
                return FakeResponse({'entries': entries, 'cursor': 'c1', 'has_more': False})
            if url.endswith('/files/list_folder/continue'):
                return FakeResponse({'entries': [], 'cursor': 'c2', 'has_more': False})
            if url.endswith('/files/download'):
                arg = json.loads(headers['Dropbox-API-Arg'])
                if arg['path'] in downloads:
                    return FakeResponse({}, content=downloads[arg['path']])
                raise AssertionError(arg)
            if url.endswith('/files/export'):
                arg = json.loads(headers['Dropbox-API-Arg'])
                if arg['export_format'] == 'markdown':
                    return FakeResponse({}, content=export_content)
                raise AssertionError(arg)
            raise AssertionError((url, headers, data))
        return fake_post

    def test_authorize_and_callback_save_connection_without_leaking_token(self):
        res = self.client.get('/api/integrations/dropbox/connections/authorize/')
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data['configured'])
        query = parse_qs(urlparse(res.data['url']).query)
        self.assertEqual(query['client_id'], ['dropbox-key'])
        self.assertEqual(query['token_access_type'], ['offline'])
        self.assertEqual(query['response_type'], ['code'])
        state = query['state'][0]

        token_body = {
            'access_token': 'db-new',
            'refresh_token': 'db-new-refresh',
            'expires_in': 14400,
            'token_type': 'bearer',
            'scope': 'account_info.read files.metadata.read files.content.read',
            'account_id': 'dbid:9',
        }
        with mock.patch('integrations.dropbox_sync.requests.post') as post:
            post.side_effect = [
                FakeResponse(token_body),
                FakeResponse({
                    'account_id': 'dbid:9', 'email': 'ana@dropbox.test',
                    'name': {'display_name': 'Ana'},
                }),
            ]
            res = self.client.get(
                '/api/integrations/dropbox/connections/callback/',
                {'code': 'abc', 'state': state},
            )
            self.assertEqual(res.status_code, 302)
            self.assertIn('dropbox=connected', res['Location'])
        conn = DropboxConnection.objects.get(user=self.user)
        self.assertEqual(conn.account_id, 'dbid:9')
        self.assertEqual(conn.account_email, 'ana@dropbox.test')
        self.assertEqual(conn.access_token, 'db-new')
        self.assertEqual(conn.refresh_token, 'db-new-refresh')
        self.assertIsNotNone(conn.token_expires_at)
        listed = self.client.get('/api/integrations/dropbox/connections/')
        self.assertEqual(len(listed.data), 1)
        self.assertNotIn('db-new', json.dumps(listed.data))
        self.assertNotIn('access_token', listed.data[0])
        self.assertNotIn('refresh_token', listed.data[0])

    def test_callback_rejects_bad_state(self):
        res = self.client.get(
            '/api/integrations/dropbox/connections/callback/',
            {'code': 'abc', 'state': 'bad'},
        )
        self.assertEqual(res.status_code, 302)
        self.assertIn('dropbox=error', res['Location'])
        self.assertFalse(DropboxConnection.objects.exists())

    def test_sync_refreshes_token_lists_folders_and_imports_documents(self):
        conn = self._connection(token_expires_at=timezone.now() - timedelta(minutes=1))
        self._folder(conn)
        entries = self._entries() + [
            {
                '.tag': 'file', 'id': 'id:big', 'name': 'Huge.bin',
                'path_lower': '/project docs/huge.bin',
                'size': MAX_FILE_BYTES + 1, 'server_modified': '2026-12-28T10:00:00Z',
            },
            {
                '.tag': 'file', 'id': 'id:paper', 'name': 'Paper',
                'path_lower': '/project docs/paper', 'size': 5,
                'is_downloadable': False, 'server_modified': '2026-12-28T10:00:00Z',
            },
        ]
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(entries),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        conn.refresh_from_db()
        self.assertEqual(conn.access_token, 'db-renewed')
        self.assertEqual(conn.refresh_token, 'db-renewed-refresh')
        self.assertEqual(conn.last_sync_status, 'SUCCESS')
        self.assertEqual(res.data['summary']['folders'], 2)
        self.assertEqual(res.data['summary']['synced_folders'], 1)
        self.assertEqual(res.data['summary']['documents_created'], 1)
        self.assertEqual(res.data['summary']['files_skipped'], 2)
        self.assertEqual(DropboxFolder.objects.filter(connection=conn).count(), 2)
        design = DropboxFolder.objects.get(connection=conn, folder_id='/design')
        self.assertFalse(design.sync_enabled)
        documents = Document.objects.filter(content_type__model='project', object_id=self.project.id)
        self.assertEqual(documents.count(), 1)
        spec = documents.get()
        self.assertEqual(spec.title, 'Spec.txt')
        self.assertEqual(spec.category, 'PROJECT_DOC')
        self.assertEqual(spec.file_size, 9)
        self.assertEqual(spec.uploaded_by, self.user)

        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(entries),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_created'], 0)
        self.assertEqual(res.data['summary']['documents_updated'], 0)
        self.assertEqual(res.data['summary']['files_skipped'], 3)

    def test_sync_updates_document_when_file_changes(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        self._folder(conn)
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(self._entries()),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(Document.objects.get(title='Spec.txt').version, 1)

        changed = self._entries(modified='2026-12-29T10:00:00Z')
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(
                changed, downloads={'/project docs/spec.txt': b'Changed body'},
            ),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_updated'], 1)
        doc = Document.objects.get(title='Spec.txt')
        self.assertEqual(doc.version, 2)
        self.assertEqual(doc.file_size, 12)
        self.assertEqual(
            DropboxFile.objects.get(connection=conn, file_id='id:file1').document, doc,
        )

    def test_sync_exports_paper_as_markdown(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        self._folder(conn)
        entries = [
            {'.tag': 'folder', 'name': 'Project docs', 'path_lower': '/project docs'},
            {
                '.tag': 'file', 'id': 'id:paper', 'name': 'Meeting notes',
                'path_lower': '/project docs/meeting notes', 'size': 10,
                'is_downloadable': False,
                'export_info': {'export_as': 'markdown'},
                'server_modified': '2026-12-28T10:00:00Z',
            },
        ]
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(entries),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_created'], 1)
        doc = Document.objects.get(title='Meeting notes')
        self.assertTrue(doc.file.name.endswith('.md'))
        self.assertEqual(doc.file_size, 10)

    def test_sync_error_records_failure(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            return_value=FakeResponse(
                {'error_summary': 'expired_access_token/'}, status_code=401,
            ),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 502)
        conn.refresh_from_db()
        self.assertEqual(conn.last_sync_status, 'FAILED')
        self.assertIn('expired_access_token', conn.last_sync_error)

    def test_document_save_failure_fails_the_sync(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        self._folder(conn)
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(self._entries()),
        ), mock.patch(
            'integrations.dropbox_sync.DropboxFile.objects.update_or_create',
            side_effect=RuntimeError('disk full'),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 502)
        conn.refresh_from_db()
        self.assertEqual(conn.last_sync_status, 'FAILED')
        self.assertIn('disk full', conn.last_sync_error)
        self.assertEqual(
            Document.objects.filter(
                content_type__model='project', object_id=self.project.id,
            ).count(),
            0,
        )

    def test_folders_are_private_to_owner_and_project_must_be_accessible(self):
        conn = self._connection()
        folder = self._folder(conn)
        self.assertEqual(len(self.client.get('/api/integrations/dropbox/folders/').data), 1)
        denied = self.client.patch(
            f'/api/integrations/dropbox/folders/{folder.id}/',
            {'sync_enabled': True, 'project': self.other_project.id}, format='json',
        )
        self.assertEqual(denied.status_code, 400)
        ok = self.client.patch(
            f'/api/integrations/dropbox/folders/{folder.id}/',
            {'project': self.project.id}, format='json',
        )
        self.assertEqual(ok.status_code, 200)
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get('/api/integrations/dropbox/folders/').data, [])
        denied = self.client.patch(
            f'/api/integrations/dropbox/folders/{folder.id}/',
            {'sync_enabled': False}, format='json',
        )
        self.assertEqual(denied.status_code, 404)
        connections = self.client.get('/api/integrations/dropbox/connections/')
        self.assertEqual(connections.data, [])

    def test_sync_does_not_reimport_document_deleted_in_knowledge(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        self._folder(conn)
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(self._entries()),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        doc = Document.objects.get(title='Spec.txt')
        deleted = self.client.delete(f'/api/knowledge/documents/{doc.id}/')
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(Document.objects.filter(pk=doc.id).exists())

        changed = self._entries(modified='2026-12-29T10:00:00Z')
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(
                changed, downloads={'/project docs/spec.txt': b'Changed body'},
            ),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_created'], 0)
        self.assertEqual(res.data['summary']['documents_updated'], 0)
        self.assertEqual(res.data['summary']['files_skipped'], 1)
        link = DropboxFile.objects.get(connection=conn, file_id='id:file1')
        self.assertEqual(link.document_id, doc.id)
        docs = Document.all_objects.filter(
            content_type__model='project', object_id=self.project.id,
        )
        self.assertEqual(docs.count(), 1)
        self.assertFalse(Document.objects.filter(pk=doc.id).exists())

    def test_sync_skips_blocked_upload_type(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        self._folder(conn)
        entries = [
            {'.tag': 'folder', 'name': 'Project docs', 'path_lower': '/project docs'},
            {
                '.tag': 'file', 'id': 'id:html', 'name': 'page.html',
                'path_lower': '/project docs/page.html', 'size': 13,
                'server_modified': '2026-12-28T10:00:00Z',
            },
        ]
        with mock.patch(
            'integrations.dropbox_sync.requests.post',
            side_effect=self._fake_post(
                entries, downloads={'/project docs/page.html': b'<html></html>'},
            ),
        ):
            res = self.client.post(f'/api/integrations/dropbox/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_created'], 0)
        self.assertEqual(res.data['summary']['files_failed'], 1)
        documents = Document.objects.filter(
            content_type__model='project', object_id=self.project.id,
        )
        self.assertEqual(documents.count(), 0)
