"""Soft delete and restore for announcements and meeting notes."""
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import AuditLog
from collaboration.models import Announcement, MeetingNote
from projects.models import Project, ProjectMember
from users.models import Enterprise, User


class CollaborationSoftDeleteTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Collab Soft A', domain='collab-soft-a.test')
        self.company_b = Enterprise.objects.create(name='Collab Soft B', domain='collab-soft-b.test')
        self.admin_a = User.objects.create_user(
            username='collab_soft_admin_a', email='admin@collab-soft-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.author_a = User.objects.create_user(
            username='collab_soft_author_a', email='author@collab-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague_a = User.objects.create_user(
            username='collab_soft_colleague_a', email='colleague@collab-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.viewer_a = User.objects.create_user(
            username='collab_soft_viewer_a', email='viewer@collab-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='collab_soft_outsider_b', email='admin@collab-soft-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project_a = Project.objects.create(
            name='Collab Board A', key='CLBA', created_by=self.admin_a,
        )
        self.project_a.members.add(
            self.admin_a, self.author_a, self.colleague_a, self.viewer_a,
        )
        ProjectMember.objects.create(
            project=self.project_a, user=self.viewer_a,
            role=ProjectMember.Role.VIEWER,
        )
        self.project_b = Project.objects.create(
            name='Collab Board B', key='CLBB', created_by=self.outsider_b,
        )
        self.project_b.members.add(self.outsider_b)

        self.announcement_a = Announcement.objects.create(
            project=self.project_a, author=self.author_a,
            title='Company A announcement', content='Hello A',
        )
        self.announcement_b = Announcement.objects.create(
            project=self.project_b, author=self.outsider_b,
            title='Company B announcement', content='Hello B',
        )
        self.note_a = MeetingNote.objects.create(
            project=self.project_a, title='Company A meeting',
            created_by=self.author_a,
        )
        self.note_b = MeetingNote.objects.create(
            project=self.project_b, title='Company B meeting',
            created_by=self.outsider_b,
        )
        self.client.force_authenticate(user=self.author_a)

    def test_announcement_delete_hides_it_and_restore_brings_it_back(self):
        detail = f'/api/collaboration/announcements/{self.announcement_a.id}/'
        res = self.client.delete(detail)
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        deleted = Announcement.all_objects.get(pk=self.announcement_a.id)
        self.assertIsNotNone(deleted.deleted_at)
        self.assertEqual(deleted.deleted_by, self.author_a)
        self.assertFalse(Announcement.objects.filter(pk=self.announcement_a.id).exists())
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)

        listed = self.client.get('/api/collaboration/announcements/deleted/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [self.announcement_a.id])
        row = listed.data[0]
        self.assertEqual(row['title'], 'Company A announcement')
        self.assertEqual(row['project_name'], self.project_a.name)
        self.assertEqual(row['deleted_by_name'], self.author_a.username)
        self.assertTrue(row['can_restore'])

        restored = self.client.post(f'{detail}restore/')
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        self.assertIsNone(Announcement.objects.get(pk=self.announcement_a.id).deleted_at)
        self.assertTrue(AuditLog.objects.filter(
            action='RESTORE_ANNOUNCEMENT', object_id=self.announcement_a.id,
        ).exists())

    def test_announcement_restore_permission_and_company_isolation(self):
        self.client.delete(f'/api/collaboration/announcements/{self.announcement_a.id}/')

        # A colleague who can read the project cannot restore another person's post.
        self.client.force_authenticate(user=self.colleague_a)
        listed = self.client.get('/api/collaboration/announcements/deleted/')
        self.assertEqual(len(listed.data), 1)
        self.assertFalse(listed.data[0]['can_restore'])
        denied = self.client.post(
            f'/api/collaboration/announcements/{self.announcement_a.id}/restore/'
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # A company admin can restore it.
        self.client.force_authenticate(user=self.admin_a)
        allowed = self.client.post(
            f'/api/collaboration/announcements/{self.announcement_a.id}/restore/'
        )
        self.assertEqual(allowed.status_code, status.HTTP_200_OK, allowed.data)

        # Another company cannot see or restore the deleted announcement.
        self.client.force_authenticate(user=self.author_a)
        self.client.delete(f'/api/collaboration/announcements/{self.announcement_a.id}/')
        self.client.force_authenticate(user=self.outsider_b)
        self.assertEqual(
            self.client.get('/api/collaboration/announcements/deleted/').data, [],
        )
        denied_b = self.client.post(
            f'/api/collaboration/announcements/{self.announcement_a.id}/restore/'
        )
        self.assertEqual(denied_b.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Announcement.all_objects.filter(
            pk=self.announcement_a.id, deleted_at__isnull=False,
        ).exists())

    def test_meeting_note_delete_hides_it_and_restore_brings_it_back(self):
        detail = f'/api/collaboration/meetings/{self.note_a.id}/'
        res = self.client.delete(detail)
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        deleted = MeetingNote.all_objects.get(pk=self.note_a.id)
        self.assertIsNotNone(deleted.deleted_at)
        self.assertEqual(deleted.deleted_by, self.author_a)
        self.assertFalse(MeetingNote.objects.filter(pk=self.note_a.id).exists())
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)

        listed = self.client.get('/api/collaboration/meetings/deleted/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in listed.data], [self.note_a.id])
        row = listed.data[0]
        self.assertEqual(row['title'], 'Company A meeting')
        self.assertEqual(row['project_name'], self.project_a.name)
        self.assertEqual(row['deleted_by_name'], self.author_a.username)
        self.assertTrue(row['can_restore'])

        restored = self.client.post(f'{detail}restore/')
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        self.assertIsNone(MeetingNote.objects.get(pk=self.note_a.id).deleted_at)
        self.assertTrue(AuditLog.objects.filter(
            action='RESTORE_MEETING_NOTE', object_id=self.note_a.id,
        ).exists())

    def test_meeting_note_viewer_and_other_company_cannot_restore(self):
        self.client.delete(f'/api/collaboration/meetings/{self.note_a.id}/')

        self.client.force_authenticate(user=self.viewer_a)
        listed = self.client.get('/api/collaboration/meetings/deleted/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(len(listed.data), 1)
        self.assertFalse(listed.data[0]['can_restore'])
        denied = self.client.post(
            f'/api/collaboration/meetings/{self.note_a.id}/restore/'
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(MeetingNote.all_objects.filter(
            pk=self.note_a.id, deleted_at__isnull=False,
        ).exists())

        # A project writer restores it.
        self.client.force_authenticate(user=self.colleague_a)
        allowed = self.client.post(
            f'/api/collaboration/meetings/{self.note_a.id}/restore/'
        )
        self.assertEqual(allowed.status_code, status.HTTP_200_OK, allowed.data)

        # Another company gets 404 and an empty deleted list.
        self.client.force_authenticate(user=self.author_a)
        self.client.delete(f'/api/collaboration/meetings/{self.note_a.id}/')
        self.client.force_authenticate(user=self.outsider_b)
        self.assertEqual(
            self.client.get('/api/collaboration/meetings/deleted/').data, [],
        )
        denied_b = self.client.post(
            f'/api/collaboration/meetings/{self.note_a.id}/restore/'
        )
        self.assertEqual(denied_b.status_code, status.HTTP_404_NOT_FOUND)

    def test_cannot_restore_active_announcement_or_meeting_note(self):
        announcement = self.client.post(
            f'/api/collaboration/announcements/{self.announcement_a.id}/restore/'
        )
        self.assertEqual(announcement.status_code, status.HTTP_404_NOT_FOUND)
        note = self.client.post(
            f'/api/collaboration/meetings/{self.note_a.id}/restore/'
        )
        self.assertEqual(note.status_code, status.HTTP_404_NOT_FOUND)
