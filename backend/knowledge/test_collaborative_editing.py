from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Enterprise, User

from .models import WikiPage, WikiPageVersion


class WikiCollaborativeEditingTests(APITestCase):
    """Shared wiki editing uses edit revisions to detect stale drafts."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(
            name='Collab A', domain='collab-a.test',
        )
        self.company_b = Enterprise.objects.create(
            name='Collab B', domain='collab-b.test',
        )
        self.author = User.objects.create_user(
            username='collab_author', email='author@collab-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.editor = User.objects.create_user(
            username='collab_editor', email='editor@collab-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='collab_outsider', email='out@collab-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.page = WikiPage.objects.create(
            title='Live runbook', slug='live-runbook', content='First line.',
            created_by=self.author, last_edited_by=self.author, is_public=True,
        )
        self.page.allowed_editors.add(self.editor)
        WikiPageVersion.objects.create(
            page=self.page, content=self.page.content, edited_by=self.author,
        )
        self.url = '/api/knowledge/wiki/live-runbook/'

    def test_revision_starts_at_one_and_increments_on_update(self):
        self.client.force_authenticate(user=self.author)
        detail = self.client.get(self.url)
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data['edit_revision'], 1)

        res = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Second line.',
            'expected_revision': 1, 'change_summary': 'Manual save',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['edit_revision'], 2)
        self.assertEqual(res.data['content'], 'Second line.')

    def test_stale_revision_returns_conflict_and_keeps_latest_content(self):
        self.client.force_authenticate(user=self.author)
        saved = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Author latest.',
            'expected_revision': 1,
        }, format='json')
        self.assertEqual(saved.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.editor)
        conflict = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Editor stale draft.',
            'expected_revision': 1,
        }, format='json')
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(conflict.data['code'], 'edit_conflict')
        self.assertEqual(conflict.data['current_revision'], 2)
        self.assertEqual(conflict.data['current']['content'], 'Author latest.')
        self.page.refresh_from_db()
        self.assertEqual(self.page.content, 'Author latest.')
        self.assertEqual(self.page.edit_revision, 2)

    def test_editor_can_save_on_top_of_latest_revision(self):
        self.client.force_authenticate(user=self.author)
        self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Author latest.',
            'expected_revision': 1,
        }, format='json')

        self.client.force_authenticate(user=self.editor)
        res = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Merged by editor.',
            'expected_revision': 2,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['content'], 'Merged by editor.')
        self.assertEqual(res.data['edit_revision'], 3)

    def test_autosave_skips_versions_and_final_save_records_one(self):
        self.client.force_authenticate(user=self.author)
        autosave = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Draft while typing.',
            'expected_revision': 1, 'autosave': True,
        }, format='json')
        self.assertEqual(autosave.status_code, status.HTTP_200_OK, autosave.data)
        self.assertEqual(autosave.data['edit_revision'], 2)
        self.assertEqual(self.page.versions.count(), 1)

        final = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Draft while typing.',
            'expected_revision': 2, 'change_summary': 'Finished editing',
        }, format='json')
        self.assertEqual(final.status_code, status.HTTP_200_OK, final.data)
        self.assertEqual(final.data['edit_revision'], 3)
        self.assertEqual(self.page.versions.count(), 2)
        self.assertEqual(
            self.page.versions.first().content, 'Draft while typing.',
        )

    def test_conflict_resolution_keeps_teammates_autosaved_draft(self):
        self.client.force_authenticate(user=self.author)
        autosave = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Author autosaved draft.',
            'expected_revision': 1, 'autosave': True,
        }, format='json')
        self.assertEqual(autosave.status_code, status.HTTP_200_OK, autosave.data)
        self.assertEqual(self.page.versions.count(), 1)

        self.client.force_authenticate(user=self.editor)
        resolved = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'Editor saved on top.',
            'expected_revision': 2,
            'change_summary': 'Saved local draft on top of a teammate update',
        }, format='json')
        self.assertEqual(resolved.status_code, status.HTTP_200_OK, resolved.data)
        self.assertEqual(resolved.data['edit_revision'], 3)

        versions = list(self.page.versions.order_by('created_at', 'id'))
        self.assertEqual(
            [version.content for version in versions],
            ['First line.', 'Author autosaved draft.', 'Editor saved on top.'],
        )
        kept = versions[1]
        self.assertEqual(kept.edited_by_id, self.author.id)
        self.assertIn('Autosaved draft kept', kept.change_summary)
        self.assertEqual(versions[-1].edited_by_id, self.editor.id)

    def test_restore_version_checks_revision_and_increments_it(self):
        old = WikiPageVersion.objects.create(
            page=self.page, content='Old version.', edited_by=self.author,
        )
        self.client.force_authenticate(user=self.author)
        changed = self.client.patch(self.url, {
            'title': 'Live runbook', 'content': 'New version.',
            'expected_revision': 1,
        }, format='json')
        self.assertEqual(changed.status_code, status.HTTP_200_OK)

        stale = self.client.post(
            f'{self.url}restore_version/',
            {'version_id': old.id, 'expected_revision': 1}, format='json',
        )
        self.assertEqual(stale.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(stale.data['current']['content'], 'New version.')

        restored = self.client.post(
            f'{self.url}restore_version/',
            {'version_id': old.id, 'expected_revision': 2}, format='json',
        )
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        self.assertEqual(restored.data['content'], 'Old version.')
        self.assertEqual(restored.data['edit_revision'], 3)

    def test_wiki_presence_is_scoped_to_page_visibility(self):
        self.client.force_authenticate(user=self.editor)
        own = self.client.post('/api/collaboration/presence/', {
            'current_page': '/knowledge',
            'context_type': 'wiki', 'context_id': self.page.id,
        }, format='json')
        self.assertEqual(own.status_code, status.HTTP_200_OK, own.data)
        row = next(r for r in own.data['users'] if r['id'] == self.editor.id)
        self.assertEqual(row['context_type'], 'wiki')
        self.assertEqual(row['context_id'], self.page.id)

        self.client.force_authenticate(user=self.outsider)
        blocked = self.client.post('/api/collaboration/presence/', {
            'current_page': '/knowledge',
            'context_type': 'wiki', 'context_id': self.page.id,
        }, format='json')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
