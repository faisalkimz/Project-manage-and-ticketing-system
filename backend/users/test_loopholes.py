"""Regression tests for account, invite, team, billing and 2FA loopholes."""
from unittest import mock

from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import AuditLog
from projects.models import Project
from users.models import (
    Enterprise, EnterpriseSubscription, OAuthConnection, SubscriptionPlan,
    Team, TeamInvite, User, Workspace,
)


class UserLoopholeTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Loop A', domain='loop-a.test')
        self.company_b = Enterprise.objects.create(name='Loop B', domain='loop-b.test')
        self.admin = User.objects.create_user(
            username='loop_admin', email='admin@loop-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.member = User.objects.create_user(
            username='loop_member', email='member@loop-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.admin_b = User.objects.create_user(
            username='loop_admin_b', email='admin@loop-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.guest = User.objects.create_user(
            username='loop_guest', email='guest@loop-a.test',
            password='Password123!', role='GUEST', enterprise=self.company_a,
        )

    # --- registration and invites ---------------------------------------

    def test_register_ignores_a_client_supplied_admin_role(self):
        res = self.client.post('/api/users/register/', {
            'username': 'loop_attacker', 'email': 'attacker@loop-a.test',
            'password': 'Password123!', 'role': 'ADMIN',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        created = User.objects.get(username='loop_attacker')
        self.assertEqual(created.role, 'EMPLOYEE')
        self.assertIsNone(created.enterprise)

    def test_register_uses_the_invite_role_and_company(self):
        invite = TeamInvite.objects.create(
            email='invited@loop-a.test', token='loop-invite-token',
            role='MEMBER', invited_by=self.admin,
        )
        res = self.client.post('/api/users/register/', {
            'username': 'loop_invited', 'email': 'invited@loop-a.test',
            'password': 'Password123!', 'role': 'ADMIN',
            'token': 'loop-invite-token',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        created = User.objects.get(username='loop_invited')
        self.assertEqual(created.role, 'MEMBER')
        self.assertEqual(created.enterprise_id, self.company_a.id)
        invite.refresh_from_db()
        self.assertEqual(invite.status, 'ACCEPTED')

    def test_member_cannot_invite_an_admin_or_manager(self):
        self.client.force_authenticate(user=self.member)
        for role in ('ADMIN', 'MANAGER'):
            res = self.client.post('/api/users/invites/', {
                'email': f'{role.lower()}@loop-a.test', 'role_name': role,
            }, format='json')
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN, role)
        self.assertFalse(TeamInvite.objects.exists())

    def test_guest_cannot_send_invites(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.post('/api/users/invites/', {
            'email': 'new@loop-a.test', 'role_name': 'EMPLOYEE',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_invite_list_hides_the_token(self):
        TeamInvite.objects.create(
            email='hidden@loop-a.test', token='super-secret-token',
            role='EMPLOYEE', invited_by=self.admin,
        )
        self.client.force_authenticate(user=self.member)
        res = self.client.get('/api/users/invites/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        rows = res.data if isinstance(res.data, list) else res.data.get('results', [])
        self.assertEqual(len(rows), 1)
        self.assertNotIn('token', rows[0])
        self.assertEqual(rows[0]['role_name'], 'EMPLOYEE')

    def test_directory_does_not_leak_security_settings(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.get('/api/users/list/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        row = next(r for r in res.data if r['username'] == 'loop_admin')
        for field in ('ip_whitelist', 'enforce_ip_whitelist', 'last_login_ip', 'failed_login_attempts'):
            self.assertNotIn(field, row)

    # --- organisation start (onboarding owner role) ---------------------

    def _register(self, username, email):
        res = self.client.post('/api/users/register/', {
            'username': username, 'email': email,
            'password': 'Password123!', 'role': 'ADMIN',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        return User.objects.get(username=username)

    def test_new_account_starts_an_organisation_as_admin(self):
        owner = self._register('loop_owner', 'owner@newco.test')
        self.assertEqual(owner.role, 'EMPLOYEE')
        self.client.force_authenticate(user=owner)
        res = self.client.post('/api/users/start-organisation/', {
            'name': 'New Co',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        owner.refresh_from_db()
        self.assertEqual(owner.role, 'ADMIN')
        self.assertIsNotNone(owner.enterprise_id)
        self.assertEqual(owner.enterprise.name, 'New Co')
        self.assertEqual(owner.enterprise.domain, 'newco.test')
        self.assertEqual(res.data['workspace']['name'], 'New Co')
        # A second call does not create another company.
        again = self.client.post('/api/users/start-organisation/', {
            'name': 'Second Co',
        }, format='json')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)
        owner.refresh_from_db()
        self.assertEqual(owner.role, 'ADMIN')
        self.assertEqual(owner.enterprise.name, 'New Co')

    def test_company_member_cannot_start_an_organisation(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.post('/api/users/start-organisation/', {
            'name': 'Hijack Co',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.member.refresh_from_db()
        self.assertEqual(self.member.role, 'MEMBER')
        self.assertEqual(self.member.enterprise_id, self.company_a.id)
        self.assertFalse(Enterprise.objects.filter(name='Hijack Co').exists())

    def test_guest_cannot_start_an_organisation(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.post('/api/users/start-organisation/', {
            'name': 'Guest Co',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.guest.refresh_from_db()
        self.assertEqual(self.guest.role, 'GUEST')
        self.assertEqual(self.guest.enterprise_id, self.company_a.id)

    def test_start_organisation_needs_a_name_and_a_free_domain(self):
        owner = self._register('loop_owner2', 'founder@loop-a.test')
        self.client.force_authenticate(user=owner)
        empty = self.client.post('/api/users/start-organisation/', {
            'name': '  ',
        }, format='json')
        self.assertEqual(empty.status_code, status.HTTP_400_BAD_REQUEST)
        owner.refresh_from_db()
        self.assertEqual(owner.role, 'EMPLOYEE')
        res = self.client.post('/api/users/start-organisation/', {
            'name': 'Another Company',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        owner.refresh_from_db()
        self.assertNotEqual(owner.enterprise.domain, 'loop-a.test')
        self.assertEqual(owner.enterprise.domain, f'another-company-{owner.id}')

    def test_account_with_a_team_outside_a_company_cannot_start_one(self):
        owner = self._register('loop_solo_team', 'soloteam@soloteam.test')
        self.client.force_authenticate(user=owner)
        created = self.client.post('/api/users/teams/', {'name': 'Solo Team'}, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        res = self.client.post('/api/users/start-organisation/', {
            'name': 'Solo Team Co',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('outside a company', res.data['error'])
        owner.refresh_from_db()
        self.assertEqual(owner.role, 'EMPLOYEE')
        self.assertIsNone(owner.enterprise_id)
        self.assertFalse(Enterprise.objects.filter(name='Solo Team Co').exists())

    def test_account_with_a_project_outside_a_company_cannot_start_one(self):
        owner = self._register('loop_solo_project', 'soloproject@soloproject.test')
        self.client.force_authenticate(user=owner)
        created = self.client.post('/api/projects/projects/', {
            'name': 'Solo Project',
        }, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        res = self.client.post('/api/users/start-organisation/', {
            'name': 'Solo Project Co',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        owner.refresh_from_db()
        self.assertEqual(owner.role, 'EMPLOYEE')
        self.assertIsNone(owner.enterprise_id)
        self.assertFalse(Workspace.objects.filter(owner=owner).exclude(enterprise__isnull=True).exists())

    def test_account_added_to_other_work_outside_a_company_cannot_start_one(self):
        owner = self._register('loop_solo_member', 'solomember@solomember.test')
        joined = self._register('loop_solo_joined', 'soloyoined@soloyoined.test')
        team = Team.objects.create(name='Solo Shared Team', lead=owner)
        team.members.add(owner, joined)
        project = Project.objects.create(
            name='Solo Shared Project', created_by=owner, team=team,
        )
        project.members.add(owner, joined)
        self.client.force_authenticate(user=joined)
        res = self.client.post('/api/users/start-organisation/', {
            'name': 'Joined New Co',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('outside a company', res.data['error'])
        joined.refresh_from_db()
        self.assertEqual(joined.role, 'EMPLOYEE')
        self.assertIsNone(joined.enterprise_id)
        self.assertFalse(Enterprise.objects.filter(name='Joined New Co').exists())

    def test_account_with_a_workspace_outside_a_company_cannot_start_one(self):
        owner = self._register('loop_solo_ws', 'solows@solows.test')
        workspace = Workspace.objects.create(name='Solo WS', slug='solo-ws', owner=owner)
        self.client.force_authenticate(user=owner)
        res = self.client.post('/api/users/start-organisation/', {
            'name': 'Solo WS Co',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        owner.refresh_from_db()
        self.assertEqual(owner.role, 'EMPLOYEE')
        self.assertIsNone(owner.enterprise_id)
        workspace.refresh_from_db()
        self.assertIsNone(workspace.enterprise_id)

    # --- teams -----------------------------------------------------------

    def _team(self):
        team = Team.objects.create(
            name='Loop Team', lead=self.admin, enterprise=self.company_a,
        )
        team.members.add(self.admin, self.member)
        return team

    def test_plain_member_cannot_change_or_delete_a_team(self):
        team = self._team()
        self.client.force_authenticate(user=self.member)
        patch = self.client.patch(
            f'/api/users/teams/{team.id}/', {'name': 'Hijacked'}, format='json',
        )
        self.assertEqual(patch.status_code, status.HTTP_403_FORBIDDEN)
        delete = self.client.delete(f'/api/users/teams/{team.id}/')
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        team.refresh_from_db()
        self.assertEqual(team.name, 'Loop Team')

        self.client.force_authenticate(user=self.admin)
        ok = self.client.patch(
            f'/api/users/teams/{team.id}/', {'name': 'Renamed Team'}, format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK, ok.data)

    def test_team_cannot_add_a_member_from_another_company(self):
        team = self._team()
        self.client.force_authenticate(user=self.admin)
        res = self.client.patch(f'/api/users/teams/{team.id}/', {
            'members': [self.admin.id, self.member.id, self.admin_b.id],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(team.members.filter(pk=self.admin_b.pk).exists())

    def test_team_workload_and_activity_hide_other_company_people(self):
        team = self._team()
        # Simulate a bad legacy row with another company's user on the team.
        team.members.add(self.admin_b)
        AuditLog.objects.create(user=self.admin_b, action='FOREIGN_SECRET_ACTION')
        self.client.force_authenticate(user=self.admin)

        workload = self.client.get(f'/api/users/teams/{team.id}/workload/')
        self.assertEqual(workload.status_code, status.HTTP_200_OK)
        ids = [row['user_id'] for row in workload.data]
        self.assertIn(self.admin.id, ids)
        self.assertIn(self.member.id, ids)
        self.assertNotIn(self.admin_b.id, ids)

        activity = self.client.get(f'/api/users/teams/{team.id}/activity/')
        self.assertEqual(activity.status_code, status.HTTP_200_OK)
        self.assertNotIn(
            'FOREIGN_SECRET_ACTION', [row['action'] for row in activity.data],
        )

    def test_guest_cannot_create_or_change_a_team(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.post('/api/users/teams/', {'name': 'Guest Team'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    # --- billing ---------------------------------------------------------

    def test_member_cannot_change_the_billing_plan(self):
        plan = SubscriptionPlan.objects.create(
            name='PRO', price_monthly='12.50', max_users=100,
            max_storage_gb=100, features={},
        )
        self.client.force_authenticate(user=self.member)
        res = self.client.post('/api/users/billing/', {'plan_id': plan.id}, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(
            EnterpriseSubscription.objects.filter(enterprise=self.company_a).exists()
        )

        self.client.force_authenticate(user=self.admin)
        ok = self.client.post('/api/users/billing/', {'plan_id': plan.id}, format='json')
        self.assertEqual(ok.status_code, status.HTTP_200_OK, ok.data)

    # --- two-factor authentication --------------------------------------

    def test_2fa_secret_cannot_be_replaced_while_2fa_is_enabled(self):
        self.admin.generate_otp_secret()
        self.admin.is_2fa_enabled = True
        self.admin.save(update_fields=['is_2fa_enabled'])
        original = self.admin.otp_secret

        self.client.force_authenticate(user=self.admin)
        res = self.client.get('/api/users/2fa/setup/?regenerate=true')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn('otp_secret', res.data)
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.otp_secret, original)

    def test_change_password_rejects_a_weak_password(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.put('/api/users/change-password/', {
            'old_password': 'Password123!', 'new_password': '123',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.member.refresh_from_db()
        self.assertTrue(self.member.check_password('Password123!'))

    # --- social login ----------------------------------------------------

    def test_social_login_refuses_an_unverified_email(self):
        response = mock.Mock()
        response.json.return_value = {
            'email': self.admin.email, 'email_verified': False,
            'sub': 'google-unverified', 'name': 'Attacker',
        }
        response.raise_for_status.return_value = None
        response.ok = True
        with mock.patch('requests.get', return_value=response):
            res = self.client.post('/api/users/social-login/', {
                'provider': 'google', 'access_token': 'token',
            }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn('access', res.data)
        self.assertFalse(OAuthConnection.objects.filter(user=self.admin).exists())
