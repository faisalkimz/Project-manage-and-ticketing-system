"""The app directory shows the real state of each connection."""
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project
from users.models import Enterprise, User

from .models import (
    CalendarConnection, RepositoryConnection, SlackConnection,
)


class MarketplaceTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Market A', domain='market-a.test')
        self.other = Enterprise.objects.create(name='Market B', domain='market-b.test')
        self.user = User.objects.create_user(
            username='market_user', email='market@market-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='market_outsider', email='market@market-b.test',
            password='Password123!', role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(name='Market project', created_by=self.user)
        self.other_project = Project.objects.create(
            name='Other project', created_by=self.outsider,
        )
        self.client.force_authenticate(user=self.user)

    def _apps(self):
        res = self.client.get('/api/integrations/marketplace/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        return {app['slug']: app for app in res.data['apps']}

    @override_settings(EMAIL_CONFIGURED=False, VAPID_PUBLIC_KEY='', VAPID_PRIVATE_KEY='')
    def test_directory_lists_real_apps_and_default_states(self):
        res = self.client.get('/api/integrations/marketplace/')
        apps = {app['slug']: app for app in res.data['apps']}
        self.assertEqual(apps['github']['status'], 'not_connected')
        self.assertEqual(apps['jira']['status'], 'available')
        self.assertEqual(apps['rest-api']['status'], 'available')
        self.assertEqual(apps['email']['status'], 'needs_setup')
        self.assertEqual(apps['web-push']['status'], 'needs_setup')
        for app in apps.values():
            self.assertTrue(app['connect_path'].startswith('/'))
            self.assertTrue(app['summary'])
        self.assertEqual(
            sum(res.data['counts'].values()), len(apps),
        )

    def test_company_connections_mark_apps_connected(self):
        RepositoryConnection.objects.create(
            provider='GITHUB', project=self.project, repository='acme/app',
            token='token', created_by=self.user, enterprise=self.company,
        )
        SlackConnection.objects.create(
            user=self.user, access_token='xoxb-test', enterprise=self.company,
        )
        apps = self._apps()
        self.assertEqual(apps['github']['status'], 'connected')
        self.assertEqual(apps['gitlab']['status'], 'not_connected')
        self.assertEqual(apps['slack']['status'], 'connected')

    def test_another_company_connection_does_not_connect_the_app(self):
        RepositoryConnection.objects.create(
            provider='GITHUB', project=self.other_project, repository='other/app',
            token='token', created_by=self.outsider, enterprise=self.other,
        )
        SlackConnection.objects.create(
            user=self.outsider, access_token='xoxb-other', enterprise=self.other,
        )
        apps = self._apps()
        self.assertEqual(apps['github']['status'], 'not_connected')
        self.assertEqual(apps['slack']['status'], 'not_connected')

    def test_personal_calendar_and_drive_connections_belong_to_the_caller(self):
        CalendarConnection.objects.create(
            provider='GOOGLE', user=self.user, access_token='cal',
            enterprise=self.company,
        )
        apps = self._apps()
        self.assertEqual(apps['google-calendar']['status'], 'connected')
        self.assertEqual(apps['outlook-calendar']['status'], 'not_connected')
        self.client.force_authenticate(user=self.outsider)
        other_apps = self._apps()
        self.assertEqual(other_apps['google-calendar']['status'], 'not_connected')

    def test_anonymous_request_is_refused(self):
        self.client.force_authenticate(user=None)
        res = self.client.get('/api/integrations/marketplace/')
        self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))
