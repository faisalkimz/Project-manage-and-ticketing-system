"""Soft delete and restore for comments, with company isolation."""
from django.contrib.contenttypes.models import ContentType
from rest_framework import status
from rest_framework.test import APITestCase

from activity.models import AuditLog, Comment
from projects.models import Project, Task
from users.models import Enterprise, User


class CommentSoftDeleteTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Comment Soft A', domain='comment-soft-a.test')
        self.company_b = Enterprise.objects.create(name='Comment Soft B', domain='comment-soft-b.test')
        self.owner_a = User.objects.create_user(
            username='comment_soft_owner_a', email='owner@comment-soft-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.member_a = User.objects.create_user(
            username='comment_soft_member_a', email='member@comment-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.colleague_a = User.objects.create_user(
            username='comment_soft_colleague_a', email='colleague@comment-soft-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='comment_soft_outsider_b', email='admin@comment-soft-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )
        self.project_a = Project.objects.create(
            name='Comment Project A', key='CMA', created_by=self.owner_a,
        )
        self.project_a.members.add(self.owner_a, self.member_a, self.colleague_a)
        self.task_a = Task.objects.create(project=self.project_a, title='Task A')
        self.project_b = Project.objects.create(
            name='Comment Project B', key='CMB', created_by=self.outsider_b,
        )
        self.project_b.members.add(self.outsider_b)
        self.task_b = Task.objects.create(project=self.project_b, title='Task B')

        task_ct = ContentType.objects.get_for_model(Task)
        self.comment_a = Comment.objects.create(
            user=self.member_a, text='Comment on A', content_type=task_ct,
            object_id=self.task_a.id,
        )
        self.comment_b = Comment.objects.create(
            user=self.outsider_b, text='Comment on B', content_type=task_ct,
            object_id=self.task_b.id,
        )
        self.client.force_authenticate(user=self.member_a)

    def test_comment_delete_hides_it_and_restore_brings_it_back(self):
        detail = f'/api/activity/comments/{self.comment_a.id}/'
        res = self.client.delete(detail)
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        deleted = Comment.all_objects.get(pk=self.comment_a.id)
        self.assertIsNotNone(deleted.deleted_at)
        self.assertEqual(deleted.deleted_by, self.member_a)
        self.assertFalse(Comment.objects.filter(pk=self.comment_a.id).exists())
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        listed = self.client.get('/api/activity/comments/', {
            'content_type': 'task', 'object_id': self.task_a.id,
        })
        self.assertNotIn(self.comment_a.id, [row['id'] for row in listed.data])

        deleted_list = self.client.get('/api/activity/comments/deleted/')
        self.assertEqual(deleted_list.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in deleted_list.data], [self.comment_a.id])
        self.assertEqual(deleted_list.data[0]['deleted_by_name'], self.member_a.username)
        self.assertTrue(deleted_list.data[0]['can_restore'])

        restored = self.client.post(f'{detail}restore/')
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        self.assertIsNone(Comment.objects.get(pk=self.comment_a.id).deleted_at)
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_200_OK)
        self.assertTrue(AuditLog.objects.filter(
            action='RESTORE_COMMENT', object_id=self.comment_a.id,
        ).exists())

    def test_comment_company_isolation_for_deleted_list_and_restore(self):
        self.client.delete(f'/api/activity/comments/{self.comment_a.id}/')

        self.client.force_authenticate(user=self.outsider_b)
        self.assertEqual(
            self.client.get('/api/activity/comments/deleted/').data, [],
        )
        denied = self.client.post(f'/api/activity/comments/{self.comment_a.id}/restore/')
        self.assertEqual(denied.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Comment.all_objects.filter(
            pk=self.comment_a.id, deleted_at__isnull=False,
        ).exists())

        self.client.delete(f'/api/activity/comments/{self.comment_b.id}/')
        self.client.force_authenticate(user=self.member_a)
        listed = self.client.get('/api/activity/comments/deleted/')
        self.assertNotIn(self.comment_b.id, [row['id'] for row in listed.data])
        denied_b = self.client.post(
            f'/api/activity/comments/{self.comment_b.id}/restore/'
        )
        self.assertEqual(denied_b.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Comment.all_objects.filter(
            pk=self.comment_b.id, deleted_at__isnull=False,
        ).exists())

    def test_other_member_cannot_restore_a_comment(self):
        self.client.delete(f'/api/activity/comments/{self.comment_a.id}/')
        self.client.force_authenticate(user=self.colleague_a)
        listed = self.client.get('/api/activity/comments/deleted/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data[0]['deleted_by_name'], self.member_a.username)
        self.assertFalse(listed.data[0]['can_restore'])
        denied = self.client.post(f'/api/activity/comments/{self.comment_a.id}/restore/')
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Comment.all_objects.filter(
            pk=self.comment_a.id, deleted_at__isnull=False,
        ).exists())

        self.client.force_authenticate(user=self.owner_a)
        allowed = self.client.post(f'/api/activity/comments/{self.comment_a.id}/restore/')
        self.assertEqual(allowed.status_code, status.HTTP_200_OK, allowed.data)

    def test_cannot_restore_an_active_comment(self):
        res = self.client.post(f'/api/activity/comments/{self.comment_a.id}/restore/')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
