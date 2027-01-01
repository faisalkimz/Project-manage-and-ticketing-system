import pyotp
from unittest import mock
from rest_framework.test import APITestCase
from rest_framework import status
from django.core.cache import cache
from django.http import HttpResponse
from django.test import RequestFactory, override_settings
from django.utils import timezone
from datetime import timedelta
from rest_framework_simplejwt.tokens import RefreshToken
from .middleware import SecurityMiddleware
from .models import (
    OAuthConnection, User, Enterprise, Team, TeamInvite, SubscriptionPlan,
)


class PeopleDirectoryScopeTests(APITestCase):
    """The people list never shows another company's accounts."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Dir A', domain='dir-a.test')
        self.company_b = Enterprise.objects.create(name='Dir B', domain='dir-b.test')
        self.staff_a = User.objects.create_user(
            username='dir_staff_a', email='staff@dir-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.mate_a = User.objects.create_user(
            username='dir_mate_a', email='mate@dir-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.staff_b = User.objects.create_user(
            username='dir_staff_b', email='staff@dir-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.solo = User.objects.create_user(
            username='dir_solo', email='solo@one.test',
            password='Password123!', role='MEMBER',
        )
        self.other_solo = User.objects.create_user(
            username='dir_other_solo', email='other@two.test',
            password='Password123!', role='MEMBER',
        )

    def _usernames(self, user):
        self.client.force_authenticate(user=user)
        res = self.client.get('/api/users/list/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        return {row['username'] for row in res.data}

    def test_company_user_sees_only_their_company(self):
        self.assertEqual(self._usernames(self.staff_a), {'dir_staff_a', 'dir_mate_a'})

    def test_account_without_a_company_sees_only_itself(self):
        self.assertEqual(self._usernames(self.solo), {'dir_solo'})

    def test_teammates_without_a_company_can_see_each_other(self):
        team = Team.objects.create(name='Solo pod', enterprise=self.company_a)
        team.members.add(self.solo, self.other_solo)
        self.assertEqual(self._usernames(self.solo), {'dir_solo', 'dir_other_solo'})


class UserAuthAndEnterpriseTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Acme Corp', domain='acme.com')
        self.admin = User.objects.create_user(
            username='admin_user',
            email='admin@acme.com',
            password='Password123!',
            role='ADMIN',
            enterprise=self.enterprise,
        )
        self.member = User.objects.create_user(
            username='member_user',
            email='member@acme.com',
            password='Password123!',
            role='MEMBER',
            enterprise=self.enterprise,
        )

    def test_jwt_login_and_profile(self):
        res = self.client.post('/api/users/login/', {'username': 'admin_user', 'password': 'Password123!'})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('access', res.data)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        prof = self.client.get('/api/users/profile/')
        self.assertEqual(prof.status_code, status.HTTP_200_OK)
        self.assertEqual(prof.data['username'], 'admin_user')

    def test_brute_force_lockout_and_security_status(self):
        for _ in range(5):
            self.client.post('/api/users/login/', {'username': 'member_user', 'password': 'WrongPassword'})
        self.member.refresh_from_db()
        self.assertEqual(self.member.failed_login_attempts, 5)
        self.assertIsNotNone(self.member.account_locked_until)

        blocked = self.client.post('/api/users/login/', {'username': 'member_user', 'password': 'Password123!'})
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.member)
        unlock = self.client.post('/api/users/security/', {'action': 'unlock'})
        self.assertEqual(unlock.status_code, status.HTTP_200_OK)
        self.member.refresh_from_db()
        self.assertEqual(self.member.failed_login_attempts, 0)

    def test_invite_accept_flow(self):
        invite = TeamInvite.objects.create(
            email='newbie@acme.com',
            token='tok-12345',
            role='EMPLOYEE',
            invited_by=self.admin,
        )
        res = self.client.get('/api/users/invite/accept/?token=tok-12345')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['email'], 'newbie@acme.com')

        post_res = self.client.post('/api/users/invite/accept/', {'token': 'tok-12345'})
        self.assertEqual(post_res.status_code, status.HTTP_200_OK)
        invite.refresh_from_db()
        self.assertEqual(invite.status, 'ACCEPTED')

    def test_enterprise_branding_and_billing(self):
        self.client.force_authenticate(user=self.admin)
        ent_res = self.client.get('/api/users/enterprise/')
        self.assertEqual(ent_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ent_res.data['name'], 'Acme Corp')

        patch_res = self.client.patch('/api/users/enterprise/', {
            'primary_color': '#112233',
            'sso_enabled': True,
            'sso_provider': 'OKTA',
        }, format='json')
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.enterprise.refresh_from_db()
        self.assertEqual(self.enterprise.primary_color, '#112233')
        self.assertTrue(self.enterprise.sso_enabled)

        bill_get = self.client.get('/api/users/billing/')
        self.assertEqual(bill_get.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(bill_get.data['plans']), 3)
        pro_plan = SubscriptionPlan.objects.get(name='PRO')

        bill_post = self.client.post('/api/users/billing/', {'plan_id': pro_plan.id}, format='json')
        self.assertEqual(bill_post.status_code, status.HTTP_200_OK)
        self.assertEqual(bill_post.data['plan_name'], 'PRO')

    def test_scim_user_provisioning(self):
        self.client.force_authenticate(user=self.admin)
        create_res = self.client.post('/api/users/scim/v2/Users', {
            'userName': 'scim_jane',
            'emails': [{'value': 'jane@acme.com', 'primary': True}],
            'name': {'givenName': 'Jane', 'familyName': 'Doe'},
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        user_id = create_res.data['id']

        list_res = self.client.get('/api/users/scim/v2/Users')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(list_res.data['totalResults'], 3)

        del_res = self.client.delete(f'/api/users/scim/v2/Users/{user_id}')
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)


class TwoFactorLoginTests(APITestCase):
    """An account with 2FA enabled must present a current TOTP code to log in."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Secure Org', domain='secure.com')
        self.user = User.objects.create_user(
            username='secure_user', email='secure@secure.com', password='Password123!',
            role='ADMIN', enterprise=self.enterprise,
        )
        self.user.generate_otp_secret()
        self.user.is_2fa_enabled = True
        self.user.save(update_fields=['is_2fa_enabled'])

    def _login(self, **extra):
        payload = {'username': self.user.username, 'password': 'Password123!'}
        payload.update(extra)
        return self.client.post('/api/users/login/', payload, format='json')

    def _current_code(self):
        return pyotp.TOTP(self.user.otp_secret).now()

    def test_login_without_code_is_rejected(self):
        res = self._login()
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn('access', res.data)
        self.assertNotIn('refresh', res.data)
        self.assertIn('2FA code is required', str(res.data['detail']))
        self.assertEqual(res.data['code'], '2fa_required')

    def test_login_with_wrong_code_is_rejected(self):
        good = self._current_code()
        wrong = f"{(int(good) + 1) % 1000000:06d}"
        res = self._login(otp=wrong)
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn('access', res.data)
        self.assertIn('Invalid 2FA code', str(res.data['detail']))
        self.assertEqual(res.data['code'], '2fa_invalid')

    def test_login_with_valid_code_returns_tokens(self):
        res = self._login(otp=self._current_code())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('access', res.data)
        self.assertIn('refresh', res.data)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        prof = self.client.get('/api/users/profile/')
        self.assertEqual(prof.status_code, status.HTTP_200_OK)
        self.assertEqual(prof.data['username'], 'secure_user')

    def test_account_without_2fa_logs_in_without_a_code(self):
        self.user.is_2fa_enabled = False
        self.user.save(update_fields=['is_2fa_enabled'])
        res = self._login()
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('access', res.data)


class SocialLoginTwoFactorTests(APITestCase):
    """Provider login must honour the same 2FA policy as password login."""

    def setUp(self):
        cache.clear()
        self.enterprise = Enterprise.objects.create(name='Social Org', domain='social.com')
        self.user = User.objects.create_user(
            username='social_user', email='social@social.com', password='Password123!',
            role='MEMBER', enterprise=self.enterprise,
        )
        self.user.generate_otp_secret()
        self.user.is_2fa_enabled = True
        self.user.save(update_fields=['is_2fa_enabled'])

    def _social_login(self, **extra):
        provider_response = mock.Mock()
        provider_response.json.return_value = {
            'email': self.user.email, 'email_verified': True,
            'sub': 'google-123', 'name': 'Social User',
        }
        provider_response.raise_for_status.return_value = None
        provider_response.ok = True
        payload = {'provider': 'google', 'access_token': 'provider-token'}
        payload.update(extra)
        with mock.patch('requests.get', return_value=provider_response):
            return self.client.post('/api/users/social-login/', payload, format='json')

    def test_social_login_without_code_is_rejected(self):
        res = self._social_login()
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn('access', res.data)
        self.assertNotIn('refresh', res.data)
        self.assertIn('2FA code is required', res.data['error'])
        self.assertFalse(OAuthConnection.objects.filter(user=self.user).exists())

    def test_social_login_with_wrong_code_is_rejected(self):
        good = pyotp.TOTP(self.user.otp_secret).now()
        wrong = f"{(int(good) + 1) % 1000000:06d}"
        res = self._social_login(otp=wrong)
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn('access', res.data)
        self.assertIn('Invalid 2FA code', res.data['error'])
        self.assertFalse(OAuthConnection.objects.filter(user=self.user).exists())

    def test_social_login_with_valid_code_returns_tokens(self):
        code = pyotp.TOTP(self.user.otp_secret).now()
        res = self._social_login(otp=code)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('access', res.data)
        self.assertIn('refresh', res.data)
        self.assertTrue(OAuthConnection.objects.filter(user=self.user).exists())


class SocialLoginHardeningTests(APITestCase):
    """Social login must apply account state, IP policy and 2FA attempt limits."""

    def setUp(self):
        cache.clear()
        self.enterprise = Enterprise.objects.create(name='Hardened Org', domain='hardened.com')
        self.user = User.objects.create_user(
            username='hardened_user', email='hardened@hardened.com',
            password='Password123!', role='MEMBER', enterprise=self.enterprise,
        )

    def _social_login(self, ip='203.0.113.10', forwarded_for=None, **extra):
        provider_response = mock.Mock()
        provider_response.json.return_value = {
            'email': self.user.email, 'email_verified': True,
            'sub': 'google-456', 'name': 'Hardened User',
        }
        provider_response.raise_for_status.return_value = None
        provider_response.ok = True
        payload = {'provider': 'google', 'access_token': 'provider-token'}
        payload.update(extra)
        meta = {'REMOTE_ADDR': ip}
        if forwarded_for:
            meta['HTTP_X_FORWARDED_FOR'] = forwarded_for
        with mock.patch('requests.get', return_value=provider_response):
            return self.client.post(
                '/api/users/social-login/', payload, format='json', **meta,
            )

    def _enable_2fa(self):
        self.user.generate_otp_secret()
        self.user.is_2fa_enabled = True
        self.user.save(update_fields=['is_2fa_enabled'])

    def _wrong_code(self):
        good = pyotp.TOTP(self.user.otp_secret).now()
        return f"{(int(good) + 1) % 1000000:06d}"

    def test_deactivated_account_is_refused(self):
        self.user.is_active = False
        self.user.save(update_fields=['is_active'])

        res = self._social_login()
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', res.data)
        self.assertNotIn('refresh', res.data)
        self.assertFalse(OAuthConnection.objects.filter(user=self.user).exists())

    def test_user_ip_allowlist_blocks_unknown_address(self):
        self.user.enforce_ip_whitelist = True
        self.user.ip_whitelist = ['203.0.113.10']
        self.user.save(update_fields=['enforce_ip_whitelist', 'ip_whitelist'])

        blocked = self._social_login(ip='198.51.100.20')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', blocked.data)
        self.assertFalse(OAuthConnection.objects.filter(user=self.user).exists())

        allowed = self._social_login(ip='203.0.113.10')
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)
        self.assertIn('access', allowed.data)

    def test_forged_forwarded_header_does_not_bypass_allowlist(self):
        self.user.enforce_ip_whitelist = True
        self.user.ip_whitelist = ['203.0.113.10']
        self.user.save(update_fields=['enforce_ip_whitelist', 'ip_whitelist'])

        res = self._social_login(
            ip='198.51.100.20', forwarded_for='203.0.113.10',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', res.data)
        self.assertFalse(OAuthConnection.objects.filter(user=self.user).exists())

    def test_enterprise_ip_allowlist_blocks_unknown_address(self):
        self.enterprise.enforce_ip_whitelist = True
        self.enterprise.ip_whitelist = ['203.0.113.10']
        self.enterprise.save(update_fields=['enforce_ip_whitelist', 'ip_whitelist'])

        blocked = self._social_login(ip='198.51.100.20')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', blocked.data)
        self.assertFalse(OAuthConnection.objects.filter(user=self.user).exists())

        allowed = self._social_login(ip='203.0.113.10')
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)
        self.assertIn('access', allowed.data)

    def test_invalid_totp_codes_are_rate_limited(self):
        self._enable_2fa()
        wrong = self._wrong_code()

        for _ in range(4):
            res = self._social_login(otp=wrong)
            self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
            self.assertEqual(res.data['code'], '2fa_invalid')

        locked = self._social_login(otp=wrong)
        self.assertEqual(locked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertEqual(locked.data['code'], '2fa_locked')
        self.assertIn('Retry-After', locked)
        self.assertNotIn('access', locked.data)

        # Even the correct code is refused while the window is locked.
        good = pyotp.TOTP(self.user.otp_secret).now()
        still_locked = self._social_login(otp=good)
        self.assertEqual(still_locked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertNotIn('access', still_locked.data)
        self.assertFalse(OAuthConnection.objects.filter(user=self.user).exists())

    def test_valid_code_clears_failed_attempts(self):
        self._enable_2fa()
        wrong = self._wrong_code()
        for _ in range(2):
            self.assertEqual(
                self._social_login(otp=wrong).status_code,
                status.HTTP_401_UNAUTHORIZED,
            )

        good = pyotp.TOTP(self.user.otp_secret).now()
        res = self._social_login(otp=good)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('access', res.data)
        self.assertIsNone(cache.get(f'social-login-2fa-failures:{self.user.pk}'))


class ClientIpTrustTests(APITestCase):
    """X-Forwarded-For is only trusted from a configured proxy."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Proxy Org', domain='proxy.test')
        self.user = User.objects.create_user(
            username='proxy_user', email='proxy@proxy.test', password='Password123!',
            role='MEMBER', enterprise=self.enterprise, enforce_ip_whitelist=True,
            ip_whitelist=['203.0.113.10'],
        )

    def _login(self, **meta):
        return self.client.post('/api/users/login/', {
            'username': 'proxy_user', 'password': 'Password123!',
        }, format='json', **meta)

    def test_forged_header_is_ignored_by_default(self):
        res = self._login(
            REMOTE_ADDR='198.51.100.20', HTTP_X_FORWARDED_FOR='203.0.113.10',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', res.data)

    @override_settings(TRUSTED_PROXY_IPS=['10.0.0.5'])
    def test_forged_header_is_ignored_from_untrusted_peer(self):
        res = self._login(
            REMOTE_ADDR='198.51.100.20', HTTP_X_FORWARDED_FOR='203.0.113.10',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', res.data)

    @override_settings(TRUSTED_PROXY_IPS=['10.0.0.5'])
    def test_header_is_used_from_trusted_proxy(self):
        res = self._login(
            REMOTE_ADDR='10.0.0.5', HTTP_X_FORWARDED_FOR='203.0.113.10',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('access', res.data)

    @override_settings(TRUSTED_PROXY_IPS=['10.0.0.5'])
    def test_malformed_forwarded_entry_does_not_fall_back_to_proxy(self):
        # The proxy address itself is allowlisted: falling back to it on a
        # malformed chain would let a forged header through.
        self.user.ip_whitelist = ['10.0.0.5']
        self.user.save(update_fields=['ip_whitelist'])

        res = self._login(
            REMOTE_ADDR='10.0.0.5',
            HTTP_X_FORWARDED_FOR='203.0.113.10, not-an-ip',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', res.data)

    @override_settings(TRUSTED_PROXY_IPS=['10.0.0.0/24'])
    def test_proxy_chain_uses_nearest_untrusted_hop(self):
        res = self._login(
            REMOTE_ADDR='10.0.0.5',
            HTTP_X_FORWARDED_FOR='203.0.113.10, 10.0.0.9',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('access', res.data)

    def test_middleware_ignores_forged_header(self):
        request = RequestFactory().get('/', HTTP_X_FORWARDED_FOR='203.0.113.10')
        request.META['REMOTE_ADDR'] = '198.51.100.20'
        request.user = self.user

        response = SecurityMiddleware(lambda r: HttpResponse('ok'))(request)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    @override_settings(TRUSTED_PROXY_IPS=['10.0.0.5'])
    def test_middleware_uses_header_from_trusted_proxy(self):
        request = RequestFactory().get('/', HTTP_X_FORWARDED_FOR='203.0.113.10')
        request.META['REMOTE_ADDR'] = '10.0.0.5'
        request.user = self.user

        response = SecurityMiddleware(lambda r: HttpResponse('ok'))(request)
        self.assertEqual(response.status_code, status.HTTP_200_OK)


class JwtIpAllowlistTests(APITestCase):
    """Bearer-token requests obey the same IP allowlists as login."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Token Org', domain='token.test')
        self.user = User.objects.create_user(
            username='token_user', email='token@token.test', password='Password123!',
            role='MEMBER', enterprise=self.enterprise, enforce_ip_whitelist=True,
            ip_whitelist=['203.0.113.10'],
        )
        token = RefreshToken.for_user(self.user).access_token
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')

    def _profile(self, **meta):
        return self.client.get('/api/users/profile/', **meta)

    def test_listed_ip_is_allowed(self):
        res = self._profile(REMOTE_ADDR='203.0.113.10')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['username'], 'token_user')

    def test_unlisted_ip_is_forbidden(self):
        res = self._profile(REMOTE_ADDR='198.51.100.20')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('username', res.data)

    def test_forged_forwarded_header_does_not_bypass_token_allowlist(self):
        res = self._profile(
            REMOTE_ADDR='198.51.100.20', HTTP_X_FORWARDED_FOR='203.0.113.10',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('username', res.data)

    def test_enterprise_allowlist_applies_to_token_requests(self):
        self.user.enforce_ip_whitelist = False
        self.user.save(update_fields=['enforce_ip_whitelist'])
        self.enterprise.enforce_ip_whitelist = True
        self.enterprise.ip_whitelist = ['203.0.113.10']
        self.enterprise.save(update_fields=['enforce_ip_whitelist', 'ip_whitelist'])

        allowed = self._profile(REMOTE_ADDR='203.0.113.10')
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)
        blocked = self._profile(REMOTE_ADDR='198.51.100.20')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

    def test_loopback_keeps_the_local_access_exemption(self):
        # The same exemption password and social login grant for local access.
        res = self._profile(REMOTE_ADDR='127.0.0.1')
        self.assertEqual(res.status_code, status.HTTP_200_OK)


class PasswordLoginAllowlistTests(APITestCase):
    """Password login applies the same allowlists as social and token auth."""

    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Login Org', domain='login.test')
        self.user = User.objects.create_user(
            username='login_user', email='login@login.test', password='Password123!',
            role='MEMBER', enterprise=self.enterprise, enforce_ip_whitelist=True,
            ip_whitelist=['203.0.113.10'],
        )

    def _login(self, **meta):
        return self.client.post(
            '/api/users/login/',
            {'username': 'login_user', 'password': 'Password123!'},
            **meta,
        )

    def test_user_allowlist_blocks_password_login(self):
        blocked = self._login(REMOTE_ADDR='198.51.100.20')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', blocked.data)

        allowed = self._login(REMOTE_ADDR='203.0.113.10')
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)
        self.assertIn('access', allowed.data)

    def test_enterprise_allowlist_blocks_password_login(self):
        self.user.enforce_ip_whitelist = False
        self.user.ip_whitelist = []
        self.user.save(update_fields=['enforce_ip_whitelist', 'ip_whitelist'])
        self.enterprise.enforce_ip_whitelist = True
        self.enterprise.ip_whitelist = ['203.0.113.10']
        self.enterprise.save(update_fields=['enforce_ip_whitelist', 'ip_whitelist'])

        blocked = self._login(REMOTE_ADDR='198.51.100.20')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn('access', blocked.data)

        allowed = self._login(REMOTE_ADDR='203.0.113.10')
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)
        self.assertIn('access', allowed.data)


class SCIMCrossTenantTests(APITestCase):
    """SCIM provisioning must never cross company boundaries."""

    def setUp(self):
        self.org_a = Enterprise.objects.create(name='Org A', domain='org-a.com')
        self.org_b = Enterprise.objects.create(name='Org B', domain='org-b.com')
        self.admin_a = User.objects.create_user(
            username='admin_a', email='admin@org-a.com', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.admin_b = User.objects.create_user(
            username='admin_b', email='admin@org-b.com', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.member_b = User.objects.create_user(
            username='member_b', email='member@org-b.com', password='Password123!',
            role='MEMBER', enterprise=self.org_b,
        )

    def test_admin_does_not_list_other_companys_users(self):
        self.client.force_authenticate(user=self.admin_a)
        res = self.client.get('/api/users/scim/v2/Users')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        usernames = [r['userName'] for r in res.data['Resources']]
        self.assertIn('admin_a', usernames)
        self.assertNotIn('admin_b', usernames)
        self.assertNotIn('member_b', usernames)

    def test_admin_cannot_read_other_companys_user(self):
        self.client.force_authenticate(user=self.admin_a)
        res = self.client.get(f'/api/users/scim/v2/Users/{self.member_b.id}')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_admin_cannot_patch_or_delete_other_companys_user(self):
        self.client.force_authenticate(user=self.admin_a)
        patch_res = self.client.patch(
            f'/api/users/scim/v2/Users/{self.member_b.id}',
            {'active': False}, format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_404_NOT_FOUND)
        self.member_b.refresh_from_db()
        self.assertTrue(self.member_b.is_active)

        del_res = self.client.delete(f'/api/users/scim/v2/Users/{self.member_b.id}')
        self.assertEqual(del_res.status_code, status.HTTP_404_NOT_FOUND)
        self.member_b.refresh_from_db()
        self.assertTrue(self.member_b.is_active)

    def test_create_rejects_username_colliding_across_companies(self):
        # admin_b creates a user named 'shared_name' in org B
        self.client.force_authenticate(user=self.admin_b)
        res = self.client.post('/api/users/scim/v2/Users', {
            'userName': 'shared_name',
            'emails': [{'value': 'shared@org-b.com', 'primary': True}],
        }, format='json')
        self.assertIn(res.status_code, (status.HTTP_201_CREATED, status.HTTP_200_OK))

        # admin_a must not be able to hijack it
        self.client.force_authenticate(user=self.admin_a)
        hijack = self.client.post('/api/users/scim/v2/Users', {
            'userName': 'shared_name',
            'emails': [{'value': 'hijack@org-a.com', 'primary': True}],
        }, format='json')
        self.assertEqual(hijack.status_code, status.HTTP_409_CONFLICT)

    def test_non_admin_cannot_use_scim(self):
        member_a = User.objects.create_user(
            username='member_a', email='member@org-a.com', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.client.force_authenticate(user=member_a)
        self.assertEqual(self.client.get('/api/users/scim/v2/Users').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post('/api/users/scim/v2/Users', {'userName': 'x'}).status_code, status.HTTP_403_FORBIDDEN)


class EnterpriseSettingsPermissionTests(APITestCase):
    """Company branding and SSO settings are an admin action, not a member one."""

    def setUp(self):
        from users.models import Enterprise
        self.org = Enterprise.objects.create(
            name='Original Co', domain='original.test', primary_color='#111111',
        )
        self.admin = User.objects.create_user(
            username='settings_admin', email='settings_admin@original.test',
            password='Password123!', role='ADMIN', enterprise=self.org,
        )
        self.member = User.objects.create_user(
            username='settings_member', email='settings_member@original.test',
            password='Password123!', role='MEMBER', enterprise=self.org,
        )

    def test_member_cannot_change_company_settings(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.patch('/api/users/enterprise/', {
            'name': 'Hijacked Co',
            'sso_enabled': True,
            'sso_metadata': '{"evil": true}',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.org.refresh_from_db()
        self.assertEqual(self.org.name, 'Original Co')
        self.assertFalse(self.org.sso_enabled)

    def test_member_can_still_read_company_branding(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.get('/api/users/enterprise/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['name'], 'Original Co')
        # The SSO block can hold a client secret and stays admin-only.
        self.assertNotIn('sso_metadata', res.data)

    def test_admin_can_change_company_settings(self):
        self.client.force_authenticate(user=self.admin)
        res = self.client.patch('/api/users/enterprise/', {
            'name': 'Renamed Co',
            'primary_color': '#222222',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.org.refresh_from_db()
        self.assertEqual(self.org.name, 'Renamed Co')
        self.assertEqual(self.org.primary_color, '#222222')
        self.assertIn('sso_metadata', res.data)


class OAuthTokenStorageTests(APITestCase):
    """App cards store a token only; the API never returns the token."""

    def setUp(self):
        self.org = Enterprise.objects.create(name='Token Org', domain='token-org.test')
        self.user = User.objects.create_user(
            username='token_owner', email='owner@token-org.test',
            password='Password123!', role='MEMBER', enterprise=self.org,
        )
        self.other = User.objects.create_user(
            username='token_other', email='other@token-org.test',
            password='Password123!', role='MEMBER', enterprise=self.org,
        )

    def test_saved_token_is_stored_but_never_returned(self):
        self.client.force_authenticate(user=self.user)
        res = self.client.post('/api/users/oauth/', {
            'provider': 'GitHub',
            'access_token': 'secret-gh-token',
            'scopes': 'read,write',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn('access_token', res.data)
        self.assertNotIn('secret-gh-token', str(res.data))

        connection = OAuthConnection.objects.get(user=self.user, provider='github')
        self.assertEqual(connection.access_token, 'secret-gh-token')

        listed = self.client.get('/api/users/oauth/')
        self.assertEqual(len(listed.data), 1)
        self.assertNotIn('access_token', listed.data[0])
        self.assertNotIn('secret-gh-token', str(listed.data))

    def test_other_users_cannot_see_or_remove_the_token(self):
        OAuthConnection.objects.create(
            user=self.user, provider='github', provider_user_id='github_1',
            access_token='secret-gh-token', scopes='read',
        )
        self.client.force_authenticate(user=self.other)
        self.assertEqual(self.client.get('/api/users/oauth/').data, [])
        res = self.client.delete('/api/users/oauth/?provider=github')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            OAuthConnection.objects.filter(user=self.user, provider='github').exists()
        )

    def test_remove_token_deletes_the_saved_row(self):
        OAuthConnection.objects.create(
            user=self.user, provider='jira', provider_user_id='jira_1',
            access_token='secret-jira-token', scopes='read',
        )
        self.client.force_authenticate(user=self.user)
        res = self.client.delete('/api/users/oauth/?provider=jira')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data['deleted'])
        self.assertFalse(
            OAuthConnection.objects.filter(user=self.user, provider='jira').exists()
        )
