from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlparse

from django.core.cache import cache
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Enterprise, User


class SsoLoginFlowTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.company = Enterprise.objects.create(
            name='Acme', domain='acme.test', sso_enabled=True,
            sso_provider='OKTA',
            sso_metadata={
                'issuer': 'https://acme.okta.com/oauth2/default',
                'client_id': 'acme-client',
                'client_secret': 'acme-secret',
            },
        )
        self.other_company = Enterprise.objects.create(
            name='Other', domain='other.test', sso_enabled=True,
            sso_provider='GOOGLE', sso_metadata={'client_id': 'other'},
        )
        self.user = User.objects.create_user(
            username='sso_alice', email='alice@acme.test',
            password='Password123!', enterprise=self.company, role='MEMBER',
        )
        self.inactive = User.objects.create_user(
            username='sso_inactive', email='inactive@acme.test',
            password='Password123!', enterprise=self.company, role='MEMBER',
            is_active=False,
        )

    def _start(self, email='alice@acme.test'):
        res = self.client.get('/api/users/sso/start/', {'email': email})
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        parsed = urlparse(res.data['authorize_url'])
        return res.data['authorize_url'], parse_qs(parsed.query)

    def _callback(self, state, code='idp-code', email='alice@acme.test'):
        token_response = MagicMock()
        token_response.json.return_value = {'access_token': 'idp-token'}
        userinfo_response = MagicMock()
        userinfo_response.json.return_value = {'email': email}
        with patch('users.sso_views.requests.post', return_value=token_response) as post, \
                patch('users.sso_views.requests.get', return_value=userinfo_response) as get:
            res = self.client.get('/api/users/sso/callback/', {'code': code, 'state': state})
        return res, post, get

    def test_start_builds_authorization_url_from_settings(self):
        url, query = self._start()
        self.assertTrue(url.startswith('https://acme.okta.com/oauth2/default/v1/authorize?'))
        self.assertEqual(query['client_id'], ['acme-client'])
        self.assertEqual(query['response_type'], ['code'])
        self.assertIn('/api/users/sso/callback/', query['redirect_uri'][0])
        self.assertTrue(query['state'][0])

    def test_start_rejects_domain_without_sso(self):
        res = self.client.get('/api/users/sso/start/', {'email': 'person@unknown.test'})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('error', res.data)

    def test_callback_and_exchange_log_in_matching_user(self):
        _, query = self._start()
        res, post, get = self._callback(query['state'][0])
        self.assertEqual(res.status_code, status.HTTP_302_FOUND)
        self.assertIn('/sso/callback?code=', res['Location'])
        post.assert_called_once()
        self.assertEqual(post.call_args.kwargs['data']['client_secret'], 'acme-secret')
        get.assert_called_once()
        self.assertEqual(
            get.call_args.kwargs['headers']['Authorization'], 'Bearer idp-token'
        )

        login_code = parse_qs(urlparse(res['Location']).query)['code'][0]
        exchange = self.client.post('/api/users/sso/exchange/', {'code': login_code}, format='json')
        self.assertEqual(exchange.status_code, status.HTTP_200_OK)
        self.assertIn('access', exchange.data)
        self.assertIn('refresh', exchange.data)
        self.assertEqual(exchange.data['user']['email'], 'alice@acme.test')

        # The one-time code cannot be replayed.
        replay = self.client.post('/api/users/sso/exchange/', {'code': login_code}, format='json')
        self.assertEqual(replay.status_code, status.HTTP_400_BAD_REQUEST)

    def test_state_is_one_time(self):
        _, query = self._start()
        state = query['state'][0]
        self._callback(state)
        again, _, _ = self._callback(state)
        self.assertEqual(again.status_code, status.HTTP_302_FOUND)
        self.assertIn('sso_error=', again['Location'])

    @override_settings(FRONTEND_URL='http://localhost:5173')
    def test_user_from_another_company_is_refused(self):
        _, query = self._start()
        res, _, _ = self._callback(query['state'][0], email='outsider@other.test')
        self.assertEqual(res.status_code, status.HTTP_302_FOUND)
        self.assertIn('/login?sso_error=', res['Location'])
        self.assertNotIn('/sso/callback', res['Location'])

    def test_unknown_email_and_inactive_user_are_refused(self):
        _, query = self._start()
        res, _, _ = self._callback(query['state'][0], email='nobody@acme.test')
        self.assertIn('/login?sso_error=', res['Location'])

        _, query = self._start()
        res, _, _ = self._callback(query['state'][0], email='inactive@acme.test')
        self.assertIn('/login?sso_error=', res['Location'])

    def test_disabled_sso_refuses_start_and_exchange(self):
        self.company.sso_enabled = False
        self.company.save(update_fields=['sso_enabled'])
        res = self.client.get('/api/users/sso/start/', {'email': 'alice@acme.test'})
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        exchange = self.client.post('/api/users/sso/exchange/', {'code': 'made-up'}, format='json')
        self.assertEqual(exchange.status_code, status.HTTP_400_BAD_REQUEST)
