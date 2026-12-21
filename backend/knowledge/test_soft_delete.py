"""Soft delete and restore for documents and wiki pages, with company isolation."""
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import AuditLog
from knowledge.models import Document, WikiPage
from users.models import Enterprise, User


class KnowledgeSoftDeleteTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Knowledge Soft A', domain='knowledge-soft-a.test')
        self.company_b = Enterprise.objects.create(name='Knowledge Soft B', domain='knowledge-soft-b.test')
        self.owner_a = User.objects.create_user(
            username='knowledge_soft_owner_a', email='owner@knowledge-soft-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.uploader_a = User.objects.create_user(
            username='knowledge_soft_uploader_a', email='uploader@knowledge-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.member_a = User.objects.create_user(
            username='knowledge_soft_member_a', email='member@knowledge-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='knowledge_soft_outsider_b', email='admin@knowledge-soft-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.document_a = Document.objects.create(
            title='Company A document', uploaded_by=self.uploader_a, is_public=True,
        )
        self.document_b = Document.objects.create(
            title='Company B document', uploaded_by=self.outsider_b, is_public=True,
        )
        self.page_a = WikiPage.objects.create(
            title='Company A page', slug='company-a-page', content='A content',
            created_by=self.uploader_a, is_public=True,
        )
        self.page_b = WikiPage.objects.create(
            title='Company B page', slug='company-b-page', content='B content',
            created_by=self.outsider_b, is_public=True,
        )
        self.client.force_authenticate(user=self.uploader_a)

    def test_document_delete_hides_it_and_restore_brings_it_back(self):
        detail = f'/api/knowledge/documents/{self.document_a.id}/'
        res = self.client.delete(detail)
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        deleted = Document.all_objects.get(pk=self.document_a.id)
        self.assertIsNotNone(deleted.deleted_at)
        self.assertEqual(deleted.deleted_by, self.uploader_a)
        self.assertFalse(Document.objects.filter(pk=self.document_a.id).exists())
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        listed = self.client.get('/api/knowledge/documents/')
        self.assertNotIn(self.document_a.id, [row['id'] for row in listed.data])

        deleted_list = self.client.get('/api/knowledge/documents/deleted/')
        self.assertEqual(deleted_list.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in deleted_list.data], [self.document_a.id])
        self.assertEqual(deleted_list.data[0]['deleted_by_name'], self.uploader_a.username)
        self.assertTrue(deleted_list.data[0]['can_restore'])

        restored = self.client.post(f'{detail}restore/')
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        self.assertIsNone(Document.objects.get(pk=self.document_a.id).deleted_at)
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_200_OK)
        self.assertTrue(AuditLog.objects.filter(
            action='RESTORE_DOCUMENT', object_id=self.document_a.id,
        ).exists())

    def test_document_company_isolation_and_restore_permission(self):
        self.client.delete(f'/api/knowledge/documents/{self.document_a.id}/')

        self.client.force_authenticate(user=self.outsider_b)
        self.assertEqual(
            self.client.get('/api/knowledge/documents/deleted/').data, [],
        )
        denied = self.client.post(
            f'/api/knowledge/documents/{self.document_a.id}/restore/'
        )
        self.assertEqual(denied.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Document.all_objects.filter(
            pk=self.document_a.id, deleted_at__isnull=False,
        ).exists())

        self.client.delete(f'/api/knowledge/documents/{self.document_b.id}/')
        self.client.force_authenticate(user=self.uploader_a)
        listed = self.client.get('/api/knowledge/documents/deleted/')
        self.assertNotIn(self.document_b.id, [row['id'] for row in listed.data])
        denied_b = self.client.post(
            f'/api/knowledge/documents/{self.document_b.id}/restore/'
        )
        self.assertEqual(denied_b.status_code, status.HTTP_404_NOT_FOUND)

        # A company colleague who can see a public deleted document still
        # cannot restore it unless they uploaded it or are a company admin.
        self.client.force_authenticate(user=self.member_a)
        listed_member = self.client.get('/api/knowledge/documents/deleted/')
        self.assertEqual(listed_member.status_code, status.HTTP_200_OK)
        self.assertEqual(listed_member.data[0]['deleted_by_name'], self.uploader_a.username)
        self.assertFalse(listed_member.data[0]['can_restore'])
        denied_member = self.client.post(
            f'/api/knowledge/documents/{self.document_a.id}/restore/'
        )
        self.assertEqual(denied_member.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Document.all_objects.filter(
            pk=self.document_a.id, deleted_at__isnull=False,
        ).exists())

    def test_wiki_page_delete_hides_it_and_restore_brings_it_back(self):
        detail = f'/api/knowledge/wiki/{self.page_a.slug}/'
        res = self.client.delete(detail)
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        deleted = WikiPage.all_objects.get(pk=self.page_a.id)
        self.assertIsNotNone(deleted.deleted_at)
        self.assertEqual(deleted.deleted_by, self.uploader_a)
        self.assertFalse(WikiPage.objects.filter(pk=self.page_a.id).exists())
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        listed = self.client.get('/api/knowledge/wiki/')
        self.assertNotIn(self.page_a.id, [row['id'] for row in listed.data])

        deleted_list = self.client.get('/api/knowledge/wiki/deleted/')
        self.assertEqual(deleted_list.status_code, status.HTTP_200_OK)
        self.assertEqual([row['slug'] for row in deleted_list.data], [self.page_a.slug])
        self.assertEqual(deleted_list.data[0]['deleted_by_name'], self.uploader_a.username)
        self.assertTrue(deleted_list.data[0]['can_restore'])

        restored = self.client.post(f'{detail}restore/')
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        self.assertIsNone(WikiPage.objects.get(pk=self.page_a.id).deleted_at)
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_200_OK)
        self.assertTrue(AuditLog.objects.filter(
            action='RESTORE_WIKI_PAGE', object_id=self.page_a.id,
        ).exists())

    def test_wiki_page_company_isolation_and_slug_is_not_reused(self):
        self.client.delete(f'/api/knowledge/wiki/{self.page_a.slug}/')

        self.client.force_authenticate(user=self.outsider_b)
        self.assertEqual(
            self.client.get('/api/knowledge/wiki/deleted/').data, [],
        )
        denied = self.client.post(f'/api/knowledge/wiki/{self.page_a.slug}/restore/')
        self.assertEqual(denied.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(WikiPage.all_objects.filter(
            pk=self.page_a.id, deleted_at__isnull=False,
        ).exists())

        self.client.delete(f'/api/knowledge/wiki/{self.page_b.slug}/')
        self.client.force_authenticate(user=self.uploader_a)
        listed = self.client.get('/api/knowledge/wiki/deleted/')
        self.assertNotIn(self.page_b.slug, [row['slug'] for row in listed.data])
        denied_b = self.client.post(f'/api/knowledge/wiki/{self.page_b.slug}/restore/')
        self.assertEqual(denied_b.status_code, status.HTTP_404_NOT_FOUND)

        # A deleted page keeps its slug until it is restored.
        created = self.client.post('/api/knowledge/wiki/', {
            'title': 'Company A page', 'content': 'New page with the same title',
        }, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(created.data['slug'], 'company-a-page-1')
        restored = self.client.post(
            f'/api/knowledge/wiki/{self.page_a.slug}/restore/'
        )
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        self.assertTrue(WikiPage.objects.filter(slug='company-a-page').exists())
        self.assertTrue(WikiPage.objects.filter(slug='company-a-page-1').exists())

        # A colleague who can read the public page still cannot restore it.
        self.client.delete(f'/api/knowledge/wiki/{self.page_a.slug}/')
        self.client.force_authenticate(user=self.member_a)
        listed_member = self.client.get('/api/knowledge/wiki/deleted/')
        self.assertEqual(listed_member.status_code, status.HTTP_200_OK)
        self.assertEqual(listed_member.data[0]['deleted_by_name'], self.uploader_a.username)
        self.assertFalse(listed_member.data[0]['can_restore'])
        denied_member = self.client.post(
            f'/api/knowledge/wiki/{self.page_a.slug}/restore/'
        )
        self.assertEqual(denied_member.status_code, status.HTTP_403_FORBIDDEN)

    def test_cannot_restore_active_document_or_wiki_page(self):
        doc = self.client.post(f'/api/knowledge/documents/{self.document_a.id}/restore/')
        self.assertEqual(doc.status_code, status.HTTP_404_NOT_FOUND)
        page = self.client.post(f'/api/knowledge/wiki/{self.page_a.slug}/restore/')
        self.assertEqual(page.status_code, status.HTTP_404_NOT_FOUND)
