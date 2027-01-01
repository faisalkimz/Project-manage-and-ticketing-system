import shutil
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Enterprise, User

from .models import Document


class DocumentVersionHistoryTests(APITestCase):
    """Documents keep a clear, company-scoped version chain with notes."""

    def setUp(self):
        self.tempdir = tempfile.mkdtemp()
        self.media_override = override_settings(MEDIA_ROOT=self.tempdir)
        self.media_override.enable()
        self.company = Enterprise.objects.create(
            name='Version Co', domain='version.test',
        )
        self.other_company = Enterprise.objects.create(
            name='Other Version Co', domain='other-version.test',
        )
        self.author = User.objects.create_user(
            username='version_author', email='author@version.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='version_colleague', email='colleague@version.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='version_outsider', email='out@other-version.test',
            password='Password123!', role='MEMBER', enterprise=self.other_company,
        )
        self.client.force_authenticate(user=self.author)
        created = self.client.post('/api/knowledge/documents/', {
            'title': 'Architecture spec',
            'description': 'Versioned file',
            'category': 'PROJECT_DOC',
            'file': SimpleUploadedFile(
                'spec.txt', b'version one', content_type='text/plain',
            ),
            'is_public': 'true',
        }, format='multipart')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.v1_id = created.data['id']

    def tearDown(self):
        self.media_override.disable()
        shutil.rmtree(self.tempdir, ignore_errors=True)

    def _upload_version(self, parent_id, name, content, note=''):
        data = {
            'file': SimpleUploadedFile(name, content, content_type='text/plain'),
        }
        if note:
            data['version_note'] = note
        return self.client.post(
            f'/api/knowledge/documents/{parent_id}/create_version/',
            data, format='multipart',
        )

    def test_versions_endpoint_lists_chain_with_notes_and_latest_flag(self):
        initial = self.client.get(f'/api/knowledge/documents/{self.v1_id}/')
        self.assertEqual(initial.status_code, status.HTTP_200_OK)
        self.assertEqual(initial.data['version'], 1)
        self.assertTrue(initial.data['is_latest'])

        v2 = self._upload_version(
            self.v1_id, 'spec-v2.txt', b'version two', 'Added diagrams',
        )
        self.assertEqual(v2.status_code, status.HTTP_201_CREATED, v2.data)
        self.assertEqual(v2.data['version'], 2)
        self.assertEqual(v2.data['parent_version'], self.v1_id)
        self.assertEqual(v2.data['version_note'], 'Added diagrams')
        self.assertTrue(v2.data['is_latest'])

        versions = self.client.get(
            f'/api/knowledge/documents/{self.v1_id}/versions/',
        )
        self.assertEqual(versions.status_code, status.HTTP_200_OK, versions.data)
        self.assertEqual([row['version'] for row in versions.data], [2, 1])
        self.assertEqual(versions.data[0]['version_note'], 'Added diagrams')
        self.assertTrue(versions.data[0]['is_latest'])
        self.assertFalse(versions.data[1]['is_latest'])
        self.assertTrue(versions.data[0]['file_url'])
        self.assertTrue(versions.data[1]['file_url'])
        self.assertEqual(
            versions.data[0]['uploaded_by_details']['username'],
            'version_author',
        )

        v1_file = Document.objects.get(pk=self.v1_id).file.open('rb')
        try:
            self.assertEqual(v1_file.read(), b'version one')
        finally:
            v1_file.close()
        v2_file = Document.objects.get(pk=v2.data['id']).file.open('rb')
        try:
            self.assertEqual(v2_file.read(), b'version two')
        finally:
            v2_file.close()

    def test_new_upload_uses_latest_parent_even_from_an_old_version(self):
        v2 = self._upload_version(
            self.v1_id, 'spec-v2.txt', b'version two', 'Second',
        )
        self.assertEqual(v2.status_code, status.HTTP_201_CREATED)
        v3 = self._upload_version(
            self.v1_id, 'spec-v3.txt', b'version three', 'Third',
        )
        self.assertEqual(v3.status_code, status.HTTP_201_CREATED, v3.data)
        self.assertEqual(v3.data['version'], 3)
        self.assertEqual(v3.data['parent_version'], v2.data['id'])
        versions = self.client.get(
            f'/api/knowledge/documents/{self.v1_id}/versions/',
        )
        self.assertEqual([row['version'] for row in versions.data], [3, 2, 1])

    def test_restore_old_version_creates_new_latest_copy(self):
        v2 = self._upload_version(
            self.v1_id, 'spec-v2.txt', b'version two', 'Second',
        )
        self.assertEqual(v2.status_code, status.HTTP_201_CREATED)
        restored = self.client.post(
            f'/api/knowledge/documents/{self.v1_id}/restore_version/',
            {'version_note': 'Back to v1'}, format='json',
        )
        self.assertEqual(restored.status_code, status.HTTP_201_CREATED, restored.data)
        self.assertEqual(restored.data['version'], 3)
        self.assertEqual(restored.data['parent_version'], v2.data['id'])
        self.assertEqual(restored.data['version_note'], 'Back to v1')
        self.assertTrue(restored.data['is_latest'])
        restored_doc = Document.objects.get(pk=restored.data['id'])
        old_doc = Document.objects.get(pk=self.v1_id)
        self.assertEqual(restored_doc.file.name, old_doc.file.name)
        self.assertEqual(restored_doc.file_size, old_doc.file_size)

        duplicate_latest = self.client.post(
            f'/api/knowledge/documents/{restored.data["id"]}/restore_version/',
            {}, format='json',
        )
        self.assertEqual(duplicate_latest.status_code, status.HTTP_400_BAD_REQUEST)

        versions = self.client.get(
            f'/api/knowledge/documents/{self.v1_id}/versions/',
        )
        self.assertEqual([row['version'] for row in versions.data], [3, 2, 1])
        self.assertTrue(versions.data[0]['is_latest'])
        self.assertFalse(versions.data[1]['is_latest'])

    def test_version_upload_keeps_sharing_and_versions_stay_private(self):
        shared = self.client.patch(
            f'/api/knowledge/documents/{self.v1_id}/',
            {'is_public': False, 'allowed_users': [self.colleague.id]},
            format='json',
        )
        self.assertEqual(shared.status_code, status.HTTP_200_OK, shared.data)
        v2 = self._upload_version(
            self.v1_id, 'spec-v2.txt', b'version two', 'Shared update',
        )
        self.assertEqual(v2.status_code, status.HTTP_201_CREATED)
        new_doc = Document.objects.get(pk=v2.data['id'])
        self.assertFalse(new_doc.is_public)
        self.assertTrue(new_doc.allowed_users.filter(pk=self.colleague.id).exists())

        self.client.force_authenticate(user=self.colleague)
        detail = self.client.get(f'/api/knowledge/documents/{v2.data["id"]}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        versions = self.client.get(
            f'/api/knowledge/documents/{self.v1_id}/versions/',
        )
        self.assertEqual(versions.status_code, status.HTTP_200_OK)
        self.assertEqual([row['version'] for row in versions.data], [2, 1])

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.get(
                f'/api/knowledge/documents/{self.v1_id}/versions/',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        restore = self.client.post(
            f'/api/knowledge/documents/{self.v1_id}/restore_version/',
            {}, format='json',
        )
        self.assertEqual(restore.status_code, status.HTTP_404_NOT_FOUND)

    def test_shared_reader_cannot_upload_or_restore_versions(self):
        shared = self.client.patch(
            f'/api/knowledge/documents/{self.v1_id}/',
            {'is_public': False, 'allowed_users': [self.colleague.id]},
            format='json',
        )
        self.assertEqual(shared.status_code, status.HTTP_200_OK, shared.data)
        uploader_view = self.client.get(
            f'/api/knowledge/documents/{self.v1_id}/',
        )
        self.assertTrue(uploader_view.data['can_manage'])

        self.client.force_authenticate(user=self.colleague)
        detail = self.client.get(f'/api/knowledge/documents/{self.v1_id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertFalse(detail.data['can_manage'])

        upload = self._upload_version(
            self.v1_id, 'hijack.txt', b'changed by reader', 'Reader edit',
        )
        self.assertEqual(upload.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Document.objects.filter(version=2).exists())

        restore = self.client.post(
            f'/api/knowledge/documents/{self.v1_id}/restore_version/',
            {}, format='json',
        )
        self.assertEqual(restore.status_code, status.HTTP_403_FORBIDDEN)
