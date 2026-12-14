from django.contrib.contenttypes.models import ContentType
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project
from users.models import Enterprise, Team, User

from .models import Document, Folder, WikiPage


class KnowledgeSharingScopeTests(APITestCase):
    """Knowledge items may only target our projects and our company's people."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Knowledge A', domain='know-a.test')
        self.company_b = Enterprise.objects.create(name='Knowledge B', domain='know-b.test')
        self.member_a = User.objects.create_user(
            username='know_member_a', email='member@know-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague_a = User.objects.create_user(
            username='know_colleague_a', email='colleague@know-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='know_outsider_b', email='outsider@know-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.team_a = Team.objects.create(name='Knowledge Team', enterprise=self.company_a)
        self.team_a.members.add(self.member_a)
        self.project_a = Project.objects.create(
            name='Knowledge Board', key='KNWA', created_by=self.member_a,
            visibility='PRIVATE', team=self.team_a,
        )
        self.project_a.members.add(self.member_a)
        self.project_b = Project.objects.create(
            name='Foreign Board', key='KNWB', created_by=self.outsider_b,
            visibility='PRIVATE',
        )
        self.project_b.members.add(self.outsider_b)
        self.client.force_authenticate(user=self.member_a)

    # --- wiki pages -------------------------------------------------------

    def test_wiki_cannot_target_another_companys_project(self):
        res = self.client.post('/api/knowledge/wiki/', {
            'title': 'Injected page', 'content': 'payload',
            'project': self.project_b.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(WikiPage.objects.filter(title='Injected page').exists())

    def test_wiki_can_target_an_own_project(self):
        res = self.client.post('/api/knowledge/wiki/', {
            'title': 'Board page', 'content': 'ours',
            'project': self.project_a.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(WikiPage.objects.get(id=res.data['id']).project_id, self.project_a.id)

    def test_wiki_cannot_share_with_another_companys_user(self):
        res = self.client.post('/api/knowledge/wiki/', {
            'title': 'Leaky page', 'content': 'x',
            'allowed_viewers': [self.outsider_b.id],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        res = self.client.post('/api/knowledge/wiki/', {
            'title': 'Leaky editors', 'content': 'x',
            'allowed_editors': [self.outsider_b.id],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_wiki_can_share_with_a_colleague(self):
        res = self.client.post('/api/knowledge/wiki/', {
            'title': 'Team page', 'content': 'x',
            'allowed_viewers': [self.colleague_a.id],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        page = WikiPage.objects.get(id=res.data['id'])
        self.assertTrue(page.allowed_viewers.filter(id=self.colleague_a.id).exists())

    def test_wiki_edit_cannot_widen_sharing_outside_the_company(self):
        page = WikiPage.objects.create(
            title='Existing', slug='existing', content='x', created_by=self.member_a,
        )
        res = self.client.patch(
            f'/api/knowledge/wiki/{page.slug}/',
            {'allowed_editors': [self.outsider_b.id]}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(page.allowed_editors.exists())

    def _wiki_ids(self):
        res = self.client.get('/api/knowledge/wiki/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        return [row['id'] for row in res.data]

    def test_wiki_list_hides_another_companys_public_page(self):
        page = WikiPage.objects.create(
            title='Foreign runbook', slug='foreign-runbook', content='secret',
            created_by=self.outsider_b, is_public=True,
        )
        self.assertNotIn(page.id, self._wiki_ids())
        self.assertEqual(
            self.client.get(f'/api/knowledge/wiki/{page.slug}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_wiki_list_shows_a_colleagues_public_page(self):
        page = WikiPage.objects.create(
            title='Team runbook', slug='team-runbook', content='how we deploy',
            created_by=self.colleague_a, is_public=True,
        )
        self.assertIn(page.id, self._wiki_ids())

    def test_wiki_page_stays_private_when_accounts_have_no_company(self):
        lonely = User.objects.create_user(
            username='know_lonely', email='lonely@one.test',
            password='Password123!', role='MEMBER',
        )
        stranger = User.objects.create_user(
            username='know_stranger', email='stranger@two.test',
            password='Password123!', role='MEMBER',
        )
        page = WikiPage.objects.create(
            title='Private notebook', slug='private-notebook', content='x',
            created_by=stranger, is_public=True,
        )
        self.client.force_authenticate(user=lonely)
        self.assertEqual(self._wiki_ids(), [])
        self.assertEqual(
            self.client.get('/api/knowledge/wiki/private-notebook/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        # Its own author still sees it.
        self.client.force_authenticate(user=stranger)
        self.assertIn(page.id, self._wiki_ids())

    # --- documents --------------------------------------------------------

    def test_document_cannot_attach_to_another_companys_project(self):
        project_ct = ContentType.objects.get_for_model(Project)
        res = self.client.post('/api/knowledge/documents/', {
            'title': 'Injected doc',
            'content_type': project_ct.id,
            'object_id': self.project_b.id,
        }, format='multipart')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Document.objects.filter(title='Injected doc').exists())

    def test_document_can_attach_to_a_visible_project(self):
        project_ct = ContentType.objects.get_for_model(Project)
        res = self.client.post('/api/knowledge/documents/', {
            'title': 'Our doc',
            'content_type': project_ct.id,
            'object_id': self.project_a.id,
        }, format='multipart')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

    def test_document_cannot_share_with_another_companys_user(self):
        res = self.client.post('/api/knowledge/documents/', {
            'title': 'Leaky doc',
            'allowed_users': [self.outsider_b.id],
        }, format='multipart')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_document_permission_update_stays_in_company(self):
        document = Document.objects.create(title='Doc', uploaded_by=self.member_a)
        # Documents are uploaded as multipart, so the view only parses multipart.
        res = self.client.patch(
            f'/api/knowledge/documents/{document.id}/',
            {'allowed_users': [self.outsider_b.id]}, format='multipart',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(document.allowed_users.exists())

        allowed = self.client.patch(
            f'/api/knowledge/documents/{document.id}/',
            {'allowed_users': [self.colleague_a.id]}, format='multipart',
        )
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)
        self.assertTrue(document.allowed_users.filter(id=self.colleague_a.id).exists())

    def test_document_permission_patch_accepts_json(self):
        """The knowledge page sends the permission dialog as JSON."""
        document = Document.objects.create(title='Doc', uploaded_by=self.member_a)
        detail = f'/api/knowledge/documents/{document.id}/'

        res = self.client.patch(
            detail, {'is_public': False, 'allowed_users': [self.colleague_a.id]},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(document.allowed_users.filter(id=self.colleague_a.id).exists())

        blocked = self.client.patch(
            detail, {'allowed_users': [self.outsider_b.id]}, format='json',
        )
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

    # --- folders ----------------------------------------------------------

    def test_folder_cannot_target_foreign_project_or_users(self):
        res = self.client.post('/api/knowledge/folders/', {
            'name': 'Foreign folder', 'project': self.project_b.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        res = self.client.post('/api/knowledge/folders/', {
            'name': 'Leaky folder', 'allowed_users': [self.outsider_b.id],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_shared_folder_is_read_only_for_the_people_it_is_shared_with(self):
        folder = Folder.objects.create(name='Shared folder', created_by=self.member_a)
        folder.allowed_users.add(self.colleague_a)
        self.client.force_authenticate(user=self.colleague_a)

        detail = f'/api/knowledge/folders/{folder.id}/'
        self.assertEqual(
            self.client.patch(detail, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN)
        folder.refresh_from_db()
        self.assertEqual(folder.name, 'Shared folder')

    def test_creator_can_still_manage_their_folder(self):
        res = self.client.post('/api/knowledge/folders/', {'name': 'Mine'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        detail = f"/api/knowledge/folders/{res.data['id']}/"
        self.assertEqual(
            self.client.patch(detail, {'name': 'Renamed'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_204_NO_CONTENT)
