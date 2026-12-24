"""Security verification for CSRF, XSS and injection risks."""
import json
import re
from pathlib import Path

from django.conf import settings
from django.test import Client as DjangoClient, SimpleTestCase
from rest_framework.authentication import BasicAuthentication, SessionAuthentication
from rest_framework.settings import api_settings
from rest_framework.test import APITestCase
from rest_framework import status

from projects.models import Project, Task
from users.models import Enterprise, User


class CsrfSecurityTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='csrf_user', email='csrf@security.test',
            password='Password123!', role='ADMIN',
        )

    def test_csrf_middleware_is_enabled(self):
        self.assertIn('django.middleware.csrf.CsrfViewMiddleware', settings.MIDDLEWARE)

    def test_csrf_middleware_rejects_admin_post_without_token(self):
        client = DjangoClient(enforce_csrf_checks=True)
        res = client.post('/admin/login/', {'username': 'x', 'password': 'y'})
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_cookie_session_alone_cannot_change_api_data(self):
        client = DjangoClient(enforce_csrf_checks=True)
        client.force_login(self.user)
        res = client.post(
            '/api/projects/projects/',
            data=json.dumps({'name': 'Cookie Session Project'}),
            content_type='application/json',
        )
        self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))
        self.assertFalse(Project.objects.filter(name='Cookie Session Project').exists())

    def test_api_authentication_excludes_cookie_and_basic_auth(self):
        auth_classes = {cls.__name__ for cls in api_settings.DEFAULT_AUTHENTICATION_CLASSES}
        self.assertNotIn(SessionAuthentication.__name__, auth_classes)
        self.assertNotIn(BasicAuthentication.__name__, auth_classes)

    def test_login_returns_bearer_tokens_without_session_cookie(self):
        res = self.client.post(
            '/api/users/login/',
            {'username': self.user.username, 'password': 'Password123!'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertIn('access', res.data)
        self.assertIn('refresh', res.data)
        self.assertNotIn('sessionid', res.cookies)


class XssSecurityTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='xss_user', email='xss@security.test',
            password='Password123!', role='ADMIN',
        )

    def test_xss_payload_returns_as_json_data_not_html(self):
        self.client.force_authenticate(user=self.user)
        project = Project.objects.create(
            name='XSS Project', key='XSSP', created_by=self.user,
        )
        project.members.add(self.user)
        title = '<script>alert("xss")</script>'
        description = '<img src=x onerror=alert(1)>'
        res = self.client.post(
            '/api/projects/tasks/',
            {'project': project.id, 'title': title, 'description': description},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res['Content-Type'].split(';')[0], 'application/json')
        self.assertEqual(res['X-Content-Type-Options'], 'nosniff')
        self.assertEqual(res.data['title'], title)
        self.assertEqual(res.data['description'], description)

    def test_public_password_reset_does_not_reveal_accounts(self):
        res = self.client.post(
            '/api/users/password-reset/',
            {'email': 'missing@security.test'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            res.data['message'],
            'If an account exists for that email, a reset link has been sent.',
        )


class InjectionSecurityTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Security A', domain='sec-a.test')
        self.company_b = Enterprise.objects.create(name='Security B', domain='sec-b.test')
        self.user_a = User.objects.create_user(
            username='sec_a', email='sec_a@sec-a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.user_b = User.objects.create_user(
            username='sec_b', email='sec_b@sec-b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.project_a = Project.objects.create(
            name='Alpha Safe', key='SAFE', created_by=self.user_a,
        )
        self.project_a.members.add(self.user_a)
        self.project_b = Project.objects.create(
            name='Secret Beta', key='SECB', created_by=self.user_b,
        )
        self.task_b = Task.objects.create(
            project=self.project_b, title='Secret beta task', status='TODO',
        )
        self.client.force_authenticate(user=self.user_a)

    def _result_ids(self, data, kind):
        return [row.get('id') for row in data if row.get('type') == kind]

    def test_search_ignores_sql_payloads_and_keeps_company_data_hidden(self):
        payloads = [
            "' OR 1=1 --",
            "%' OR '1'='1",
            "'); DROP TABLE projects_task; --",
            '" OR 1=1 --',
        ]
        for payload in payloads:
            res = self.client.get('/api/search/search/', {'q': payload})
            self.assertEqual(res.status_code, status.HTTP_200_OK, payload)
            data = res.data
            self.assertNotIn(self.task_b.id, self._result_ids(data, 'TASK'))
            self.assertNotIn(self.project_b.id, self._result_ids(data, 'PROJECT'))
        self.assertTrue(Task.objects.filter(pk=self.task_b.pk).exists())

    def test_filter_conditions_treat_values_as_text_and_reject_bad_fields(self):
        res = self.client.get('/api/search/search/', {
            'conditions': json.dumps([
                {'field': 'title', 'operator': 'contains', 'value': "' OR 1=1 --"},
            ]),
        })
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn(self.task_b.id, self._result_ids(res.data, 'TASK'))

        res = self.client.get('/api/search/search/', {
            'conditions': json.dumps([
                {'field': 'title; DROP TABLE projects_task; --', 'operator': 'contains', 'value': 'x'},
            ]),
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Task.objects.filter(pk=self.task_b.pk).exists())

    def test_project_list_search_and_project_id_reject_injection_text(self):
        res = self.client.get('/api/projects/projects/', {'search': "' OR 1=1 --"})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        rows = res.data if isinstance(res.data, list) else res.data.get('results', [])
        self.assertNotIn(self.project_b.id, [row['id'] for row in rows])

        res = self.client.get('/api/search/search/', {
            'q': 'task', 'project_id': '1 OR 1=1',
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_task_title_with_sql_payload_is_stored_as_text(self):
        payload = "'; DROP TABLE projects_task; --"
        res = self.client.post(
            '/api/projects/tasks/',
            {'project': self.project_a.id, 'title': payload},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertTrue(Task.objects.filter(pk=res.data['id'], title=payload).exists())


class StaticSecuritySinkTests(SimpleTestCase):
    def test_frontend_avoids_raw_html_and_script_execution_sinks(self):
        root = Path(settings.BASE_DIR).parent / 'frontend' / 'src'
        patterns = {
            'dangerouslySetInnerHTML': re.compile(r'dangerouslySetInnerHTML'),
            'innerHTML assignment': re.compile(r'\.innerHTML\s*='),
            'document.write': re.compile(r'document\.write\s*\('),
            'eval': re.compile(r'(?<![\w.])eval\s*\('),
            'new Function': re.compile(r'\bnew\s+Function\s*\('),
        }
        hits = []
        for path in root.rglob('*'):
            if path.suffix not in {'.js', '.jsx'}:
                continue
            text = path.read_text(encoding='utf-8')
            for name, pattern in patterns.items():
                if pattern.search(text):
                    hits.append(f'{path.relative_to(root)}: {name}')
        self.assertEqual(hits, [], f'Unsafe frontend sinks found: {hits}')

    def test_backend_avoids_raw_sql_shell_and_unsafe_deserialization(self):
        backend = Path(settings.BASE_DIR)
        skip_parts = {'venv', '.venv', '__pycache__', 'migrations'}
        patterns = {
            'raw query .raw()': re.compile(r'\.raw\s*\('),
            'raw query .extra()': re.compile(r'\.extra\s*\('),
            'RawSQL': re.compile(r'\bRawSQL\b'),
            'cursor.execute': re.compile(r'cursor\.execute\s*\('),
            'os.system': re.compile(r'\bos\.system\s*\('),
            'subprocess shell=True': re.compile(r'shell\s*=\s*True'),
            'pickle.loads': re.compile(r'pickle\.loads\s*\('),
            'yaml.load': re.compile(r'yaml\.load\s*\('),
            'mark_safe': re.compile(r'\bmark_safe\s*\('),
        }
        hits = []
        for path in backend.rglob('*.py'):
            if any(part in skip_parts for part in path.parts):
                continue
            if path.name.startswith('test_') or path.name == 'tests.py':
                continue
            text = path.read_text(encoding='utf-8')
            for name, pattern in patterns.items():
                if pattern.search(text):
                    hits.append(f'{path.relative_to(backend)}: {name}')
        self.assertEqual(hits, [], f'Unsafe backend sinks found: {hits}')
