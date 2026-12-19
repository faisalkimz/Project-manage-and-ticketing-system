"""Pinning and restoring a wiki page need edit rights, not just read rights."""
from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Enterprise, User

from .models import WikiPage, WikiPageVersion


class WikiPagePermissionTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Wiki A', domain='wiki-a.test')
        self.company_b = Enterprise.objects.create(name='Wiki B', domain='wiki-b.test')
        self.author = User.objects.create_user(
            username='wiki_author', email='author@wiki-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.reader = User.objects.create_user(
            username='wiki_reader', email='reader@wiki-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.editor = User.objects.create_user(
            username='wiki_editor', email='editor@wiki-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='wiki_outsider', email='user@wiki-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.page = WikiPage.objects.create(
            title='Runbook', slug='runbook', content='Current steps',
            created_by=self.author, last_edited_by=self.author, is_public=True,
        )
        self.page.allowed_editors.add(self.editor)
        self.old_version = WikiPageVersion.objects.create(
            page=self.page, content='Old steps', edited_by=self.author,
        )

    def test_reader_can_read_but_not_pin_or_restore(self):
        self.client.force_authenticate(user=self.reader)
        listed = self.client.get('/api/knowledge/wiki/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertIn('Runbook', [row['title'] for row in listed.data['results']]
                      if isinstance(listed.data, dict) else [row['title'] for row in listed.data])
        detail = self.client.get('/api/knowledge/wiki/runbook/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)

        res = self.client.post('/api/knowledge/wiki/runbook/toggle_pin/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        res = self.client.post(
            '/api/knowledge/wiki/runbook/restore_version/',
            {'version_id': self.old_version.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.page.refresh_from_db()
        self.assertFalse(self.page.is_pinned)
        self.assertEqual(self.page.content, 'Current steps')

    def test_author_and_editor_can_pin_and_restore(self):
        self.client.force_authenticate(user=self.editor)
        self.assertEqual(
            self.client.post('/api/knowledge/wiki/runbook/toggle_pin/').status_code,
            status.HTTP_200_OK,
        )
        res = self.client.post(
            '/api/knowledge/wiki/runbook/restore_version/',
            {'version_id': self.old_version.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.page.refresh_from_db()
        self.assertTrue(self.page.is_pinned)
        self.assertEqual(self.page.content, 'Old steps')

        self.client.force_authenticate(user=self.author)
        self.assertEqual(
            self.client.post('/api/knowledge/wiki/runbook/toggle_pin/').status_code,
            status.HTTP_200_OK,
        )
        self.page.refresh_from_db()
        self.assertFalse(self.page.is_pinned)

    def test_other_company_cannot_read_or_change_the_page(self):
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.get('/api/knowledge/wiki/runbook/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post('/api/knowledge/wiki/runbook/toggle_pin/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        res = self.client.post(
            '/api/knowledge/wiki/runbook/restore_version/',
            {'version_id': self.old_version.id}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.page.refresh_from_db()
        self.assertFalse(self.page.is_pinned)
        self.assertEqual(self.page.content, 'Current steps')
