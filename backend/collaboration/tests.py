import json
from unittest import mock
from rest_framework.test import APITestCase
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.contenttypes.models import ContentType
from users.models import User
from activity.models import Comment
from tickets.models import Ticket
from .models import Notification


class CollaborationRealtimeTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='sse_user', email='sse@test.com', password='Password123!')
        ct = ContentType.objects.get_for_model(User)
        Notification.objects.create(
            user=self.user,
            actor=self.user,
            verb='pinged',
            content_type=ct,
            object_id=self.user.id,
            description='Test alert'
        )

    def _ticket(self, **request_kwargs):
        """Ask for a stream ticket the way the browser does: with a header."""
        token = str(RefreshToken.for_user(self.user).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        res = self.client.post('/api/collaboration/stream-ticket/', **request_kwargs)
        self.client.credentials()
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        return res.data['ticket']

    def test_sse_stream_once_with_ticket(self):
        ticket = self._ticket()
        res = self.client.get(f'/api/collaboration/stream/?once=1&ticket={ticket}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res['Content-Type'], 'text/event-stream')
        body = b''.join(res.streaming_content).decode('utf-8')
        self.assertIn('"unread_notifications": 1', body)

    def _pulse(self):
        """One snapshot pulse, parsed the way the browser reads it."""
        ticket = self._ticket()
        res = self.client.get(f'/api/collaboration/stream/?once=1&ticket={ticket}')
        body = b''.join(res.streaming_content).decode('utf-8')
        data = next(line[6:] for line in body.splitlines() if line.startswith('data: '))
        return json.loads(data)

    def test_pulse_tracks_visible_tickets_and_comments(self):
        first = self._pulse()
        self.assertIn('tickets_version', first)
        self.assertIn('comments_version', first)

        outsider = User.objects.create_user(
            username='sse_outsider', email='sse_outsider@test.com', password='Password123!',
        )
        Ticket.objects.create(title='Other tenant', description='x', submitted_by=outsider)
        hidden = self._pulse()
        self.assertEqual(hidden['tickets_version'], first['tickets_version'])
        self.assertEqual(hidden['comments_version'], first['comments_version'])

        ticket = Ticket.objects.create(
            title='Printer down', description='It smokes', submitted_by=self.user,
        )
        visible = self._pulse()
        self.assertNotEqual(visible['tickets_version'], hidden['tickets_version'])

        Comment.objects.create(
            user=self.user,
            text='An agent is looking at this.',
            content_type=ContentType.objects.get_for_model(Ticket),
            object_id=ticket.id,
        )
        commented = self._pulse()
        self.assertNotEqual(commented['comments_version'], visible['comments_version'])

    def test_sse_stream_requires_auth(self):
        res = self.client.get('/api/collaboration/stream/?once=1')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_sse_stream_refuses_raw_access_token_in_query(self):
        """The access token must not act as a URL credential any more."""
        token = str(RefreshToken.for_user(self.user).access_token)
        res = self.client.get(f'/api/collaboration/stream/?once=1&token={token}')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_sse_stream_refuses_forged_ticket(self):
        res = self.client.get('/api/collaboration/stream/?once=1&ticket=forged')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_sse_stream_refuses_expired_ticket(self):
        ticket = self._ticket()
        with mock.patch('collaboration.tickets.STREAM_TICKET_MAX_AGE', -1):
            res = self.client.get(f'/api/collaboration/stream/?once=1&ticket={ticket}')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_stream_ticket_requires_auth(self):
        res = self.client.post('/api/collaboration/stream-ticket/')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_stream_ticket_obeys_ip_allowlist(self):
        self.user.enforce_ip_whitelist = True
        self.user.ip_whitelist = ['203.0.113.10']
        self.user.save(update_fields=['enforce_ip_whitelist', 'ip_whitelist'])
        ticket = self._ticket()
        url = f'/api/collaboration/stream/?once=1&ticket={ticket}'

        blocked = self.client.get(url, REMOTE_ADDR='198.51.100.20')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

        allowed = self.client.get(url, REMOTE_ADDR='203.0.113.10')
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)


class DirectMessageFileTypeTests(APITestCase):
    """A file sent in a direct message gets the same upload check."""

    def setUp(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        self.SimpleUploadedFile = SimpleUploadedFile
        self.sender = User.objects.create_user(
            username='dm_sender', email='dm_sender@test.com', password='Password123!'
        )
        self.recipient = User.objects.create_user(
            username='dm_recipient', email='dm_recipient@test.com', password='Password123!'
        )
        self.client.force_authenticate(user=self.sender)

    def test_html_file_is_refused(self):
        res = self.client.post(
            '/api/collaboration/dms/',
            {
                'recipient': self.recipient.id,
                'text': 'see attached',
                'file': self.SimpleUploadedFile(
                    'page.html', b'<html><script>x</script></html>',
                    content_type='text/html',
                ),
            },
            format='multipart',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)


class MeetingAndCheckInTests(APITestCase):
    """Meeting notes and automatic check-ins stay inside project and company scope."""

    def setUp(self):
        from projects.models import Project, ProjectMember
        from users.models import Enterprise, Team

        self.Project = Project
        self.ProjectMember = ProjectMember
        self.org_a = Enterprise.objects.create(name='Meet Org A', domain='meet-a.test')
        self.org_b = Enterprise.objects.create(name='Meet Org B', domain='meet-b.test')
        self.owner = User.objects.create_user(
            username='meet_owner', email='owner@meet-a.test', password='Password123!',
            role='ADMIN', enterprise=self.org_a,
        )
        self.member = User.objects.create_user(
            username='meet_member', email='member@meet-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.viewer = User.objects.create_user(
            username='meet_viewer', email='viewer@meet-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.colleague = User.objects.create_user(
            username='meet_colleague', email='colleague@meet-a.test', password='Password123!',
            role='MEMBER', enterprise=self.org_a,
        )
        self.outsider = User.objects.create_user(
            username='meet_outsider', email='outsider@meet-b.test', password='Password123!',
            role='ADMIN', enterprise=self.org_b,
        )
        self.team_a = Team.objects.create(name='Meet Team', enterprise=self.org_a)
        self.team_a.members.add(self.owner, self.member, self.viewer)
        self.project = Project.objects.create(
            name='Meet Project', key='MEET', created_by=self.owner,
            visibility='PRIVATE', team=self.team_a,
        )
        self.project.members.add(self.owner, self.member, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.member, role='MEMBER',
        )
        ProjectMember.objects.create(
            project=self.project, user=self.viewer, role='VIEWER',
        )
        self.foreign_project = Project.objects.create(
            name='Foreign Meet', key='FORE', created_by=self.outsider,
            visibility='PRIVATE',
        )
        self.foreign_project.members.add(self.outsider)
        self.meetings_url = '/api/collaboration/meetings/'
        self.schedules_url = '/api/collaboration/check-in-schedules/'
        self.checkins_url = '/api/collaboration/check-ins/'
        self.client.force_authenticate(user=self.owner)

    def _meeting(self, **payload):
        data = {
            'project': self.project.id,
            'title': 'Sprint planning',
            'agenda': 'Plan sprint 7',
            'notes': 'Agreed on scope',
            'action_items': 'Start API work',
            'attendees': [self.member.id],
        }
        data.update(payload)
        return self.client.post(self.meetings_url, data, format='json')

    def test_meeting_notes_are_saved_listed_and_filtered_by_project(self):
        res = self._meeting()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['created_by'], self.owner.id)
        self.assertEqual(res.data['project_name'], 'Meet Project')
        self.assertEqual(
            [row['id'] for row in res.data['attendees_details']], [self.member.id],
        )
        self.assertTrue(res.data['can_edit'])

        listed = self.client.get(f'{self.meetings_url}?project_id={self.project.id}')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [res.data['id']])

        updated = self.client.patch(
            f"{self.meetings_url}{res.data['id']}/",
            {'notes': 'Updated notes', 'action_items': 'Finish API'},
            format='json',
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK, updated.data)
        self.assertEqual(updated.data['notes'], 'Updated notes')

        deleted = self.client.delete(f"{self.meetings_url}{res.data['id']}/")
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)

    def test_project_viewer_can_read_meetings_but_not_change_them(self):
        meeting = self._meeting().data
        self.client.force_authenticate(user=self.viewer)
        self.assertEqual(
            self.client.get(f"{self.meetings_url}{meeting['id']}/").status_code,
            status.HTTP_200_OK,
        )
        self.assertFalse(
            self.client.get(f"{self.meetings_url}{meeting['id']}/").data['can_edit']
        )
        self.assertEqual(
            self.client.post(self.meetings_url, {
                'project': self.project.id, 'title': 'Viewer meeting',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                f"{self.meetings_url}{meeting['id']}/",
                {'title': 'Hijacked'}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(
                f"{self.meetings_url}{meeting['id']}/"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_meeting_attendees_and_notes_stay_inside_company_and_project(self):
        leaky = self._meeting(attendees=[self.outsider.id])
        self.assertEqual(leaky.status_code, status.HTTP_403_FORBIDDEN)

        meeting = self._meeting().data
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(self.meetings_url).data, [])
        detail = f"{self.meetings_url}{meeting['id']}/"
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail, {'title': 'Foreign edit'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_404_NOT_FOUND)
        foreign_create = self.client.post(self.meetings_url, {
            'project': self.project.id, 'title': 'Foreign meeting',
        }, format='json')
        self.assertEqual(foreign_create.status_code, status.HTTP_403_FORBIDDEN)

        # A same-company colleague who is not on the project cannot see it.
        self.client.force_authenticate(user=self.colleague)
        self.assertEqual(self.client.get(self.meetings_url).data, [])
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        blocked = self.client.post(self.meetings_url, {
            'project': self.project.id, 'title': 'Colleague meeting',
        }, format='json')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

    def test_checkin_schedule_crud_and_company_isolation(self):
        res = self.client.post(self.schedules_url, {
            'project': self.project.id,
            'title': 'Weekly status',
            'question': 'What did you finish this week?',
            'frequency': 'WEEKLY',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['created_by'], self.owner.id)
        self.assertEqual(res.data['project_name'], 'Meet Project')
        schedule_id = res.data['id']
        detail = f'{self.schedules_url}{schedule_id}/'

        self.assertEqual(
            self.client.patch(detail, {'title': 'Status check'}, format='json').data['title'],
            'Status check',
        )

        self.client.force_authenticate(user=self.viewer)
        self.assertEqual(
            self.client.get(detail).status_code, status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.post(self.schedules_url, {
                'project': self.project.id, 'title': 'Viewer check',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(f'{detail}run/', {}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(self.schedules_url).data, [])
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail, {'title': 'Hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.post(self.schedules_url, {
                'project': self.project.id, 'title': 'Foreign check',
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.owner)
        deleted = self.client.delete(detail)
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)

    def test_run_checkins_creates_once_and_members_respond(self):
        from django.core.management import call_command
        from .models import CheckIn, Notification

        schedule = self.client.post(self.schedules_url, {
            'project': self.project.id,
            'title': 'Daily standup',
            'question': 'What are you working on today?',
            'frequency': 'DAILY',
        }, format='json').data

        call_command('run_checkins')
        call_command('run_checkins')

        check_ins = CheckIn.objects.filter(schedule_id=schedule['id'])
        self.assertEqual(check_ins.count(), 3)
        self.assertEqual(
            set(check_ins.values_list('user__username', flat=True)),
            {'meet_owner', 'meet_member', 'meet_viewer'},
        )
        self.assertTrue(all(row.status == 'PENDING' for row in check_ins))
        self.assertEqual(
            Notification.objects.filter(verb='sent you a check-in').count(), 3,
        )

        own = check_ins.get(user=self.member)
        other = check_ins.get(user=self.owner)
        self.client.force_authenticate(user=self.member)
        listed = self.client.get(f'{self.checkins_url}?mine=1')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [own.id])
        self.assertTrue(listed.data[0]['can_respond'])

        empty = self.client.post(
            f'{self.checkins_url}{own.id}/respond/', {'response': '   '}, format='json',
        )
        self.assertEqual(empty.status_code, status.HTTP_400_BAD_REQUEST)
        answered = self.client.post(
            f'{self.checkins_url}{own.id}/respond/',
            {'response': 'Working on API', 'blockers': 'Need staging'},
            format='json',
        )
        self.assertEqual(answered.status_code, status.HTTP_200_OK, answered.data)
        self.assertEqual(answered.data['status'], 'RESPONDED')
        self.assertEqual(answered.data['response'], 'Working on API')
        self.assertEqual(answered.data['blockers'], 'Need staging')
        self.assertIsNotNone(answered.data['responded_at'])
        again = self.client.post(
            f'{self.checkins_url}{own.id}/respond/',
            {'response': 'Second answer'}, format='json',
        )
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

        # The manager sees every check-in in the project, but cannot answer
        # someone else's check-in.
        self.client.force_authenticate(user=self.owner)
        all_rows = self.client.get(self.checkins_url)
        self.assertEqual(len(all_rows.data), 3)
        hijack = self.client.post(
            f'{self.checkins_url}{own.id}/respond/',
            {'response': 'Manager answer'}, format='json',
        )
        self.assertEqual(hijack.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotEqual(
            self.client.post(
                f'{self.checkins_url}{other.id}/respond/',
                {'response': 'Owner answer'}, format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Another company sees no check-ins and cannot answer one.
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(self.checkins_url).data, [])
        self.assertEqual(
            self.client.post(
                f'{self.checkins_url}{own.id}/respond/',
                {'response': 'Foreign answer'}, format='json',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_schedule_run_action_and_inactive_schedules(self):
        from django.core.management import call_command
        from .models import CheckIn

        active = self.client.post(self.schedules_url, {
            'project': self.project.id, 'title': 'Active check',
            'frequency': 'DAILY',
        }, format='json').data
        inactive = self.client.post(self.schedules_url, {
            'project': self.project.id, 'title': 'Paused check',
            'frequency': 'DAILY', 'is_active': False,
        }, format='json').data

        call_command('run_checkins')
        self.assertEqual(CheckIn.objects.filter(schedule_id=active['id']).count(), 3)
        self.assertEqual(CheckIn.objects.filter(schedule_id=inactive['id']).count(), 0)

        rerun = self.client.post(
            f"{self.schedules_url}{active['id']}/run/", {}, format='json',
        )
        self.assertEqual(rerun.status_code, status.HTTP_200_OK, rerun.data)
        self.assertEqual(rerun.data['created'], 0)

        second = self.client.post(self.schedules_url, {
            'project': self.project.id, 'title': 'Second active',
            'frequency': 'DAILY',
        }, format='json').data
        first_run = self.client.post(
            f"{self.schedules_url}{second['id']}/run/", {}, format='json',
        )
        self.assertEqual(first_run.status_code, status.HTTP_201_CREATED, first_run.data)
        self.assertEqual(first_run.data['created'], 3)
        self.assertEqual(len(first_run.data['check_ins']), 3)

    def test_weekly_schedule_creates_one_check_in_per_week(self):
        from datetime import date
        from .checkins import generate_check_ins
        from .models import CheckIn

        schedule_data = self.client.post(self.schedules_url, {
            'project': self.project.id, 'title': 'Weekly review',
            'frequency': 'WEEKLY',
        }, format='json').data
        from .models import CheckInSchedule

        schedule = CheckInSchedule.objects.get(pk=schedule_data['id'])
        # 2026-12-16 is a Wednesday; the week starts on Monday 2026-12-14.
        first = generate_check_ins(schedule, today=date(2026, 12, 16))
        self.assertEqual(len(first), 3)
        self.assertTrue(all(row.due_date == date(2026, 12, 14) for row in first))
        same_week = generate_check_ins(schedule, today=date(2026, 12, 18))
        self.assertEqual(same_week, [])
        next_week = generate_check_ins(schedule, today=date(2026, 12, 21))
        self.assertEqual(len(next_week), 3)
        self.assertEqual(CheckIn.objects.filter(schedule=schedule).count(), 6)
