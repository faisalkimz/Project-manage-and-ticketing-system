from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Enterprise, User, Workspace

from .models import Project, ProjectFolder


class ProjectFolderTests(APITestCase):
    """Folders group projects in a folder tree inside one workspace."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='FolderOrg', domain='folder.org')
        self.other_enterprise = Enterprise.objects.create(name='OtherFolderOrg', domain='other-folder.org')
        self.admin = User.objects.create_user(
            username='folder_admin', email='admin@folder.org',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.member = User.objects.create_user(
            username='folder_member', email='member@folder.org',
            password='Password123!', role='MEMBER', enterprise=self.enterprise,
        )
        self.guest = User.objects.create_user(
            username='folder_guest', email='guest@folder.org',
            password='Password123!', role='GUEST', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='folder_outsider', email='admin@other-folder.org',
            password='Password123!', role='ADMIN', enterprise=self.other_enterprise,
        )
        self.workspace = Workspace.objects.create(
            name='Main WS', slug='main-ws', owner=self.admin,
            enterprise=self.enterprise,
        )
        self.other_workspace = Workspace.objects.create(
            name='Second WS', slug='second-ws', owner=self.admin,
            enterprise=self.enterprise,
        )
        self.client.force_authenticate(user=self.admin)

    def _create_folder(self, name='Engineering', parent=None, workspace=None, user=None):
        if user is not None:
            self.client.force_authenticate(user=user)
        payload = {
            'name': name,
            'workspace': (workspace or self.workspace).id,
        }
        if parent is not None:
            payload['parent'] = parent.id
        return self.client.post('/api/projects/folders/', payload, format='json')

    def _create_project(self, name, folder=None, workspace=None):
        payload = {
            'name': name,
            'workspace': (workspace or self.workspace).id,
        }
        if folder is not None:
            payload['folder'] = folder.id
        return self.client.post('/api/projects/projects/', payload, format='json')

    def test_create_folder_tree_and_list_by_workspace(self):
        res = self._create_folder('Engineering')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        root = ProjectFolder.objects.get(pk=res.data['id'])
        self.assertEqual(root.enterprise, self.enterprise)
        self.assertEqual(root.workspace, self.workspace)
        self.assertEqual(root.created_by, self.admin)

        child = self._create_folder('Platform', parent=root)
        self.assertEqual(child.status_code, status.HTTP_201_CREATED)
        self.assertEqual(child.data['parent'], root.id)
        self.assertEqual(child.data['parent_name'], 'Engineering')

        listed = self.client.get(f'/api/projects/folders/?workspace={self.workspace.id}')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        rows = listed.data if isinstance(listed.data, list) else listed.data['results']
        self.assertEqual({row['name'] for row in rows}, {'Engineering', 'Platform'})

        other = self.client.get(f'/api/projects/folders/?workspace={self.other_workspace.id}')
        other_rows = other.data if isinstance(other.data, list) else other.data['results']
        self.assertEqual(other_rows, [])

    def test_duplicate_name_and_folder_loop_are_refused(self):
        root = self._create_folder('Engineering').data
        duplicate = self._create_folder('engineering')
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)

        child = self._create_folder('Platform', parent=ProjectFolder.objects.get(pk=root['id']))
        child_id = child.data['id']
        loop = self.client.patch(
            f'/api/projects/folders/{root["id"]}/',
            {'parent': child_id}, format='json',
        )
        self.assertEqual(loop.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            self.client.patch(
                f'/api/projects/folders/{root["id"]}/',
                {'parent': root['id']}, format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_parent_must_be_in_the_same_workspace(self):
        root = self._create_folder('Engineering').data
        other = self._create_folder('Elsewhere', workspace=self.other_workspace).data
        res = self.client.post('/api/projects/folders/', {
            'name': 'Child', 'parent': root['id'], 'workspace': self.other_workspace.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotEqual(root['workspace'], other['workspace'])

    def test_project_moves_into_folder_and_filters(self):
        folder = ProjectFolder.objects.get(pk=self._create_folder('Engineering').data['id'])
        created = self._create_project('Folder Project', folder=folder)
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data['folder'], folder.id)
        self.assertEqual(created.data['folder_details']['name'], 'Engineering')
        project_id = created.data['id']

        unfiled = self._create_project('Loose Project')
        self.assertEqual(unfiled.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(unfiled.data['folder'])

        in_folder = self.client.get(
            f'/api/projects/projects/?workspace={self.workspace.id}&folder={folder.id}',
        )
        self.assertEqual(in_folder.status_code, status.HTTP_200_OK)
        rows = in_folder.data if isinstance(in_folder.data, list) else in_folder.data['results']
        self.assertEqual([row['id'] for row in rows], [project_id])

        loose = self.client.get(
            f'/api/projects/projects/?workspace={self.workspace.id}&unfiled=1',
        )
        loose_rows = loose.data if isinstance(loose.data, list) else loose.data['results']
        self.assertEqual([row['id'] for row in loose_rows], [unfiled.data['id']])

        # Move the loose project into the folder with a normal project update.
        moved = self.client.patch(
            f'/api/projects/projects/{unfiled.data["id"]}/',
            {'folder': folder.id}, format='json',
        )
        self.assertEqual(moved.status_code, status.HTTP_200_OK)
        self.assertEqual(moved.data['folder'], folder.id)

        # Taking the project out of the folder keeps the project.
        cleared = self.client.patch(
            f'/api/projects/projects/{project_id}/',
            {'folder': None}, format='json',
        )
        self.assertEqual(cleared.status_code, status.HTTP_200_OK)
        self.assertIsNone(cleared.data['folder'])

    def test_folder_from_another_workspace_is_refused_on_project(self):
        folder = self._create_folder('Elsewhere', workspace=self.other_workspace).data
        res = self._create_project('Wrong WS Project', folder=ProjectFolder.objects.get(pk=folder['id']))
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Project.objects.filter(name='Wrong WS Project').exists())

    def test_delete_folder_keeps_projects(self):
        folder = ProjectFolder.objects.get(pk=self._create_folder('Engineering').data['id'])
        project = Project.objects.get(pk=self._create_project('Folder Project', folder=folder).data['id'])
        child = ProjectFolder.objects.get(
            pk=self._create_folder('Platform', parent=folder).data['id'],
        )
        res = self.client.delete(f'/api/projects/folders/{folder.id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        project.refresh_from_db()
        child.refresh_from_db()
        self.assertIsNone(project.folder)
        self.assertIsNone(child.parent)

    def test_company_isolation_and_guest_scope(self):
        folder = ProjectFolder.objects.get(pk=self._create_folder('Engineering').data['id'])
        shared = Project.objects.get(pk=self._create_project('Shared Project', folder=folder).data['id'])
        other_folder = ProjectFolder.objects.create(
            name='Other Co', enterprise=self.other_enterprise, workspace=None,
        )

        # Another company cannot list, change or delete these folders.
        self.client.force_authenticate(user=self.outsider)
        listed = self.client.get('/api/projects/folders/')
        rows = listed.data if isinstance(listed.data, list) else listed.data['results']
        self.assertNotIn(folder.id, {row['id'] for row in rows})
        self.assertEqual(
            self.client.patch(
                f'/api/projects/folders/{folder.id}/', {'name': 'Hijack'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/projects/folders/{folder.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # The admin cannot file a project into another company's folder.
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(
            self.client.patch(
                f'/api/projects/projects/{shared.id}/',
                {'folder': other_folder.id}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # A guest cannot manage folders and only sees folders of shared projects.
        self.assertEqual(
            self._create_folder('Guest Folder', user=self.guest).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.guest_project = Project.objects.create(
            name='Guest Project', key='GST', created_by=self.admin,
            visibility=Project.Visibility.PRIVATE,
            workspace=self.workspace, folder=folder,
        )
        self.guest_project.members.add(self.guest)
        self.client.force_authenticate(user=self.guest)
        guest_folders = self.client.get(f'/api/projects/folders/?workspace={self.workspace.id}')
        guest_rows = guest_folders.data if isinstance(guest_folders.data, list) else guest_folders.data['results']
        self.assertEqual([row['id'] for row in guest_rows], [folder.id])
        detail = self.client.get(f'/api/projects/projects/{self.guest_project.id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data['folder_details']['name'], 'Engineering')
        self.assertEqual(
            self.client.patch(
                f'/api/projects/projects/{self.guest_project.id}/',
                {'folder': None}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
