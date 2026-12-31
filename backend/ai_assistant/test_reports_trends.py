import os
from datetime import timedelta
from unittest.mock import patch

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectRisk, Task, TaskHistory
from users.models import Enterprise, User
from .models import AIReport, AIRequestLog


class AIReportTests(APITestCase):
    def setUp(self):
        self.company_a = Enterprise.objects.create(name='Report Co A', domain='report-a.test')
        self.company_b = Enterprise.objects.create(name='Report Co B', domain='report-b.test')
        self.user = User.objects.create_user(
            username='report_owner', email='owner@report-a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.mate = User.objects.create_user(
            username='report_mate', email='mate@report-a.test', password='Password123!',
            role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='report_out', email='out@report-b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(name='Report Project', key='RPT', created_by=self.user)
        self.project.members.add(self.user)
        self.client.force_authenticate(user=self.user)

    def _create(self, **extra):
        data = {
            'title': 'Overdue tasks review',
            'report_type': 'ANSWER',
            'question': 'What tasks are overdue?',
            'summary': 'Two tasks are overdue.',
            'content': {'answer': 'PRJ-1 and PRJ-2 are overdue.'},
        }
        data.update(extra)
        return self.client.post('/api/ai/reports/', data, format='json')

    def test_create_report_sets_owner_and_company(self):
        res = self._create(project=self.project.id)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data['project_name'], 'Report Project')
        report = AIReport.objects.get(pk=res.data['id'])
        self.assertEqual(report.user, self.user)
        self.assertEqual(report.enterprise, self.company_a)
        self.assertFalse(report.is_shared)

    def test_report_requires_title_and_valid_type(self):
        self.assertEqual(self._create(title='  ').status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self._create(report_type='BOGUS').status_code, status.HTTP_400_BAD_REQUEST)

    def test_cannot_save_report_for_project_outside_access(self):
        self.client.force_authenticate(user=self.outsider)
        res = self._create(project=self.project.id)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('project', res.data)

    def test_private_report_hidden_and_shared_report_visible_in_same_company(self):
        private_id = self._create(title='Private note').data['id']
        shared_id = self._create(title='Shared note', is_shared=True).data['id']

        self.client.force_authenticate(user=self.mate)
        res = self.client.get('/api/ai/reports/')
        ids = [row['id'] for row in res.data['results'] if 'id' in row] if isinstance(res.data, dict) else [row['id'] for row in res.data]
        self.assertNotIn(private_id, ids)
        self.assertIn(shared_id, ids)

        self.client.force_authenticate(user=self.outsider)
        other = self._create(title='Other company note', is_shared=True)
        self.assertEqual(other.status_code, status.HTTP_201_CREATED)
        res = self.client.get('/api/ai/reports/')
        rows = res.data['results'] if isinstance(res.data, dict) else res.data
        self.assertEqual([row['id'] for row in rows], [other.data['id']])

    def test_only_owner_can_update_or_delete(self):
        report_id = self._create(is_shared=True).data['id']
        self.client.force_authenticate(user=self.mate)
        res = self.client.patch(f'/api/ai/reports/{report_id}/', {'title': 'Changed'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.delete(f'/api/ai/reports/{report_id}/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.user)
        res = self.client.patch(f'/api/ai/reports/{report_id}/', {'is_shared': False}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data['is_shared'])
        self.assertEqual(
            self.client.delete(f'/api/ai/reports/{report_id}/').status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_answer_history_mine_filter_keeps_company_scope(self):
        AIRequestLog.objects.create(
            user=self.user, request_type='QA', input_text='my q', output_text='my a'
        )
        AIRequestLog.objects.create(
            user=self.mate, request_type='QA', input_text='mate q', output_text='mate a'
        )
        res = self.client.get('/api/ai/logs/', {'mine': '1'})
        rows = res.data['results'] if isinstance(res.data, dict) else res.data
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['input_text'], 'my q')

        res = self.client.get('/api/ai/logs/', {'request_type': 'QA'})
        rows = res.data['results'] if isinstance(res.data, dict) else res.data
        self.assertEqual(len(rows), 2)


class RiskTrendTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Trend Co', domain='trend.test')
        self.other = Enterprise.objects.create(name='Other Co', domain='other-trend.test')
        self.user = User.objects.create_user(
            username='trend_user', email='trend@trend.test', password='Password123!',
            role='ADMIN', enterprise=self.company,
        )
        self.outsider = User.objects.create_user(
            username='trend_out', email='out@other-trend.test', password='Password123!',
            role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(name='Trend Project', key='TRD', created_by=self.user)
        self.project.members.add(self.user)
        self.client.force_authenticate(user=self.user)

    def _age_task(self, task, days):
        Task.objects.filter(pk=task.pk).update(created_at=timezone.now() - timedelta(days=days))

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_risk_review_includes_weekly_trend_from_project_history(self):
        now = timezone.now()
        done_task = Task.objects.create(project=self.project, title='Done task', status='DONE')
        history = TaskHistory.objects.create(task=done_task, status='DONE', changed_by=self.user)
        TaskHistory.objects.filter(pk=history.pk).update(changed_at=now - timedelta(days=2))
        self._age_task(done_task, 4)

        late_task = Task.objects.create(
            project=self.project, title='Late task', status='TODO',
            due_date=now - timedelta(days=1),
        )
        self._age_task(late_task, 1)

        ProjectRisk.objects.create(
            project=self.project, title='Big vendor risk', probability=4, impact=4,
        )

        res = self.client.post('/api/ai/analyze-risk/', {'project_id': self.project.id}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        trend = res.data['trend']
        self.assertEqual(len(trend['weeks']), 4)
        self.assertEqual(trend['completed_last_4_weeks'], 1)
        self.assertEqual(trend['created_last_4_weeks'], 2)
        self.assertEqual(trend['overdue_tasks'], 1)
        self.assertEqual(trend['open_risks'], 1)
        self.assertEqual(trend['high_risks'], 1)
        self.assertIn(trend['direction'], ('IMPROVING', 'WORSENING', 'STABLE', 'UNKNOWN'))
        self.assertTrue(trend['reasons'])
        self.assertIn('risk_level', res.data)
        self.assertIn('recommendations', res.data)

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_worsening_trend_raises_the_risk_level(self):
        for index in range(3):
            task = Task.objects.create(project=self.project, title=f'New task {index}', status='TODO')
            self._age_task(task, 3)

        res = self.client.post('/api/ai/analyze-risk/', {'project_id': self.project.id}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['trend']['direction'], 'WORSENING')
        self.assertEqual(res.data['risk_level'], 'MEDIUM')
        self.assertEqual(res.data['score'], 80)
        self.assertTrue(any('slowdown' in item.lower() for item in res.data['recommendations']))
        self.assertIn('Trend is worsening', res.data['summary'])

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_risk_review_hides_other_company_project(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.post('/api/ai/analyze-risk/', {'project_id': self.project.id}, format='json')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
