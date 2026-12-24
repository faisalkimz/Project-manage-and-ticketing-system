from rest_framework import status
from rest_framework.test import APITestCase

from knowledge.models import WikiPage
from users.models import Enterprise, User
from .models import Project, Task


class FavouritesTests(APITestCase):
    def setUp(self):
        self.org = Enterprise.objects.create(name='Favourites Org', domain='favourites.test')
        self.other_org = Enterprise.objects.create(name='Other Favourites', domain='otherfavourites.test')
        self.member = User.objects.create_user(
            username='fav_member', email='member@favourites.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org,
        )
        self.colleague = User.objects.create_user(
            username='fav_colleague', email='colleague@favourites.test',
            password='Password123!', role='EMPLOYEE', enterprise=self.org,
        )
        self.outsider = User.objects.create_user(
            username='fav_outsider', email='out@otherfavourites.test',
            password='Password123!', role='ADMIN', enterprise=self.other_org,
        )

        self.starred = Project.objects.create(
            name='Starred project', key='STAR', created_by=self.colleague,
        )
        self.starred.members.add(self.member)
        self.starred.starred_by.add(self.member)

        self.watched = Project.objects.create(
            name='Watched project', key='WATCH', created_by=self.colleague,
        )
        self.watched.members.add(self.member)
        self.watched.watchers.add(self.member)

        self.archived = Project.objects.create(
            name='Archived project', key='ARCH', created_by=self.colleague,
            is_archived=True,
        )
        self.archived.members.add(self.member)
        self.archived.starred_by.add(self.member)
        self.archived.watchers.add(self.member)

        self.hidden = Project.objects.create(
            name='Private project', key='HIDE', created_by=self.colleague,
            visibility=Project.Visibility.PRIVATE,
        )

        self.watched_task = Task.objects.create(
            project=self.starred, title='Watch this task', key='STAR-1',
        )
        self.watched_task.watchers.add(self.member)

        self.archived_task = Task.objects.create(
            project=self.starred, title='Archived watched task', key='STAR-2',
            is_archived=True,
        )
        self.archived_task.watchers.add(self.member)

        self.hidden_task = Task.objects.create(
            project=self.hidden, title='Hidden watched task', key='HIDE-1',
        )
        self.hidden_task.watchers.add(self.member)

        self.pinned_page = WikiPage.objects.create(
            title='Pinned team page', slug='pinned-team-page', content='Hello',
            created_by=self.member, project=self.starred, is_public=True,
            is_pinned=True,
        )
        self.unpinned_page = WikiPage.objects.create(
            title='Normal team page', slug='normal-team-page', content='Hello',
            created_by=self.member, project=self.starred, is_public=True,
        )
        self.hidden_project_page = WikiPage.objects.create(
            title='Hidden project page', slug='hidden-project-page', content='Hello',
            created_by=self.colleague, project=self.hidden, is_public=True,
            is_pinned=True,
        )
        self.other_company_page = WikiPage.objects.create(
            title='Other company page', slug='other-company-page', content='Hello',
            created_by=self.outsider, is_public=True, is_pinned=True,
        )

    def test_favourites_lists_visible_items_for_the_caller(self):
        self.client.force_authenticate(self.member)
        res = self.client.get('/api/projects/favourites/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)

        self.assertEqual(
            [row['id'] for row in res.data['starred_projects']],
            [self.starred.id],
        )
        self.assertEqual(
            [row['id'] for row in res.data['watched_projects']],
            [self.watched.id],
        )
        self.assertEqual(
            [row['id'] for row in res.data['watched_tasks']],
            [self.watched_task.id],
        )
        self.assertEqual(res.data['watched_tasks'][0]['project'], {
            'id': self.starred.id, 'name': self.starred.name, 'key': self.starred.key,
        })
        self.assertEqual(
            [row['id'] for row in res.data['pinned_wiki_pages']],
            [self.pinned_page.id],
        )

    def test_favourites_requires_login(self):
        res = self.client.get('/api/projects/favourites/')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
