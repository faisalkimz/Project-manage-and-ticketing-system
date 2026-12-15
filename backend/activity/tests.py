from django.contrib.contenttypes.models import ContentType
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from collaboration.models import Notification
from knowledge.models import Document
from projects.models import Project, Task
from users.models import Enterprise, Team, User

from .models import Attachment, AuditLog, Comment, RecentItem


class CommentAttachmentAdminScopeTests(APITestCase):
    """An admin moderates comments/attachments inside their own company only."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Company A', domain='a.test')
        self.company_b = Enterprise.objects.create(name='Company B', domain='b.test')
        self.admin_a = User.objects.create_user(
            username='admin_a', email='admin_a@a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.admin_b = User.objects.create_user(
            username='admin_b', email='admin_b@b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.author_b = User.objects.create_user(
            username='author_b', email='author_b@b.test', password='Password123!',
            role='MEMBER', enterprise=self.company_b,
        )
        # A public document in company B is visible to everyone, so the review
        # reaches the comment itself rather than being filtered out first.
        self.document = Document.objects.create(
            title='Shared runbook', uploaded_by=self.author_b, is_public=True,
        )
        self.doc_ct = ContentType.objects.get_for_model(Document)

    def test_comment_edit_and_delete_are_company_scoped(self):
        comment = Comment.objects.create(
            user=self.author_b, text='Internal note',
            content_type=self.doc_ct, object_id=self.document.id,
        )
        detail = f'/api/activity/comments/{comment.id}/'
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(
            self.client.patch(detail, {'text': 'hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(
            self.client.patch(detail, {'text': 'moderated'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_204_NO_CONTENT)

    def test_attachment_edit_and_delete_are_company_scoped(self):
        attachment = Attachment.objects.create(
            file=SimpleUploadedFile('note.txt', b'hello'),
            uploaded_by=self.author_b,
            content_type=self.doc_ct, object_id=self.document.id,
        )
        detail = f'/api/activity/attachments/{attachment.id}/'
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_204_NO_CONTENT)


class RecentItemApiTests(APITestCase):
    """Recent items are private to one user and only show items they can open."""

    def setUp(self):
        self.company = Enterprise.objects.create(name='Recent Co', domain='recent.test')
        self.user = User.objects.create_user(
            username='recent_user', email='recent@recent.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='recent_colleague', email='colleague@recent.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='recent_outsider', email='out@recent.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.project = Project.objects.create(
            name='Recent Project', key='RCNT', created_by=self.user,
            visibility='PRIVATE',
        )
        self.project.members.add(self.user)
        self.task = Task.objects.create(project=self.project, title='Recent Task')
        self.private_project = Project.objects.create(
            name='Colleague Private', key='CLG', created_by=self.colleague,
            visibility='PRIVATE',
        )
        self.private_project.members.add(self.colleague)
        self.url = '/api/activity/recent/'

    def test_user_records_lists_and_clears_recent_items(self):
        self.client.force_authenticate(user=self.user)

        res = self.client.post(self.url, {
            'item_type': 'PROJECT', 'object_id': self.project.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['url'], f'/projects/{self.project.id}')

        res = self.client.post(self.url, {
            'item_type': 'TASK', 'object_id': self.task.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['url'], f'/projects/{self.project.id}/tasks/{self.task.key}')

        res = self.client.get(self.url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [row['item_type'] for row in res.data], ['TASK', 'PROJECT']
        )

        # Another user does not see these rows.
        self.client.force_authenticate(user=self.colleague)
        self.assertEqual(self.client.get(self.url).data, [])

        self.client.force_authenticate(user=self.user)
        res = self.client.delete(f'{self.url}clear/')
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.get(self.url).data, [])

    def test_cannot_record_or_keep_items_you_cannot_open(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.post(self.url, {
            'item_type': 'PROJECT', 'object_id': self.private_project.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.post(self.url, {
            'item_type': 'TASK', 'object_id': self.task.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(RecentItem.objects.exists())

        # A saved item disappears when the target is deleted or access is lost.
        self.client.force_authenticate(user=self.user)
        self.client.post(self.url, {
            'item_type': 'TASK', 'object_id': self.task.id,
        }, format='json')
        self.task.delete()
        self.assertEqual(self.client.get(self.url).data, [])

        shared = Project.objects.create(
            name='Shared Until Removed', key='SHRD', created_by=self.colleague,
            visibility='PRIVATE',
        )
        shared.members.add(self.colleague, self.user)
        self.client.post(self.url, {
            'item_type': 'PROJECT', 'object_id': shared.id,
        }, format='json')
        self.assertEqual(len(self.client.get(self.url).data), 1)
        shared.members.remove(self.user)
        self.assertEqual(self.client.get(self.url).data, [])


class MentionNotificationVisibilityTests(APITestCase):
    """A mention only notifies someone who can see the comment's target."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Mention A', domain='mention-a.test')
        self.company_b = Enterprise.objects.create(name='Mention B', domain='mention-b.test')
        self.author = User.objects.create_user(
            username='mention_author', email='author@mention-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.member_a = User.objects.create_user(
            username='mention_member_a', email='member@mention-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_a = User.objects.create_user(
            username='mention_outsider_a', email='outsider@mention-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.outsider_b = User.objects.create_user(
            username='mention_outsider_b', email='outsider@mention-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Mention Private Project', key='MNTV', created_by=self.author,
            visibility='PRIVATE',
        )
        self.project.members.add(self.author, self.member_a)

    def _comment(self, text, **extra):
        self.client.force_authenticate(user=self.author)
        payload = {
            'text': text,
            'content_type_name': 'project',
            'object_id': self.project.id,
        }
        payload.update(extra)
        return self.client.post('/api/activity/comments/', payload, format='json')

    def test_only_users_seeing_the_target_are_notified(self):
        res = self._comment(
            '@mention_member_a @mention_outsider_a @mention_outsider_b please review'
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        self.assertEqual(
            Notification.objects.filter(user=self.member_a).count(), 1
        )
        note = Notification.objects.get(user=self.member_a)
        self.assertIn('@mention_member_a', note.description)

        # Same company is not enough; a private project's non-member stays out.
        self.assertFalse(Notification.objects.filter(user=self.outsider_a).exists())
        # And a mention never reaches another company's notification feed.
        self.assertFalse(Notification.objects.filter(user=self.outsider_b).exists())

    def test_internal_comment_mentions_skip_non_managers(self):
        admin_a = User.objects.create_user(
            username='mention_admin_a', email='admin@mention-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.project.members.add(admin_a)

        res = self._comment(
            '@mention_member_a @mention_admin_a internal only', is_internal=True,
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        # The member sees the project but not internal comments, so no preview.
        self.assertFalse(Notification.objects.filter(user=self.member_a).exists())
        self.assertTrue(Notification.objects.filter(user=admin_a).exists())

    def test_mentions_on_a_public_target_reach_colleagues_only(self):
        self.project.visibility = 'PUBLIC'
        self.project.save(update_fields=['visibility'])

        res = self._comment(
            '@mention_outsider_a @mention_outsider_b sharing this with you'
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        # Public means "open inside the author's company", so the colleague
        # who is not a member can now open the project and sees the mention.
        self.assertTrue(Notification.objects.filter(user=self.outsider_a).exists())
        # It never reaches another company.
        self.assertFalse(Notification.objects.filter(user=self.outsider_b).exists())


class AuditLogScopeTests(APITestCase):
    """Audit history follows the project's visibility, not just the company."""

    def setUp(self):
        self.company = Enterprise.objects.create(name='Company', domain='company.test')
        self.owner = User.objects.create_user(
            username='owner', email='owner@company.test', password='Password123!',
            role='MEMBER', enterprise=self.company,
        )
        self.colleague = User.objects.create_user(
            username='colleague', email='colleague@company.test',
            password='Password123!', role='MEMBER', enterprise=self.company,
        )
        self.team = Team.objects.create(name='Alpha', enterprise=self.company)
        self.team.members.add(self.owner)
        self.project = Project.objects.create(
            name='Private Project', key='PRVT', created_by=self.owner,
            visibility='PRIVATE', team=self.team,
        )
        self.project.members.add(self.owner)
        self.log = AuditLog.objects.create(
            user=self.owner, action='UPDATE_PROJECT',
            content_type=ContentType.objects.get_for_model(Project),
            object_id=self.project.id, details={'name': 'Private Project'},
        )
        self.url = '/api/activity/audit-logs/'

    def test_colleague_cannot_read_private_project_history(self):
        self.client.force_authenticate(user=self.colleague)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn(self.log.id, [row['id'] for row in res.data])
        self.assertEqual(
            self.client.get(f'{self.url}?content_type=project&object_id={self.project.id}').data,
            [],
        )

    def test_foreign_company_history_stays_hidden(self):
        other_company = Enterprise.objects.create(name='Other', domain='other.test')
        stranger = User.objects.create_user(
            username='stranger', email='stranger@other.test',
            password='Password123!', role='MEMBER', enterprise=other_company,
        )
        task = Task.objects.create(project=self.project, title='Private task')
        log = AuditLog.objects.create(
            user=stranger, action='UPDATE_TASK',
            content_type=ContentType.objects.get_for_model(Task),
            object_id=task.id, details={'title': 'Private task'},
        )
        self.client.force_authenticate(user=stranger)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn(log.id, [row['id'] for row in res.data])

    def test_history_of_a_deleted_target_is_hidden(self):
        task = Task.objects.create(project=self.project, title='Gone soon')
        log = AuditLog.objects.create(
            user=self.owner, action='UPDATE_TASK',
            content_type=ContentType.objects.get_for_model(Task),
            object_id=task.id, details={'title': 'Gone soon'},
        )
        task.delete()

        self.client.force_authenticate(user=self.owner)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn(log.id, [row['id'] for row in res.data])

    def test_member_still_reads_their_own_project_history(self):
        self.client.force_authenticate(user=self.owner)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn(self.log.id, [row['id'] for row in res.data])

class UploadSizeLimitTests(APITestCase):
    """One upload must not be able to fill the disk."""

    def setUp(self):
        self.company = Enterprise.objects.create(name='Upload Co', domain='upload.test')
        self.user = User.objects.create_user(
            username='upload_user', email='upload@upload.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.project = Project.objects.create(
            name='Uploads', key='UPL', created_by=self.user, visibility='PUBLIC',
        )
        self.project.members.add(self.user)
        self.project_ct = ContentType.objects.get_for_model(Project)
        self.client.force_authenticate(user=self.user)

    def _upload(self, name, size):
        return self.client.post(
            '/api/activity/attachments/',
            {
                'file': SimpleUploadedFile(name, b'x' * size),
                'content_type': self.project_ct.id,
                'object_id': self.project.id,
            },
            format='multipart',
        )

    def test_upload_above_the_limit_is_refused(self):
        with self.settings(MAX_UPLOAD_BYTES=1024 * 1024):
            res = self._upload('too_big.bin', 2 * 1024 * 1024)
        self.assertEqual(res.status_code, 413)
        self.assertIn('too large', res.json()['detail'])
        self.assertFalse(Attachment.objects.exists())

    def test_upload_below_the_limit_is_saved(self):
        with self.settings(MAX_UPLOAD_BYTES=1024 * 1024):
            res = self._upload('small.txt', 10)
            self.assertEqual(res.status_code, 201)
            # Remove the saved file so the test leaves nothing behind.
            Attachment.objects.get(id=res.data['id']).file.delete()

class UploadFileTypeTests(APITestCase):
    """Programs and HTML/SVG pages must not enter the attachment table."""

    def setUp(self):
        self.company = Enterprise.objects.create(name='Types Co', domain='types.test')
        self.user = User.objects.create_user(
            username='types_user', email='types@types.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        self.project = Project.objects.create(
            name='Types', key='TYPE', created_by=self.user, visibility='PUBLIC',
        )
        self.project.members.add(self.user)
        self.project_ct = ContentType.objects.get_for_model(Project)
        self.client.force_authenticate(user=self.user)

    def _upload(self, name, content_type):
        return self.client.post(
            '/api/activity/attachments/',
            {
                'file': SimpleUploadedFile(name, b'<html><script>x</script></html>', content_type=content_type),
                'content_type': self.project_ct.id,
                'object_id': self.project.id,
            },
            format='multipart',
        )

    def test_html_upload_is_refused(self):
        res = self._upload('page.html', 'text/html')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(Attachment.objects.exists())

    def test_svg_upload_is_refused_by_type(self):
        res = self._upload('picture.txt', 'image/svg+xml')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(Attachment.objects.exists())

    def test_program_upload_is_refused_by_extension(self):
        res = self._upload('setup.exe', 'application/octet-stream')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(Attachment.objects.exists())

    def test_plain_text_upload_is_accepted(self):
        res = self._upload('readme.txt', 'text/plain')
        self.assertEqual(res.status_code, 201)
        Attachment.objects.get(id=res.data['id']).file.delete()


    def test_double_extension_is_refused(self):
        # A program named like a document must not pass the name check.
        res = self._upload('report.exe.pdf', 'application/pdf')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(Attachment.objects.exists())
