from django.contrib.contenttypes.models import ContentType
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project
from users.models import Enterprise, Team, User

from .models import Document, DocumentApproval, Folder, WikiPage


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


class FolderHierarchyTests(APITestCase):
    """Folders form a tree inside a project and stay inside the caller's company."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Folders A', domain='folders-a.test')
        self.company_b = Enterprise.objects.create(name='Folders B', domain='folders-b.test')
        self.member_a = User.objects.create_user(
            username='folder_member_a', email='member@folders-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague_a = User.objects.create_user(
            username='folder_colleague_a', email='colleague@folders-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='folder_outsider_b', email='outsider@folders-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.project_a = Project.objects.create(
            name='Folder Board', key='FLDA', created_by=self.member_a,
            visibility='PRIVATE',
        )
        self.project_a.members.add(self.member_a)
        self.second_project = Project.objects.create(
            name='Second Folder Board', key='FLDB', created_by=self.member_a,
            visibility='PRIVATE',
        )
        self.second_project.members.add(self.member_a)
        self.project_b = Project.objects.create(
            name='Foreign Folder Board', key='FLDC', created_by=self.outsider_b,
            visibility='PRIVATE',
        )
        self.project_b.members.add(self.outsider_b)
        self.url = '/api/knowledge/folders/'
        self.client.force_authenticate(user=self.member_a)

    def _create(self, **payload):
        data = {'name': 'Docs', 'project': self.project_a.id}
        data.update(payload)
        return self.client.post(self.url, data, format='json')

    def test_create_folder_and_subfolder(self):
        root = self._create(name='Docs')
        self.assertEqual(root.status_code, status.HTTP_201_CREATED, root.data)
        self.assertIsNone(root.data['parent_folder'])
        self.assertEqual(root.data['path'], 'Docs')

        child = self._create(name='Specs', parent_folder=root.data['id'])
        self.assertEqual(child.status_code, status.HTTP_201_CREATED, child.data)
        self.assertEqual(child.data['parent_folder'], root.data['id'])
        self.assertEqual(child.data['parent_name'], 'Docs')
        self.assertEqual(child.data['path'], 'Docs / Specs')

        detail = self.client.get(f'{self.url}{root.data["id"]}/')
        self.assertEqual(detail.data['subfolder_count'], 1)
        listed = self.client.get(f'{self.url}?project_id={self.project_a.id}')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {row['id'] for row in listed.data}, {root.data['id'], child.data['id']},
        )

    def test_subfolder_rules_refuse_cycles_and_other_projects(self):
        root = self._create(name='Root')
        child = self._create(name='Child', parent_folder=root.data['id'])
        other = self._create(name='Other', project=self.second_project.id)
        root_id, child_id = root.data['id'], child.data['id']

        self_parent = self.client.patch(
            f'{self.url}{root_id}/', {'parent_folder': root_id}, format='json',
        )
        self.assertEqual(self_parent.status_code, status.HTTP_400_BAD_REQUEST)

        cycle = self.client.patch(
            f'{self.url}{root_id}/', {'parent_folder': child_id}, format='json',
        )
        self.assertEqual(cycle.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('parent_folder', cycle.data)

        wrong_project = self._create(name='Cross', parent_folder=other.data['id'])
        self.assertEqual(wrong_project.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('parent_folder', wrong_project.data)

    def test_duplicate_sibling_names_are_refused(self):
        root = self._create(name='Docs')
        self.assertEqual(self._create(name='docs').status_code, status.HTTP_400_BAD_REQUEST)
        child = self._create(name='Docs', parent_folder=root.data['id'])
        self.assertEqual(child.status_code, status.HTTP_201_CREATED, child.data)
        second_root = self._create(name='Other')
        inside = self._create(
            name='Docs', parent_folder=second_root.data['id'],
        )
        self.assertEqual(inside.status_code, status.HTTP_201_CREATED, inside.data)

    def test_folders_stay_inside_the_company_and_project_scope(self):
        root = self._create(name='Private docs')
        root_id = root.data['id']
        foreign_project_folder = self.client.post(
            self.url, {'name': 'Foreign', 'project': self.project_b.id}, format='json',
        )
        self.assertEqual(foreign_project_folder.status_code, status.HTTP_403_FORBIDDEN)
        foreign_folder = Folder.objects.create(
            name='Foreign folder', project=self.project_b, created_by=self.outsider_b,
        )

        self.client.force_authenticate(user=self.outsider_b)
        listed = self.client.get(self.url)
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [row['id'] for row in listed.data], [foreign_folder.id],
        )
        self.assertEqual(
            self.client.get(f'{self.url}{root_id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                f'{self.url}{root_id}/', {'name': 'Hijacked'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        sneaky = self.client.post(self.url, {
            'name': 'Sneaky subfolder',
            'project': self.project_b.id,
            'parent_folder': root_id,
        }, format='json')
        self.assertIn(
            sneaky.status_code,
            (status.HTTP_400_BAD_REQUEST, status.HTTP_403_FORBIDDEN),
        )
        self.assertFalse(Folder.objects.filter(name='Sneaky subfolder').exists())

        # Same-company colleague without project access cannot see the folder.
        self.client.force_authenticate(user=self.colleague_a)
        self.assertEqual(self.client.get(self.url).data, [])
        self.assertEqual(
            self.client.get(f'{self.url}{root_id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        blocked = self.client.post(self.url, {
            'name': 'Colleague child',
            'project': self.project_a.id,
            'parent_folder': root_id,
        }, format='json')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Folder.objects.filter(name='Colleague child').exists())

    def test_shared_folder_cannot_get_a_subfolder_from_its_viewer(self):
        folder = Folder.objects.create(name='Shared', created_by=self.member_a)
        folder.allowed_users.add(self.colleague_a)

        self.client.force_authenticate(user=self.colleague_a)
        self.assertEqual(
            self.client.get(f'{self.url}{folder.id}/').status_code,
            status.HTTP_200_OK,
        )
        res = self.client.post(self.url, {
            'name': 'Viewer child', 'parent_folder': folder.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Folder.objects.filter(name='Viewer child').exists())

    def test_documents_can_be_uploaded_into_and_moved_between_folders(self):
        docs = self._create(name='Docs')
        specs = self._create(name='Specs', parent_folder=docs.data['id'])
        archive = self._create(name='Archive')
        docs_id, specs_id = docs.data['id'], specs.data['id']

        upload = self.client.post('/api/knowledge/documents/', {
            'title': 'Architecture notes', 'folder': docs_id,
        }, format='multipart')
        self.assertEqual(upload.status_code, status.HTTP_201_CREATED, upload.data)
        self.assertEqual(upload.data['folder'], docs_id)
        doc_id = upload.data['id']

        docs_detail = self.client.get(f'{self.url}{docs_id}/')
        self.assertEqual(docs_detail.data['document_count'], 1)

        moved = self.client.patch(
            f'/api/knowledge/documents/{doc_id}/',
            {'folder': specs_id}, format='json',
        )
        self.assertEqual(moved.status_code, status.HTTP_200_OK, moved.data)
        self.assertEqual(moved.data['folder'], specs_id)
        self.assertEqual(self.client.get(f'{self.url}{docs_id}/').data['document_count'], 0)
        self.assertEqual(self.client.get(f'{self.url}{specs_id}/').data['document_count'], 1)

        # A document cannot be moved into another company's folder.
        foreign_folder = Folder.objects.create(
            name='Foreign archive', created_by=self.outsider_b,
        )
        blocked = self.client.patch(
            f'/api/knowledge/documents/{doc_id}/',
            {'folder': foreign_folder.id}, format='json',
        )
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Document.objects.get(pk=doc_id).folder_id, specs_id)

        # Deleting a folder keeps its documents.
        deleted = self.client.delete(f'{self.url}{archive.data["id"]}/')
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        deleted_specs = self.client.delete(f'{self.url}{specs_id}/')
        self.assertEqual(deleted_specs.status_code, status.HTTP_204_NO_CONTENT)
        doc = Document.objects.get(pk=doc_id)
        self.assertIsNone(doc.folder_id)

    def test_unchanged_parent_is_allowed_on_update(self):
        root = self._create(name='Root')
        child = self._create(name='Child', parent_folder=root.data['id'])
        res = self.client.patch(
            f'{self.url}{child.data["id"]}/',
            {'parent_folder': root.data['id'], 'description': 'Updated'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['description'], 'Updated')


class DocumentApprovalTests(APITestCase):
    """Document approvals use real requests, manager decisions, and company scope."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='DocApprove A', domain='docap-a.test')
        self.org_b = Enterprise.objects.create(name='DocApprove B', domain='docap-b.test')
        self.admin = User.objects.create_user(
            username='docap_admin', email='admin@docap-a.test',
            password='Password123!', role='ADMIN', enterprise=self.org_a,
        )
        self.manager = User.objects.create_user(
            username='docap_manager', email='manager@docap-a.test',
            password='Password123!', role='MANAGER', enterprise=self.org_a,
        )
        self.member = User.objects.create_user(
            username='docap_member', email='member@docap-a.test',
            password='Password123!', role='MEMBER', enterprise=self.org_a,
        )
        self.guest = User.objects.create_user(
            username='docap_guest', email='guest@docap-a.test',
            password='Password123!', role='GUEST', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='docap_outsider', email='out@docap-b.test',
            password='Password123!', role='ADMIN', enterprise=self.org_b,
        )
        self.document = Document.objects.create(
            title='Security policy', uploaded_by=self.member, is_public=False,
        )
        self.url = '/api/knowledge/document-approvals/'
        self.client.force_authenticate(user=self.member)

    def _request(self, **payload):
        data = {'document': self.document.id, 'note': 'Please review'}
        data.update(payload)
        return self.client.post(self.url, data, format='json')

    def test_member_requests_and_manager_approves(self):
        created = self._request()
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(created.data['status'], 'PENDING')
        self.assertEqual(created.data['requested_by'], self.member.id)
        self.assertEqual(created.data['document_title'], 'Security policy')
        self.assertTrue(created.data['can_cancel'])
        self.assertFalse(created.data['can_decide'])
        approval_id = created.data['id']
        detail = f'{self.url}{approval_id}/'

        # The requester cannot approve their own request.
        own = self.client.post(
            f'{detail}approve/', {'note': 'Self'}, format='json',
        )
        self.assertEqual(own.status_code, status.HTTP_403_FORBIDDEN)

        # The manager can open the pending document and approve it.
        self.client.force_authenticate(user=self.manager)
        self.assertEqual(
            self.client.get(f'/api/knowledge/documents/{self.document.id}/').status_code,
            status.HTTP_200_OK,
        )
        listed = self.client.get(f'{self.url}?status=PENDING')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertIn(approval_id, [row['id'] for row in listed.data])
        self.assertTrue(listed.data[0]['can_decide'])
        approved = self.client.post(
            f'{detail}approve/', {'note': 'Looks good'}, format='json',
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK, approved.data)
        self.assertEqual(approved.data['status'], 'APPROVED')
        self.assertEqual(approved.data['decided_by'], self.manager.id)
        self.assertEqual(approved.data['decision_note'], 'Looks good')
        self.assertIsNotNone(approved.data['decided_at'])
        self.assertFalse(approved.data['can_decide'])
        from activity.models import AuditLog

        self.assertTrue(AuditLog.objects.filter(
            action='APPROVE_DOCUMENT', object_id=approval_id,
        ).exists())

        again = self.client.post(f'{detail}reject/', {}, format='json')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            DocumentApproval.objects.get(pk=approval_id).status, 'APPROVED',
        )

    def test_non_manager_cannot_decide_and_direct_change_is_refused(self):
        created = self._request()
        approval_id = created.data['id']
        detail = f'{self.url}{approval_id}/'

        self.client.force_authenticate(user=self.member)
        self.assertEqual(
            self.client.post(f'{detail}approve/', {}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.admin)
        self.assertEqual(
            self.client.patch(detail, {'status': 'APPROVED'}, format='json').status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            self.client.delete(detail).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            DocumentApproval.objects.get(pk=approval_id).status, 'PENDING',
        )

        rejected = self.client.post(
            f'{detail}reject/', {'note': 'Needs a version update'}, format='json',
        )
        self.assertEqual(rejected.status_code, status.HTTP_200_OK, rejected.data)
        self.assertEqual(rejected.data['status'], 'REJECTED')
        from activity.models import AuditLog

        self.assertTrue(AuditLog.objects.filter(
            action='REJECT_DOCUMENT', object_id=approval_id,
        ).exists())

    def test_duplicate_pending_is_refused_and_requester_can_cancel(self):
        first = self._request()
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        duplicate = self._request(note='Again')
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)

        approval_id = first.data['id']
        detail = f'{self.url}{approval_id}/'
        self.client.force_authenticate(user=self.manager)
        self.assertEqual(
            self.client.post(f'{detail}cancel/', {}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.member)
        cancelled = self.client.post(f'{detail}cancel/', {}, format='json')
        self.assertEqual(cancelled.status_code, status.HTTP_200_OK, cancelled.data)
        self.assertEqual(cancelled.data['status'], 'CANCELLED')
        self.assertEqual(
            self.client.post(f'{detail}cancel/', {}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        resubmitted = self._request(note='Resubmitted')
        self.assertEqual(resubmitted.status_code, status.HTTP_201_CREATED, resubmitted.data)

    def test_guest_cannot_request_and_other_company_cannot_read_or_decide(self):
        created = self._request()
        approval_id = created.data['id']
        detail = f'{self.url}{approval_id}/'

        guest_document = Document.objects.create(
            title='Guest visible policy', uploaded_by=self.admin, is_public=True,
        )
        self.client.force_authenticate(user=self.guest)
        guest_request = self._request(document=guest_document.id)
        self.assertEqual(guest_request.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(self.url).data, [])
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.post(f'{detail}approve/', {}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(f'{detail}cancel/', {}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(self.url, {
                'document': self.document.id, 'note': 'Foreign request',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(f'/api/knowledge/documents/{self.document.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertFalse(
            DocumentApproval.objects.filter(note='Foreign request').exists()
        )

    def test_company_manager_cannot_decide_outside_their_company(self):
        outsider_approval = DocumentApproval.objects.create(
            document=Document.objects.create(
                title='Foreign policy', uploaded_by=self.outsider,
            ),
            requested_by=self.outsider,
            note='Our request',
        )
        self.client.force_authenticate(user=self.admin)
        detail = f'{self.url}{outsider_approval.id}/'
        self.assertEqual(self.client.get(self.url).data, [])
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.post(f'{detail}approve/', {}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        outsider_approval.refresh_from_db()
        self.assertEqual(outsider_approval.status, 'PENDING')
