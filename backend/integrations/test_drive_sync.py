import base64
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

from .drive_sync import MAX_FILE_BYTES
from .models import GoogleDriveConnection, GoogleDriveFile, GoogleDriveFolder


class FakeResponse:
    def __init__(self, data, status_code=200, content=None):
        self.status_code = status_code
        self._data = data
        self.text = json.dumps(data)
        self.ok = status_code < 400
        self.content = content if content is not None else self.text.encode('utf-8')

    def json(self):
        return self._data


def make_id_token(claims):
    payload = base64.urlsafe_b64encode(
        json.dumps(claims).encode('utf-8')
    ).decode('ascii').rstrip('=')
    return f'header.{payload}.signature'


@override_settings(
    GOOGLE_DRIVE_CLIENT_ID='drive-client',
    GOOGLE_DRIVE_CLIENT_SECRET='drive-secret',
    GOOGLE_DRIVE_REDIRECT_URI='http://testserver/api/integrations/drive/connections/callback/',
    FRONTEND_URL='http://localhost:5173',
)
class GoogleDriveSyncTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Drive Co', domain='drive.test')
        self.other = Enterprise.objects.create(name='Other Drive Co', domain='other-drive.test')
        self.user = User.objects.create_user(
            username='drive_user', email='drive@drive.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='drive_out', email='out@other-drive.test', password='Password123!',
            role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(name='Drive Board', key='DRV', created_by=self.user)
        self.project.members.add(self.user)
        self.other_project = Project.objects.create(
            name='Other Board', key='OTH', created_by=self.outsider,
        )
        self.other_project.members.add(self.outsider)
        self.client.force_authenticate(user=self.user)

    def _connection(self, **kwargs):
        defaults = {
            'user': self.user,
            'account_id': 'ACC1',
            'account_email': 'ana@drive.test',
            'access_token': 'gd-live',
            'refresh_token': 'gd-refresh',
            'scopes': 'https://www.googleapis.com/auth/drive.readonly',
            'enterprise': self.enterprise,
        }
        defaults.update(kwargs)
        return GoogleDriveConnection.objects.create(**defaults)

    def _folder(self, connection, **kwargs):
        defaults = {
            'connection': connection,
            'folder_id': 'F1',
            'name': 'Project docs',
            'sync_enabled': True,
            'project': self.project,
        }
        defaults.update(kwargs)
        return GoogleDriveFolder.objects.create(**defaults)

    def _file(self, file_id='FILE1', name='Spec.txt', **kwargs):
        data = {
            'id': file_id,
            'name': name,
            'mimeType': 'text/plain',
            'size': '11',
            'modifiedTime': '2026-12-28T10:00:00Z',
        }
        data.update(kwargs)
        return data

    def test_authorize_and_callback_save_connection_without_leaking_token(self):
        res = self.client.get('/api/integrations/drive/connections/authorize/')
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data['configured'])
        query = parse_qs(urlparse(res.data['url']).query)
        self.assertEqual(query['client_id'], ['drive-client'])
        self.assertEqual(query['access_type'], ['offline'])
        self.assertEqual(query['response_type'], ['code'])
        state = query['state'][0]

        token_body = {
            'access_token': 'gd-new',
            'refresh_token': 'gd-new-refresh',
            'expires_in': 3600,
            'scope': 'https://www.googleapis.com/auth/drive.readonly',
            'id_token': make_id_token({'sub': 'ACC9', 'email': 'ana@drive.test'}),
        }
        with mock.patch('integrations.drive_sync.requests.post') as post:
            post.return_value = FakeResponse(token_body)
            res = self.client.get(
                '/api/integrations/drive/connections/callback/',
                {'code': 'abc', 'state': state},
            )
            self.assertEqual(res.status_code, 302)
            self.assertIn('drive=connected', res['Location'])
        conn = GoogleDriveConnection.objects.get(user=self.user)
        self.assertEqual(conn.account_id, 'ACC9')
        self.assertEqual(conn.account_email, 'ana@drive.test')
        self.assertEqual(conn.access_token, 'gd-new')
        self.assertEqual(conn.refresh_token, 'gd-new-refresh')
        self.assertIsNotNone(conn.token_expires_at)
        listed = self.client.get('/api/integrations/drive/connections/')
        self.assertEqual(len(listed.data), 1)
        self.assertNotIn('gd-new', json.dumps(listed.data))
        self.assertNotIn('access_token', listed.data[0])
        self.assertNotIn('refresh_token', listed.data[0])

    def test_callback_rejects_bad_state(self):
        res = self.client.get(
            '/api/integrations/drive/connections/callback/',
            {'code': 'abc', 'state': 'bad'},
        )
        self.assertEqual(res.status_code, 302)
        self.assertIn('drive=error', res['Location'])
        self.assertFalse(GoogleDriveConnection.objects.exists())

    def _drive_get(self, file_calls=None, export_content=b'Spec body'):
        def fake_get(url, headers=None, params=None, timeout=None):
            params = params or {}
            if url.endswith('/files') and 'q' in params:
                if "mimeType = 'application/vnd.google-apps.folder'" in params['q']:
                    if params.get('pageToken') == 'page2':
                        return FakeResponse({
                            'files': [{'id': 'F2', 'name': 'Design'}],
                        })
                    return FakeResponse({
                        'files': [
                            {'id': 'F1', 'name': 'Project docs'},
                            {'id': 'F9', 'name': 'Empty'},
                        ],
                        'nextPageToken': 'page2',
                    })
                if "'F2'" in params['q']:
                    return FakeResponse({'files': []})
                return FakeResponse({'files': [
                    self._file('FILE1', 'Spec.txt'),
                    self._file('FILE2', 'Plan.txt'),
                    self._file('FILE-BIG', 'Huge.bin', size=str(MAX_FILE_BYTES + 1)),
                ]})
            if url.endswith('/files/FILE1') and params.get('alt') == 'media':
                return FakeResponse({}, content=b'Spec body')
            if url.endswith('/files/FILE2/export'):
                if file_calls is not None:
                    file_calls.append(url)
                return FakeResponse({}, content=export_content)
            if url.endswith('/files/FILE2') and params.get('alt') == 'media':
                return FakeResponse({}, content=b'Plan body')
            raise AssertionError((url, params))
        return fake_get

    def test_sync_refreshes_token_lists_folders_and_imports_documents(self):
        conn = self._connection(token_expires_at=timezone.now() - timedelta(minutes=1))
        self._folder(conn, folder_id='F1', name='Project docs', project=self.project)

        with mock.patch('integrations.drive_sync.requests.get', side_effect=self._drive_get()), \
                mock.patch(
                    'integrations.drive_sync.requests.post',
                    return_value=FakeResponse({
                        'access_token': 'gd-renewed',
                        'refresh_token': 'gd-renewed-refresh',
                        'expires_in': 3600,
                    }),
                ):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        conn.refresh_from_db()
        self.assertEqual(conn.access_token, 'gd-renewed')
        self.assertEqual(conn.refresh_token, 'gd-renewed-refresh')
        self.assertEqual(conn.last_sync_status, 'SUCCESS')
        self.assertEqual(res.data['summary']['folders'], 3)
        self.assertEqual(res.data['summary']['synced_folders'], 1)
        self.assertEqual(res.data['summary']['documents_created'], 2)
        self.assertEqual(res.data['summary']['files_skipped'], 1)
        self.assertEqual(
            GoogleDriveFolder.objects.filter(connection=conn).count(), 3,
        )
        f2 = GoogleDriveFolder.objects.get(connection=conn, folder_id='F2')
        self.assertFalse(f2.sync_enabled)
        documents = Document.objects.filter(content_type__model='project', object_id=self.project.id)
        self.assertEqual(documents.count(), 2)
        titles = sorted(documents.values_list('title', flat=True))
        self.assertEqual(titles, ['Plan.txt', 'Spec.txt'])
        spec = documents.get(title='Spec.txt')
        self.assertEqual(spec.category, 'PROJECT_DOC')
        self.assertEqual(spec.file_size, 9)
        self.assertEqual(spec.uploaded_by, self.user)

        # A second sync skips unchanged files and creates no new document.
        with mock.patch('integrations.drive_sync.requests.get', side_effect=self._drive_get()):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_created'], 0)
        self.assertEqual(res.data['summary']['documents_updated'], 0)
        self.assertEqual(Document.objects.filter(content_type__model='project').count(), 2)

    def test_sync_exports_google_docs_as_text(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        self._folder(conn, folder_id='F1', name='Project docs', project=self.project)

        def fake_get(url, headers=None, params=None, timeout=None):
            if url.endswith('/files') and "mimeType = 'application/vnd.google-apps.folder'" in (params or {}).get('q', ''):
                return FakeResponse({'files': [{'id': 'F1', 'name': 'Project docs'}]})
            if url.endswith('/files') and "'F1'" in (params or {}).get('q', ''):
                return FakeResponse({'files': [self._file(
                    'GDOC1', 'Meeting notes',
                    mimeType='application/vnd.google-apps.document', size=None,
                )]})
            if url.endswith('/files/GDOC1/export'):
                self.assertEqual(params['mimeType'], 'text/plain')
                return FakeResponse({}, content=b'Meeting notes body')
            raise AssertionError((url, params))

        with mock.patch('integrations.drive_sync.requests.get', side_effect=fake_get):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_created'], 1)
        doc = Document.objects.get(title='Meeting notes')
        self.assertTrue(doc.file.name.endswith('.txt'))
        self.assertEqual(doc.file_size, 18)

    def test_sync_updates_document_when_file_changes(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        folder = self._folder(conn, folder_id='F1', name='Project docs', project=self.project)
        GoogleDriveFolder.objects.create(
            connection=conn, folder_id='F2', name='Design', sync_enabled=True,
            project=self.project,
        )
        with mock.patch('integrations.drive_sync.requests.get', side_effect=self._drive_get()):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(Document.objects.get(title='Spec.txt').version, 1)

        def changed_get(url, headers=None, params=None, timeout=None):
            if url.endswith('/files') and "mimeType = 'application/vnd.google-apps.folder'" in (params or {}).get('q', ''):
                return FakeResponse({'files': [{'id': 'F1', 'name': 'Project docs'}]})
            if url.endswith('/files') and "'F2'" in (params or {}).get('q', ''):
                return FakeResponse({'files': []})
            if url.endswith('/files') and "'F1'" in (params or {}).get('q', ''):
                return FakeResponse({'files': [self._file(
                    'FILE1', 'Spec.txt', modifiedTime='2026-12-29T10:00:00Z',
                )]})
            if url.endswith('/files/FILE1'):
                return FakeResponse({}, content=b'Changed body')
            raise AssertionError((url, params))

        with mock.patch('integrations.drive_sync.requests.get', side_effect=changed_get):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_updated'], 1)
        doc = Document.objects.get(title='Spec.txt')
        self.assertEqual(doc.version, 2)
        self.assertEqual(doc.file_size, 12)
        self.assertEqual(GoogleDriveFile.objects.get(connection=conn, file_id='FILE1').document, doc)

    def test_sync_drive_error_records_failure(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        with mock.patch(
            'integrations.drive_sync.requests.get',
            return_value=FakeResponse(
                {'error': {'message': 'The user does not have sufficient permissions'}},
                status_code=403,
            ),
        ):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 502)
        conn.refresh_from_db()
        self.assertEqual(conn.last_sync_status, 'FAILED')
        self.assertIn('sufficient permissions', conn.last_sync_error)

    def test_folders_are_private_to_owner_and_project_must_be_accessible(self):
        conn = self._connection()
        folder = self._folder(conn)
        self.assertEqual(len(self.client.get('/api/integrations/drive/folders/').data), 1)
        denied = self.client.patch(
            f'/api/integrations/drive/folders/{folder.id}/',
            {'sync_enabled': True, 'project': self.other_project.id}, format='json',
        )
        self.assertEqual(denied.status_code, 400)
        ok = self.client.patch(
            f'/api/integrations/drive/folders/{folder.id}/',
            {'project': self.project.id}, format='json',
        )
        self.assertEqual(ok.status_code, 200)
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get('/api/integrations/drive/folders/').data, [])
        denied = self.client.patch(
            f'/api/integrations/drive/folders/{folder.id}/',
            {'sync_enabled': False}, format='json',
        )
        self.assertEqual(denied.status_code, 404)
        connections = self.client.get('/api/integrations/drive/connections/')
        self.assertEqual(connections.data, [])

    def test_sync_does_not_reimport_document_deleted_in_knowledge(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        self._folder(conn, folder_id='F1', name='Project docs', project=self.project)

        def first_get(url, headers=None, params=None, timeout=None):
            params = params or {}
            if url.endswith('/files') and "mimeType = 'application/vnd.google-apps.folder'" in params.get('q', ''):
                return FakeResponse({'files': [{'id': 'F1', 'name': 'Project docs'}]})
            if url.endswith('/files') and "'F1'" in params.get('q', ''):
                return FakeResponse({'files': [self._file('FILE1', 'Spec.txt')]})
            if url.endswith('/files/FILE1') and params.get('alt') == 'media':
                return FakeResponse({}, content=b'Spec body')
            raise AssertionError((url, params))

        with mock.patch('integrations.drive_sync.requests.get', side_effect=first_get):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        doc = Document.objects.get(title='Spec.txt')
        deleted = self.client.delete(f'/api/knowledge/documents/{doc.id}/')
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(Document.objects.filter(pk=doc.id).exists())

        def changed_get(url, headers=None, params=None, timeout=None):
            params = params or {}
            if url.endswith('/files') and "mimeType = 'application/vnd.google-apps.folder'" in params.get('q', ''):
                return FakeResponse({'files': [{'id': 'F1', 'name': 'Project docs'}]})
            if url.endswith('/files') and "'F1'" in params.get('q', ''):
                return FakeResponse({'files': [self._file(
                    'FILE1', 'Spec.txt', modifiedTime='2026-12-29T10:00:00Z',
                )]})
            if url.endswith('/files/FILE1') and params.get('alt') == 'media':
                return FakeResponse({}, content=b'Changed body')
            raise AssertionError((url, params))

        with mock.patch('integrations.drive_sync.requests.get', side_effect=changed_get):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_created'], 0)
        self.assertEqual(res.data['summary']['documents_updated'], 0)
        self.assertEqual(res.data['summary']['files_skipped'], 1)
        link = GoogleDriveFile.objects.get(connection=conn, file_id='FILE1')
        self.assertEqual(link.document_id, doc.id)
        docs = Document.all_objects.filter(
            content_type__model='project', object_id=self.project.id,
        )
        self.assertEqual(docs.count(), 1)
        self.assertFalse(Document.objects.filter(pk=doc.id).exists())

    def test_sync_skips_blocked_upload_type(self):
        conn = self._connection(token_expires_at=timezone.now() + timedelta(hours=1))
        self._folder(conn, folder_id='F1', name='Project docs', project=self.project)

        def fake_get(url, headers=None, params=None, timeout=None):
            params = params or {}
            if url.endswith('/files') and "mimeType = 'application/vnd.google-apps.folder'" in params.get('q', ''):
                return FakeResponse({'files': [{'id': 'F1', 'name': 'Project docs'}]})
            if url.endswith('/files') and "'F1'" in params.get('q', ''):
                return FakeResponse({'files': [
                    self._file('HTML1', 'page.html', mimeType='text/html', size='13'),
                    self._file('EXE1', 'tool.exe', size='5'),
                ]})
            if url.endswith('/files/HTML1') and params.get('alt') == 'media':
                return FakeResponse({}, content=b'<html></html>')
            if url.endswith('/files/EXE1') and params.get('alt') == 'media':
                return FakeResponse({}, content=b'hello')
            raise AssertionError((url, params))

        with mock.patch('integrations.drive_sync.requests.get', side_effect=fake_get):
            res = self.client.post(f'/api/integrations/drive/connections/{conn.id}/sync/')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['summary']['documents_created'], 0)
        self.assertEqual(res.data['summary']['files_failed'], 2)
        documents = Document.objects.filter(
            content_type__model='project', object_id=self.project.id,
        )
        self.assertEqual(documents.count(), 0)
