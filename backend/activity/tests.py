from django.contrib.contenttypes.models import ContentType
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from knowledge.models import Document
from users.models import Enterprise, User

from .models import Attachment, Comment


class CommentAttachmentAdminScopeTests(APITestCase):
    """An admin moderates comments/attachments inside their own company only."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Company A', domain='a.test')
        self.company_b = Enterprise.objects.create(name='Company B', domain='b.test')
        self.admin_a = User.objects.create_user(
            username='admin_a', email='admin_a@a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.admin_b = User.objects.create_user(
            username='admin_b', email='admin_b@b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.author_b = User.objects.create_user(
            username='author_b', email='author_b@b.test', password='Password123!',
            role='MEMBER', enterprise=self.company_b,
        )
        # A public document in company B is visible to everyone, so the review
        # reaches the comment itself rather than being filtered out first.
        self.document = Document.objects.create(
            title='Shared runbook', uploaded_by=self.author_b, is_public=True,
        )
        self.doc_ct = ContentType.objects.get_for_model(Document)

    def test_comment_edit_and_delete_are_company_scoped(self):
        comment = Comment.objects.create(
            user=self.author_b, text='Internal note',
            content_type=self.doc_ct, object_id=self.document.id,
        )
        detail = f'/api/activity/comments/{comment.id}/'
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(
            self.client.patch(detail, {'text': 'hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(
            self.client.patch(detail, {'text': 'moderated'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_204_NO_CONTENT)

    def test_attachment_edit_and_delete_are_company_scoped(self):
        attachment = Attachment.objects.create(
            file=SimpleUploadedFile('note.txt', b'hello'),
            uploaded_by=self.author_b,
            content_type=self.doc_ct, object_id=self.document.id,
        )
        detail = f'/api/activity/attachments/{attachment.id}/'
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_204_NO_CONTENT)
