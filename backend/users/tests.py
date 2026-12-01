from rest_framework.test import APITestCase
from rest_framework import status
from django.utils import timezone
from datetime import timedelta
from .models import User, Enterprise, TeamInvite, SubscriptionPlan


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
