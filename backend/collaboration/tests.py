from rest_framework.test import APITestCase
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.contenttypes.models import ContentType
from users.models import User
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

    def test_sse_stream_once_with_query_token(self):
        token = str(RefreshToken.for_user(self.user).access_token)
        res = self.client.get(f'/api/collaboration/stream/?once=1&token={token}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res['Content-Type'], 'text/event-stream')
        body = b''.join(res.streaming_content).decode('utf-8')
        self.assertIn('"unread_notifications": 1', body)

    def test_sse_stream_requires_auth(self):
        res = self.client.get('/api/collaboration/stream/?once=1')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
