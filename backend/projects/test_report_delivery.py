from datetime import timedelta
from django.core import mail
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Enterprise, User
from .models import Project, ScheduledReport
from .report_delivery import deliver_due_scheduled_reports, deliver_report


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class ScheduledReportDeliveryTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Report Co', domain='reports.test')
        self.user = User.objects.create_user(
            username='report_owner', email='owner@reports.test',
            password='Password123!', enterprise=self.company, role='ADMIN',
        )
        self.project = Project.objects.create(
            name='Delivery Board', key='DLV', created_by=self.user, visibility='PRIVATE',
        )
        self.project.members.add(self.user)
        self.client.force_authenticate(user=self.user)

    def _report(self, **extra):
        data = {
            'name': 'Weekly Workload',
            'frequency': 'WEEKLY',
            'recipients': ['boss@reports.test'],
            'report_config': {'metric': 'workload', 'project_id': self.project.id},
            'created_by': self.user,
        }
        data.update(extra)
        return ScheduledReport.objects.create(**data)

    def test_due_report_sends_email_and_marks_last_run(self):
        report = self._report()
        results = deliver_due_scheduled_reports()
        self.assertEqual(len(results), 1)
        self.assertTrue(results[0]['processed'])
        self.assertEqual(results[0]['sent'], 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['boss@reports.test'])
        self.assertIn('Weekly Workload', mail.outbox[0].subject)
        self.assertIn('Delivery Board', mail.outbox[0].body)
        report.refresh_from_db()
        self.assertIsNotNone(report.last_run_at)

        # Running again on the same day is not due for a weekly report.
        second = deliver_due_scheduled_reports()
        self.assertFalse(second[0]['processed'])
        self.assertEqual(second[0]['reason'], 'not_due')
        self.assertEqual(len(mail.outbox), 1)

    def test_inactive_report_is_not_sent(self):
        report = self._report(is_active=False)
        self.assertEqual(deliver_due_scheduled_reports(), [])
        result = deliver_report(report)
        self.assertFalse(result['processed'])
        self.assertEqual(result['reason'], 'inactive')
        self.assertEqual(len(mail.outbox), 0)

    def test_report_without_recipients_is_skipped(self):
        self._report(recipients=[])
        results = deliver_due_scheduled_reports()
        self.assertFalse(results[0]['processed'])
        self.assertEqual(results[0]['reason'], 'no_recipients')
        self.assertEqual(len(mail.outbox), 0)

    def test_old_last_run_is_due_again(self):
        report = self._report(
            last_run_at=timezone.now() - timedelta(days=8),
        )
        results = deliver_due_scheduled_reports()
        self.assertTrue(results[0]['processed'])
        report.refresh_from_db()
        self.assertGreater(report.last_run_at, timezone.now() - timedelta(minutes=1))

    def test_send_now_endpoint_sends_owned_report(self):
        report = self._report()
        res = self.client.post(f'/api/projects/scheduled-reports/{report.id}/send_now/')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['sent'], 1)
        self.assertEqual(len(mail.outbox), 1)

        other = User.objects.create_user(
            username='report_other', email='other@reports.test',
            password='Password123!', enterprise=self.company, role='MEMBER',
        )
        self.client.force_authenticate(user=other)
        blocked = self.client.post(f'/api/projects/scheduled-reports/{report.id}/send_now/')
        self.assertEqual(blocked.status_code, status.HTTP_404_NOT_FOUND)
