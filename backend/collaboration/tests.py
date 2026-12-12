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
