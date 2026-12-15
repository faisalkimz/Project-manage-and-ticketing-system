"""P0 item 4: general API throttle and document search visibility."""
from unittest.mock import patch

from django.conf import settings
from django.core.cache import cache
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework.throttling import UserRateThrottle

from users.models import Enterprise, User
from knowledge.models import Document


class GeneralThrottleTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.company = Enterprise.objects.create(name='Throttle Co', domain='throttle.test')
        self.user = User.objects.create_user(
            username='throttle_user', email='user@throttle.test',
            password='Password123!', enterprise=self.company, role='MEMBER',
        )
        self.client.force_authenticate(user=self.user)

    def tearDown(self):
        cache.clear()

    def test_general_throttle_is_configured(self):
        self.assertIn(
            'rest_framework.throttling.UserRateThrottle',
            settings.REST_FRAMEWORK['DEFAULT_THROTTLE_CLASSES'],
        )
        self.assertIn(
            'rest_framework.throttling.AnonRateThrottle',
            settings.REST_FRAMEWORK['DEFAULT_THROTTLE_CLASSES'],
        )
        self.assertIn('user', settings.REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'])
        self.assertIn('anon', settings.REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'])

    def test_general_user_throttle_returns_429(self):
        with patch.dict(UserRateThrottle.THROTTLE_RATES, {'user': '2/min'}):
            codes = [
                self.client.get('/api/projects/projects/').status_code
                for _ in range(3)
            ]
        self.assertEqual(codes[:2], [status.HTTP_200_OK, status.HTTP_200_OK])
        self.assertEqual(codes[2], status.HTTP_429_TOO_MANY_REQUESTS)


class DocumentSearchVisibilityTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Search A', domain='search-a.test')
        self.company_b = Enterprise.objects.create(name='Search B', domain='search-b.test')
        self.member_a = User.objects.create_user(
            username='search_member_a', email='member@search-a.test',
            password='Password123!', enterprise=self.company_a, role='MEMBER',
        )
        self.colleague_a = User.objects.create_user(
            username='search_colleague_a', email='colleague@search-a.test',
            password='Password123!', enterprise=self.company_a, role='MEMBER',
        )
        self.outsider_b = User.objects.create_user(
            username='search_outsider_b', email='outsider@search-b.test',
            password='Password123!', enterprise=self.company_b, role='MEMBER',
        )
        self.public_doc = Document.objects.create(
            title='Public Handbook Zebra', description='zebra guide',
            uploaded_by=self.member_a, is_public=True,
        )
        self.private_doc = Document.objects.create(
            title='Private Zebra Plan', description='secret zebra',
            uploaded_by=self.member_a, is_public=False,
        )

    def test_public_document_is_visible_inside_company_only(self):
        self.client.force_authenticate(user=self.colleague_a)
        res = self.client.get('/api/knowledge/documents/search/', {'q': 'Zebra'})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        titles = [row['title'] for row in res.data]
        self.assertIn('Public Handbook Zebra', titles)
        self.assertNotIn('Private Zebra Plan', titles)

        self.client.force_authenticate(user=self.outsider_b)
        res = self.client.get('/api/knowledge/documents/search/', {'q': 'Zebra'})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, [])
        detail = self.client.get(f'/api/knowledge/documents/{self.public_doc.id}/')
        self.assertEqual(detail.status_code, status.HTTP_404_NOT_FOUND)

    def test_outsider_cannot_download_document_pdf(self):
        self.client.force_authenticate(user=self.member_a)
        own = self.client.get(f'/api/knowledge/documents/{self.public_doc.id}/export_pdf/')
        self.assertEqual(own.status_code, status.HTTP_200_OK)
        self.assertEqual(own['Content-Type'], 'application/pdf')
        self.assertTrue(own.content.startswith(b'%PDF'))

        self.client.force_authenticate(user=self.outsider_b)
        blocked = self.client.get(f'/api/knowledge/documents/{self.public_doc.id}/export_pdf/')
        self.assertEqual(blocked.status_code, status.HTTP_404_NOT_FOUND)

    def test_document_comments_use_generic_comment_visibility(self):
        self.client.force_authenticate(user=self.colleague_a)
        created = self.client.post('/api/activity/comments/', {
            'content_type_name': 'document',
            'object_id': self.public_doc.id,
            'text': 'Looks good to me',
        }, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)

        listed = self.client.get('/api/activity/comments/', {
            'content_type': 'document', 'object_id': self.public_doc.id,
        })
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        rows = listed.data.get('results') if isinstance(listed.data, dict) else listed.data
        texts = [row['text'] for row in rows]
        self.assertIn('Looks good to me', texts)

        self.client.force_authenticate(user=self.outsider_b)
        blocked = self.client.post('/api/activity/comments/', {
            'content_type_name': 'document',
            'object_id': self.public_doc.id,
            'text': 'should be refused',
        }, format='json')
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        listed = self.client.get('/api/activity/comments/', {
            'content_type': 'document', 'object_id': self.public_doc.id,
        })
        rows = listed.data.get('results') if isinstance(listed.data, dict) else listed.data
        self.assertEqual(rows, [])
