import base64
import json
from datetime import timedelta
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task
from users.models import Enterprise, User

from .models import ExternalIssueLink, ImportJob, RepositoryConnection


class FakeResponse:
    def __init__(self, data, status_code=200):
        self.status_code = status_code
        self._data = data
        self.text = json.dumps(data)

    def json(self):
        return self._data


class RepositorySyncTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Sync Co', domain='sync.test')
        self.other_enterprise = Enterprise.objects.create(name='Other Co', domain='other-sync.test')
        self.owner = User.objects.create_user(
            username='sync_owner', email='owner@sync.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.viewer = User.objects.create_user(
            username='sync_viewer', email='viewer@sync.test', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='sync_outsider', email='outsider@other-sync.test', password='Password123!',
            role='ADMIN', enterprise=self.other_enterprise,
        )
        self.project = Project.objects.create(name='Sync Board', key='SYNC', created_by=self.owner)
        self.project.members.add(self.owner, self.viewer)
        ProjectMember.objects.create(project=self.project, user=self.viewer, role='VIEWER')
        self.client.force_authenticate(user=self.owner)

    def _github_issues(self):
        return [
            {
                'number': 1,
                'title': 'Login bug',
                'body': 'Login fails on Safari.',
                'state': 'open',
                'html_url': 'https://github.com/acme/app/issues/1',
                'labels': [{'name': 'bug'}, {'name': 'high'}],
                'updated_at': '2026-12-01T10:00:00Z',
                'milestone': {'due_on': '2026-12-20T00:00:00Z'},
            },
            {
                'number': 2,
                'title': 'Old feature',
                'body': 'Already shipped.',
                'state': 'closed',
                'html_url': 'https://github.com/acme/app/issues/2',
                'labels': [{'name': 'feature'}],
                'updated_at': '2026-12-02T10:00:00Z',
            },
            {
                'number': 3,
                'title': 'A pull request',
                'body': '',
                'state': 'open',
                'html_url': 'https://github.com/acme/app/pull/3',
                'labels': [],
                'updated_at': '2026-12-02T10:00:00Z',
                'pull_request': {'url': 'https://api.github.com/repos/acme/app/pulls/3'},
            },
        ]

    def _create_github(self):
        res = self.client.post('/api/integrations/repositories/', {
            'provider': 'GITHUB',
            'project': self.project.id,
            'repository': 'acme/app',
            'token': 'ghp_secret_token',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertNotIn('token', res.data)
        self.assertTrue(res.data['has_token'])
        return res.data['id']

    def test_github_sync_creates_tasks_and_skips_pull_requests(self):
        connection_id = self._create_github()
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(self._github_issues())) as get:
            res = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        summary = res.data['summary']
        self.assertEqual(summary['created'], 2)
        self.assertEqual(summary['error_count'], 0)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 2)

        bug = Task.objects.get(title='Login bug')
        self.assertEqual(bug.priority, 'HIGH')
        self.assertEqual(bug.issue_type, 'BUG')
        self.assertEqual(bug.status, 'TODO')
        self.assertIsNotNone(bug.due_date)
        self.assertTrue(bug.description.startswith('Login fails'))
        old = Task.objects.get(title='Old feature')
        self.assertEqual(old.status, 'DONE')
        self.assertEqual(old.issue_type, 'FEATURE')
        self.assertEqual(ExternalIssueLink.objects.count(), 2)

        # The Authorization header is sent, and no token sits in the URL.
        called_url = get.call_args.args[0]
        called_headers = get.call_args.kwargs['headers']
        self.assertNotIn('ghp_secret_token', called_url)
        self.assertEqual(called_headers['Authorization'], 'Bearer ghp_secret_token')

    def test_second_sync_updates_without_duplicates_and_pushes_local_done(self):
        connection_id = self._create_github()
        issues = self._github_issues()
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(issues)):
            first = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(first.status_code, status.HTTP_200_OK, first.data)

        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(issues)):
            second = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(second.status_code, status.HTTP_200_OK, second.data)
        self.assertEqual(second.data['summary']['created'], 0)
        self.assertEqual(second.data['summary']['unchanged'], 2)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 2)

        # A local status change flows back to GitHub as a closed issue.
        bug = Task.objects.get(title='Login bug')
        bug.status = 'DONE'
        bug.save()
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(issues)), \
                mock.patch(
                    'integrations.sync.requests.patch',
                    return_value=FakeResponse({'updated_at': '2026-12-03T10:00:00Z'}),
                ) as patch:
            pushed = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(pushed.status_code, status.HTTP_200_OK, pushed.data)
        self.assertEqual(pushed.data['summary']['pushed'], 1)
        patch.assert_called_once()
        self.assertEqual(patch.call_args.kwargs['json'], {'state': 'closed'})
        self.assertTrue(patch.call_args.args[0].endswith('/issues/1'))

        # A newer remote change updates the linked task fields.
        issues[0]['title'] = 'Login bug fixed'
        issues[0]['state'] = 'closed'
        issues[0]['updated_at'] = '2026-12-04T10:00:00Z'
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(issues)):
            remote = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(remote.status_code, status.HTTP_200_OK, remote.data)
        self.assertEqual(remote.data['summary']['updated'], 1)
        bug.refresh_from_db()
        self.assertEqual(bug.title, 'Login bug fixed')
        self.assertEqual(bug.status, 'DONE')

    def test_gitlab_sync_and_remote_close(self):
        res = self.client.post('/api/integrations/repositories/', {
            'provider': 'GITLAB',
            'project': self.project.id,
            'repository': 'group/project',
            'token': 'glpat_secret',
            'base_url': 'https://gitlab.example.com/api/v4',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        connection_id = res.data['id']
        issues = [{
            'iid': 7,
            'title': 'Write docs',
            'description': 'Add the setup guide.',
            'state': 'opened',
            'web_url': 'https://gitlab.example.com/group/project/-/issues/7',
            'labels': ['feature'],
            'updated_at': '2026-12-01T10:00:00Z',
        }]
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(issues)) as get:
            sync = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(sync.status_code, status.HTTP_200_OK, sync.data)
        self.assertEqual(sync.data['summary']['created'], 1)
        self.assertIn('projects/group%2Fproject/issues', get.call_args.args[0])
        task = Task.objects.get(title='Write docs')
        self.assertEqual(task.issue_type, 'FEATURE')

        issues[0]['state'] = 'closed'
        issues[0]['updated_at'] = '2026-12-02T10:00:00Z'
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(issues)):
            updated = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(updated.status_code, status.HTTP_200_OK, updated.data)
        task.refresh_from_db()
        self.assertEqual(task.status, 'DONE')

        # Local reopen flows back to GitLab as a reopen event.
        task.status = 'TODO'
        task.save()
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(issues)), \
                mock.patch(
                    'integrations.sync.requests.put',
                    return_value=FakeResponse({'updated_at': '2026-12-03T10:00:00Z'}),
                ) as put:
            pushed = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(pushed.status_code, status.HTTP_200_OK, pushed.data)
        self.assertEqual(pushed.data['summary']['pushed'], 1)
        self.assertEqual(put.call_args.kwargs['json'], {'state_event': 'reopen'})
        self.assertTrue(put.call_args.args[0].endswith('/issues/7'))

    def _create_bitbucket(self, username=''):
        res = self.client.post('/api/integrations/repositories/', {
            'provider': 'BITBUCKET',
            'project': self.project.id,
            'repository': 'acme/app',
            'token': 'bb_secret_token',
            'username': username,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertNotIn('token', res.data)
        self.assertTrue(res.data['has_token'])
        return res.data['id']

    def _bitbucket_pull_requests(self):
        return {
            'values': [
                {
                    'id': 12,
                    'title': 'Add login page',
                    'description': 'Login with SSO.',
                    'state': 'OPEN',
                    'updated_on': '2026-12-01T10:00:00+00:00',
                    'links': {'html': {'href': 'https://bitbucket.org/acme/app/pull-requests/12'}},
                },
                {
                    'id': 13,
                    'title': 'Fix build',
                    'description': '',
                    'state': 'MERGED',
                    'updated_on': '2026-12-02T10:00:00+00:00',
                    'links': {'html': {'href': 'https://bitbucket.org/acme/app/pull-requests/13'}},
                },
                {
                    'id': 14,
                    'title': 'Old idea',
                    'description': 'Dropped.',
                    'state': 'DECLINED',
                    'updated_on': '2026-12-02T11:00:00+00:00',
                    'links': {'html': {'href': 'https://bitbucket.org/acme/app/pull-requests/14'}},
                },
            ],
        }

    def test_bitbucket_repository_must_be_workspace_slash_repo(self):
        res = self.client.post('/api/integrations/repositories/', {
            'provider': 'BITBUCKET',
            'project': self.project.id,
            'repository': 'app',
            'token': 'bb_secret_token',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, res.data)
        self.assertIn('workspace/repo', str(res.data['repository']))

    def test_bitbucket_sync_creates_tasks_from_pull_requests(self):
        connection_id = self._create_bitbucket()
        with mock.patch(
            'integrations.sync.requests.get',
            return_value=FakeResponse(self._bitbucket_pull_requests()),
        ) as get:
            res = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        summary = res.data['summary']
        self.assertEqual(summary['created'], 3)
        self.assertEqual(summary['pushed'], 0)
        self.assertEqual(summary['error_count'], 0)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 3)
        open_task = Task.objects.get(title='Add login page')
        self.assertEqual(open_task.status, 'TODO')
        self.assertEqual(open_task.description, 'Login with SSO.')
        self.assertEqual(open_task.priority, 'MEDIUM')
        self.assertEqual(Task.objects.get(title='Fix build').status, 'DONE')
        self.assertEqual(Task.objects.get(title='Old idea').status, 'DONE')
        link = ExternalIssueLink.objects.get(external_id='12')
        self.assertEqual(link.external_url, 'https://bitbucket.org/acme/app/pull-requests/12')

        called_url = get.call_args.args[0]
        self.assertTrue(called_url.endswith('/repositories/acme/app/pullrequests'))
        self.assertNotIn('bb_secret_token', called_url)
        headers = get.call_args.kwargs['headers']
        self.assertEqual(headers['Authorization'], 'Bearer bb_secret_token')
        states = [value for key, value in get.call_args.kwargs['params'] if key == 'state']
        self.assertEqual(states, ['OPEN', 'MERGED', 'DECLINED', 'SUPERSEDED'])

    def test_bitbucket_username_uses_basic_auth(self):
        connection_id = self._create_bitbucket(username='dev@acme.test')
        with mock.patch(
            'integrations.sync.requests.get',
            return_value=FakeResponse({'values': []}),
        ) as get:
            res = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        expected = base64.b64encode(b'dev@acme.test:bb_secret_token').decode('ascii')
        self.assertEqual(
            get.call_args.kwargs['headers']['Authorization'], f'Basic {expected}',
        )

    def test_bitbucket_next_page_is_followed(self):
        connection_id = self._create_bitbucket()
        page_one = FakeResponse({
            'values': [{
                'id': 21, 'title': 'First PR', 'state': 'OPEN',
                'updated_on': '2026-12-01T10:00:00+00:00',
            }],
            'next': 'https://api.bitbucket.org/2.0/repositories/acme/app/pullrequests?page=2',
        })
        page_two = FakeResponse({
            'values': [{
                'id': 22, 'title': 'Second PR', 'state': 'MERGED',
                'updated_on': '2026-12-02T10:00:00+00:00',
            }],
        })
        with mock.patch(
            'integrations.sync.requests.get', side_effect=[page_one, page_two],
        ) as get:
            res = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['summary']['created'], 2)
        self.assertEqual(get.call_count, 2)
        self.assertEqual(
            get.call_args_list[1].args[0],
            'https://api.bitbucket.org/2.0/repositories/acme/app/pullrequests?page=2',
        )
        # A pull request with no html link falls back to the Bitbucket web page.
        link = ExternalIssueLink.objects.get(external_id='21')
        self.assertEqual(link.external_url, 'https://bitbucket.org/acme/app/pull-requests/21')

    def test_bitbucket_sync_updates_and_keeps_local_done(self):
        connection_id = self._create_bitbucket()
        data = self._bitbucket_pull_requests()
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(data)):
            first = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(first.status_code, status.HTTP_200_OK, first.data)

        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(data)):
            second = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(second.data['summary']['created'], 0)
        self.assertEqual(second.data['summary']['unchanged'], 3)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 3)

        # A local done state stays, because Bitbucket PR state cannot be pushed back.
        open_task = Task.objects.get(title='Add login page')
        open_task.status = 'DONE'
        open_task.save()
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(data)), \
                mock.patch('integrations.sync.requests.post') as post, \
                mock.patch('integrations.sync.requests.patch') as patch, \
                mock.patch('integrations.sync.requests.put') as put:
            kept = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(kept.status_code, status.HTTP_200_OK, kept.data)
        self.assertEqual(kept.data['summary']['pushed'], 0)
        post.assert_not_called()
        patch.assert_not_called()
        put.assert_not_called()
        open_task.refresh_from_db()
        self.assertEqual(open_task.status, 'DONE')

        # A newer remote change updates the linked task and a merge marks it done.
        data['values'][0]['title'] = 'Add login page v2'
        data['values'][0]['state'] = 'MERGED'
        data['values'][0]['updated_on'] = '2026-12-05T10:00:00+00:00'
        with mock.patch('integrations.sync.requests.get', return_value=FakeResponse(data)):
            remote = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(remote.status_code, status.HTTP_200_OK, remote.data)
        self.assertEqual(remote.data['summary']['updated'], 1)
        open_task.refresh_from_db()
        self.assertEqual(open_task.title, 'Add login page v2')
        self.assertEqual(open_task.status, 'DONE')

    def test_bitbucket_error_is_reported(self):
        connection_id = self._create_bitbucket()
        with mock.patch(
            'integrations.sync.requests.get',
            return_value=FakeResponse(
                {'error': {'message': 'Your credentials are not valid'}}, status_code=401,
            ),
        ):
            res = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertIn('Bitbucket returned HTTP 401', res.data['error'])
        self.assertIn('credentials are not valid', res.data['error'])
        connection = RepositoryConnection.objects.get(pk=connection_id)
        self.assertEqual(connection.last_sync_status, 'FAILED')

    def test_sync_failure_is_reported_and_stored(self):
        connection_id = self._create_github()
        with mock.patch(
            'integrations.sync.requests.get',
            return_value=FakeResponse({'message': 'Bad credentials'}, status_code=401),
        ):
            res = self.client.post(f'/api/integrations/repositories/{connection_id}/sync/')
        self.assertEqual(res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertIn('Bad credentials', res.data['error'])
        connection = RepositoryConnection.objects.get(pk=connection_id)
        self.assertEqual(connection.last_sync_status, 'FAILED')
        self.assertIn('Bad credentials', connection.last_sync_error)

    def test_viewer_and_outsider_cannot_manage_connections(self):
        connection_id = self._create_github()
        self.client.force_authenticate(user=self.viewer)
        self.assertEqual(
            self.client.get('/api/integrations/repositories/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.post('/api/integrations/repositories/', {
                'provider': 'GITHUB', 'project': self.project.id,
                'repository': 'acme/other', 'token': 'x',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(f'/api/integrations/repositories/{connection_id}/sync/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get('/api/integrations/repositories/').data, [])
        self.assertEqual(
            self.client.post(f'/api/integrations/repositories/{connection_id}/sync/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f'/api/integrations/repositories/{connection_id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )


class BoardImportTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Import Co', domain='import.test')
        self.other = Enterprise.objects.create(name='Other Import Co', domain='other-import.test')
        self.owner = User.objects.create_user(
            username='import_owner', email='owner@import.test', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.viewer = User.objects.create_user(
            username='import_viewer', email='viewer@import.test', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='import_outsider', email='outsider@other-import.test', password='Password123!',
            role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(name='Import Board', key='IMPB', created_by=self.owner)
        self.project.members.add(self.owner, self.viewer)
        ProjectMember.objects.create(project=self.project, user=self.viewer, role='VIEWER')
        self.client.force_authenticate(user=self.owner)

    def _trello_json(self):
        return json.dumps({
            'lists': [
                {'id': 'l1', 'name': 'To Do'},
                {'id': 'l2', 'name': 'Doing'},
                {'id': 'l3', 'name': 'Done'},
            ],
            'labels': [
                {'id': 'lb1', 'name': 'bug'},
                {'id': 'lb2', 'name': 'high'},
            ],
            'cards': [
                {
                    'id': 'c1', 'name': 'Fix card', 'desc': 'A bug card',
                    'idList': 'l1', 'idLabels': ['lb1', 'lb2'],
                    'due': '2027-01-15T12:00:00.000Z', 'closed': False,
                },
                {
                    'id': 'c2', 'name': 'Build card', 'desc': 'In progress work',
                    'idList': 'l2', 'idLabels': [], 'due': None, 'closed': False,
                },
                {
                    'id': 'c3', 'name': 'Done card', 'desc': '',
                    'idList': 'l3', 'idLabels': [], 'due': None, 'closed': True,
                },
            ],
        }).encode('utf-8')

    def _upload(self, name, content, provider='TRELLO', project=None):
        upload = SimpleUploadedFile(name, content)
        return self.client.post(
            '/api/integrations/imports/',
            {
                'provider': provider,
                'project': (project or self.project).id,
                'file': upload,
            },
            format='multipart',
        )

    def test_trello_json_import_creates_tasks_and_is_idempotent(self):
        res = self._upload('board.json', self._trello_json())
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        summary = res.data['summary']
        self.assertEqual(summary['imported'], 3)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 3)
        bug = Task.objects.get(title='Fix card')
        self.assertEqual(bug.status, 'TODO')
        self.assertEqual(bug.priority, 'HIGH')
        self.assertEqual(bug.issue_type, 'BUG')
        self.assertIsNotNone(bug.due_date)
        self.assertEqual(bug.tags.count(), 2)
        self.assertEqual(Task.objects.get(title='Build card').status, 'IN_PROGRESS')
        self.assertEqual(Task.objects.get(title='Done card').status, 'DONE')
        self.assertEqual(ImportJob.objects.count(), 1)

        again = self._upload('board.json', self._trello_json())
        self.assertEqual(again.status_code, status.HTTP_201_CREATED, again.data)
        self.assertEqual(again.data['summary']['imported'], 0)
        self.assertEqual(again.data['summary']['duplicate_count'], 3)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 3)

    def test_jira_csv_import_uses_the_shared_importer(self):
        csv_data = (
            'Summary,Description,Issue Type,Status,Priority,Story Points,Due Date\n'
            'Fix login,Auth bug,Bug,In Progress,High,3,2027-01-10\n'
        ).encode('utf-8')
        res = self._upload('jira.csv', csv_data, provider='JIRA')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['summary']['imported'], 1)
        task = Task.objects.get(title='Fix login')
        self.assertEqual(task.issue_type, 'BUG')
        self.assertEqual(task.status, 'IN_PROGRESS')
        self.assertEqual(task.priority, 'HIGH')
        self.assertEqual(task.story_points, 3)

    def test_bad_files_are_refused(self):
        bad_json = self._upload('board.json', b'not json')
        self.assertEqual(bad_json.status_code, status.HTTP_400_BAD_REQUEST)
        wrong_type = self._upload('jira.csv', b'hello')
        self.assertEqual(wrong_type.status_code, status.HTTP_400_BAD_REQUEST)
        empty_csv = self._upload('jira.csv', b'', provider='JIRA')
        self.assertEqual(empty_csv.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Task.objects.filter(project=self.project).exists())

    def test_viewer_and_outsider_cannot_import(self):
        self.client.force_authenticate(user=self.viewer)
        self.assertEqual(
            self._upload('board.json', self._trello_json()).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self._upload('board.json', self._trello_json()).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.get('/api/integrations/imports/').data, [])
