"""Chat, direct messages and announcements respect author and project roles."""
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember
from users.models import Enterprise, User


class MessagePermissionTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Msg A', domain='msg-a.test')
        self.company_b = Enterprise.objects.create(name='Msg B', domain='msg-b.test')
        self.alice = User.objects.create_user(
            username='msg_alice', email='alice@msg-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.bob = User.objects.create_user(
            username='msg_bob', email='bob@msg-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.viewer = User.objects.create_user(
            username='msg_viewer', email='viewer@msg-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='msg_outsider', email='user@msg-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Message Board', key='MSGB', created_by=self.alice,
            visibility='PRIVATE',
        )
        self.project.members.add(self.alice, self.bob, self.viewer)
        ProjectMember.objects.create(
            project=self.project, user=self.viewer,
            role=ProjectMember.Role.VIEWER,
        )

    def _create_dm(self):
        self.client.force_authenticate(user=self.alice)
        res = self.client.post('/api/collaboration/dms/', {
            'recipient': self.bob.id, 'text': 'Hello Bob',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        return res.data['id']

    def test_recipient_cannot_edit_or_delete_a_direct_message(self):
        dm_id = self._create_dm()
        self.client.force_authenticate(user=self.bob)
        listed = self.client.get('/api/collaboration/dms/', {'peer_id': self.alice.id})
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertIn('Hello Bob', [row['text'] for row in listed.data])

        res = self.client.patch(
            f'/api/collaboration/dms/{dm_id}/', {'text': 'Changed'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        res = self.client.delete(f'/api/collaboration/dms/{dm_id}/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.alice)
        res = self.client.patch(
            f'/api/collaboration/dms/{dm_id}/', {'text': 'Edited by sender'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        res = self.client.delete(f'/api/collaboration/dms/{dm_id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)

    def test_other_company_cannot_read_or_change_a_direct_message(self):
        dm_id = self._create_dm()
        self.client.force_authenticate(user=self.outsider)
        listed = self.client.get('/api/collaboration/dms/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data, [])
        res = self.client.patch(
            f'/api/collaboration/dms/{dm_id}/', {'text': 'Stolen'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.delete(f'/api/collaboration/dms/{dm_id}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def _create_chat(self):
        self.client.force_authenticate(user=self.alice)
        res = self.client.post('/api/collaboration/chat/', {
            'content_type': 'project', 'object_id': self.project.id,
            'text': 'Team note',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        return res.data['id']

    def test_reader_cannot_edit_or_delete_another_persons_chat_message(self):
        chat_id = self._create_chat()
        self.client.force_authenticate(user=self.bob)
        listed = self.client.get('/api/collaboration/chat/', {
            'content_type': 'project', 'object_id': self.project.id,
        })
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertIn('Team note', [row['text'] for row in listed.data])

        res = self.client.patch(
            f'/api/collaboration/chat/{chat_id}/', {'text': 'Changed'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        res = self.client.delete(f'/api/collaboration/chat/{chat_id}/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.alice)
        res = self.client.patch(
            f'/api/collaboration/chat/{chat_id}/', {'text': 'Edited by sender'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        res = self.client.delete(f'/api/collaboration/chat/{chat_id}/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)

    def test_other_company_cannot_read_or_change_chat_messages(self):
        chat_id = self._create_chat()
        self.client.force_authenticate(user=self.outsider)
        listed = self.client.get('/api/collaboration/chat/', {
            'content_type': 'project', 'object_id': self.project.id,
        })
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data, [])
        res = self.client.patch(
            f'/api/collaboration/chat/{chat_id}/', {'text': 'Stolen'}, format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.delete(f'/api/collaboration/chat/{chat_id}/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_viewer_cannot_post_an_announcement_but_writer_can(self):
        self.client.force_authenticate(user=self.viewer)
        res = self.client.post('/api/collaboration/announcements/', {
            'project': self.project.id, 'title': 'Viewer post', 'content': 'Should fail',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.bob)
        res = self.client.post('/api/collaboration/announcements/', {
            'project': self.project.id, 'title': 'Team update', 'content': 'We shipped',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        self.client.force_authenticate(user=self.viewer)
        listed = self.client.get(
            '/api/collaboration/announcements/', {'project_id': self.project.id},
        )
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        rows = listed.data['results'] if isinstance(listed.data, dict) else listed.data
        self.assertIn('Team update', [row['title'] for row in rows])

        self.client.force_authenticate(user=self.outsider)
        res = self.client.post('/api/collaboration/announcements/', {
            'project': self.project.id, 'title': 'Outside post', 'content': 'Should fail',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
