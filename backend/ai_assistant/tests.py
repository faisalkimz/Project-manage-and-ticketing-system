import os
from unittest.mock import patch

from rest_framework.test import APITestCase
from rest_framework import status
from users.models import User
from projects.models import Project, Task, Sprint
from .services import AIService


class AIStatusTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='ai_status_user', email='ai_status@test.com',
            password='Password123!', role='ADMIN',
        )
        self.client.force_authenticate(user=self.user)

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_status_reports_fallback_when_no_key_is_set(self):
        res = self.client.get('/api/ai/status/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data['configured'])
        self.assertEqual(res.data['mode'], 'FALLBACK')
        self.assertEqual(res.data['provider'], '')
        self.assertIn('built-in rules', res.data['message'])

    @patch.dict(os.environ, {'OPENAI_API_KEY': 'sk-test'})
    @patch('ai_assistant.services.AIService._get_openai_client')
    def test_status_reports_live_ai_when_key_is_set(self, mock_client):
        mock_client.return_value = object()
        res = self.client.get('/api/ai/status/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data['configured'])
        self.assertEqual(res.data['mode'], 'AI')
        self.assertEqual(res.data['provider'], 'OpenAI')


class AIServiceTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='ai_user', email='ai@test.com', password='Password123!', role='ADMIN')
        self.client.force_authenticate(user=self.user)

    def test_summary_generation_fallback(self):
        text = "This is a sprint goal to finish user authentication."
        summary = AIService.generate_summary(text)
        self.assertTrue(len(summary) > 0)
        self.assertIn("authentication", summary.lower())

    def test_task_breakdown_fallback(self):
        subtasks = AIService.breakdown_task("Implement Payment Gateway")
        self.assertTrue(isinstance(subtasks, list))
        self.assertGreaterEqual(len(subtasks), 2)
        self.assertIn("title", subtasks[0])

    def test_prioritize_ticket_fallback(self):
        result = AIService.prioritize_ticket(
            title="Database is down in production outage!",
            description="Users cannot login and receive 500 errors",
            customer_tier="ENTERPRISE"
        )
        self.assertEqual(result.get("priority"), "CRITICAL")

    def test_generate_retro_and_balance_workload_endpoints(self):
        from datetime import date, timedelta
        u2 = User.objects.create_user(username='dev2', email='dev2@test.com', password='Password123!')
        proj = Project.objects.create(name='AI Proj', key='AIP', created_by=self.user)
        proj.members.add(self.user, u2)
        sprint = Sprint.objects.create(
            project=proj,
            name='Sprint 1',
            start_date=date.today(),
            end_date=date.today() + timedelta(days=14),
        )
        for i in range(4):
            Task.objects.create(
                project=proj, sprint=sprint, title=f'Task {i}',
                status='DONE' if i == 0 else 'TODO', assigned_to=self.user
            )

        retro_res = self.client.post('/api/ai/generate-retro/', {'sprint_id': sprint.id}, format='json')
        self.assertEqual(retro_res.status_code, status.HTTP_200_OK)
        self.assertIn('what_went_well', retro_res.data)
        self.assertIn('action_items', retro_res.data)

        bal_res = self.client.post('/api/ai/balance-workload/', {'project_id': proj.id}, format='json')
        self.assertEqual(bal_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(bal_res.data['recommendations']), 1)
        self.assertEqual(bal_res.data['recommendations'][0]['to_user_id'], u2.id)


class AIProjectPlanTests(APITestCase):
    """A project description becomes a reviewable phased plan."""

    def setUp(self):
        from users.models import Enterprise
        from projects.models import Project

        self.company_a = Enterprise.objects.create(name='Plan Co A', domain='plan-a.test')
        self.company_b = Enterprise.objects.create(name='Plan Co B', domain='plan-b.test')
        self.user = User.objects.create_user(
            username='plan_user', email='plan@a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='plan_outsider', email='plan@b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='Shop App', key='SHOP', description='Build a mobile shop app with checkout and notifications.',
            created_by=self.user,
        )
        self.project.members.add(self.user)
        self.client.force_authenticate(user=self.user)

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_project_plan_requires_description(self):
        res = self.client.post('/api/ai/project-plan/', {'description': '  '}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_project_plan_fallback_builds_phases_tasks_and_milestones(self):
        res = self.client.post(
            '/api/ai/project-plan/',
            {
                'project_id': self.project.id,
                'description': 'Build a mobile shop app with checkout and notifications.',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertFalse(res.data['used_ai'])
        self.assertEqual(res.data['project_id'], self.project.id)
        self.assertIn('Shop App', res.data['summary'])
        self.assertGreaterEqual(len(res.data['phases']), 3)
        self.assertGreaterEqual(res.data['total_tasks'], 8)
        self.assertGreater(res.data['total_hours'], 0)
        titles = [
            task['title'].lower()
            for phase in res.data['phases']
            for task in phase['tasks']
        ]
        self.assertTrue(any('mobile' in title or 'checkout' in title for title in titles))
        self.assertTrue(res.data['milestones'])
        for phase in res.data['phases']:
            self.assertTrue(phase['name'])
            self.assertTrue(phase['tasks'])
            for task in phase['tasks']:
                self.assertIn(task['priority'], ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'))
                self.assertGreater(task['estimated_hours'], 0)

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_project_plan_uses_project_description_and_keeps_company_isolation(self):
        res = self.client.post(
            '/api/ai/project-plan/', {'project_id': self.project.id}, format='json'
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertIn('Shop App', res.data['summary'])

        self.client.force_authenticate(user=self.outsider)
        res = self.client.post(
            '/api/ai/project-plan/', {'project_id': self.project.id}, format='json'
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    @patch.dict(os.environ, {'OPENAI_API_KEY': 'sk-test'})
    @patch('ai_assistant.services.AIService._get_openai_client')
    def test_project_plan_normalizes_live_ai_plan(self, mock_client):
        import json as _json
        from unittest.mock import Mock

        fake = Mock()
        fake.chat.completions.create.return_value = Mock(
            choices=[Mock(message=Mock(content=_json.dumps({
                'summary': 'AI summary',
                'phases': [{
                    'name': 'Build',
                    'description': 'Do the work',
                    'tasks': [
                        {'title': 'Write API', 'description': 'Create endpoints',
                         'priority': 'urgent', 'estimated_hours': '6'},
                        {'title': '', 'description': 'skip me'},
                    ],
                }],
                'milestones': [{'title': 'API ready', 'description': 'Done'}],
            })))],
            usage=Mock(total_tokens=42),
        )
        mock_client.return_value = fake
        res = self.client.post(
            '/api/ai/project-plan/',
            {'description': 'Build an API for the portal.'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(res.data['used_ai'])
        self.assertEqual(res.data['summary'], 'AI summary')
        self.assertEqual(res.data['total_tasks'], 1)
        task = res.data['phases'][0]['tasks'][0]
        self.assertEqual(task['title'], 'Write API')
        self.assertEqual(task['priority'], 'MEDIUM')
        self.assertEqual(task['estimated_hours'], 6.0)
        self.assertEqual(res.data['milestones'][0]['title'], 'API ready')


class AIMeetingActionItemsTests(APITestCase):
    """Meeting notes become a reviewable list of action items."""

    def setUp(self):
        from users.models import Enterprise
        from projects.models import Project, ProjectMember
        from collaboration.models import MeetingNote

        self.company_a = Enterprise.objects.create(name='Meet AI Co A', domain='meet-ai-a.test')
        self.company_b = Enterprise.objects.create(name='Meet AI Co B', domain='meet-ai-b.test')
        self.user = User.objects.create_user(
            username='meet_ai_user', email='meetai@a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.member = User.objects.create_user(
            username='Faisal', email='faisal@a.test', password='Password123!',
            role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='meet_ai_outsider', email='meetai@b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(
            name='AI Meet Project', key='AIMEET', created_by=self.user,
        )
        self.project.members.add(self.user, self.member)
        ProjectMember.objects.create(
            project=self.project, user=self.member, role=ProjectMember.Role.MEMBER,
        )
        self.meeting = MeetingNote.objects.create(
            project=self.project,
            title='Release planning',
            notes=(
                'Agenda: Plan the release.\n'
                '- Faisal will fix the login bug by 2026-12-31\n'
                '- Send release notes to customers\n'
                '- Review API docs\n'
                'Agreed on the launch date.'
            ),
            action_items='',
            created_by=self.user,
        )
        self.meeting.attendees.add(self.user, self.member)
        self.client.force_authenticate(user=self.user)

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_extracts_action_items_from_meeting_notes(self):
        res = self.client.post(
            '/api/ai/meeting-action-items/',
            {'meeting_id': self.meeting.id},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertFalse(res.data['used_ai'])
        self.assertEqual(res.data['meeting_id'], self.meeting.id)
        items = res.data['items']
        self.assertGreaterEqual(len(items), 3)
        titles = [item['title'].lower() for item in items]
        self.assertTrue(any('login bug' in title for title in titles))
        self.assertTrue(any('release notes' in title for title in titles))
        self.assertFalse(any('launch date' in title for title in titles))
        login = next(item for item in items if 'login bug' in item['title'].lower())
        self.assertEqual(login['owner'], 'Faisal')
        self.assertEqual(login['due_date'], '2026-12-31')
        self.assertEqual(login['priority'], 'MEDIUM')

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_raw_notes_require_text_and_return_empty_list_when_none_match(self):
        missing = self.client.post('/api/ai/meeting-action-items/', {}, format='json')
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)

        res = self.client.post(
            '/api/ai/meeting-action-items/',
            {'title': 'Standup', 'text': 'We discussed the weather. No decisions made.'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data['items'], [])
        self.assertIsNone(res.data['meeting_id'])

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_other_company_cannot_extract_from_hidden_meeting(self):
        self.client.force_authenticate(user=self.outsider)
        res = self.client.post(
            '/api/ai/meeting-action-items/',
            {'meeting_id': self.meeting.id},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    @patch.dict(os.environ, {'OPENAI_API_KEY': 'sk-test'})
    @patch('ai_assistant.services.AIService._get_openai_client')
    def test_live_ai_action_items_are_normalized(self, mock_client):
        import json as _json
        from unittest.mock import Mock

        fake = Mock()
        fake.chat.completions.create.return_value = Mock(
            choices=[Mock(message=Mock(content=_json.dumps([
                {'title': 'Update billing page', 'description': 'Fix totals',
                 'owner': 'Faisal', 'priority': 'urgent', 'due_date': '2026-13-45'},
                {'title': '', 'description': 'skip me'},
            ])))],
            usage=Mock(total_tokens=21),
        )
        mock_client.return_value = fake
        res = self.client.post(
            '/api/ai/meeting-action-items/',
            {'meeting_id': self.meeting.id},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(res.data['used_ai'])
        self.assertEqual(len(res.data['items']), 1)
        item = res.data['items'][0]
        self.assertEqual(item['title'], 'Update billing page')
        self.assertEqual(item['priority'], 'MEDIUM')
        self.assertEqual(item['due_date'], '')
        self.assertEqual(item['owner'], 'Faisal')


class AIAutomationSuggestionTests(APITestCase):
    """Plain-English automation requests become rules the API can save."""

    def setUp(self):
        from users.models import Enterprise

        self.company_a = Enterprise.objects.create(name='Auto AI Co A', domain='auto-ai-a.test')
        self.user = User.objects.create_user(
            username='auto_ai_user', email='autoai@a.test', password='Password123!',
            role='MEMBER', enterprise=self.company_a,
        )
        self.client.force_authenticate(user=self.user)

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_fallback_suggestion_for_critical_bug_can_be_saved(self):
        res = self.client.post(
            '/api/ai/automation-suggestions/',
            {'prompt': 'When a critical bug is reported, notify the team lead.'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertFalse(res.data['used_ai'])
        self.assertEqual(len(res.data['suggestions']), 1)
        suggestion = res.data['suggestions'][0]
        self.assertEqual(suggestion['target_model'], 'ticket')
        self.assertEqual(suggestion['trigger_type'], 'CREATED')
        self.assertEqual(suggestion['trigger_conditions'], {'priority__in': ['CRITICAL', 'HIGH']})
        self.assertEqual(suggestion['actions'][0]['type'], 'send_notification')

        create = self.client.post('/api/automation/rules/', {
            'name': suggestion['name'],
            'description': suggestion['description'],
            'target_model': suggestion['target_model'],
            'trigger_type': suggestion['trigger_type'],
            'trigger_conditions': suggestion['trigger_conditions'],
            'actions': suggestion['actions'],
            'is_scheduled': suggestion['is_scheduled'],
            'schedule_cron': suggestion['schedule_cron'],
            'is_active': True,
        }, format='json')
        self.assertEqual(create.status_code, status.HTTP_201_CREATED, create.data)
        self.assertEqual(create.data['trigger_type'], 'CREATED')

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_fallback_splits_two_requested_actions_into_two_suggestions(self):
        res = self.client.post(
            '/api/ai/automation-suggestions/',
            {'prompt': 'When a bug is reported, notify the team and create a follow-up task.'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        suggestions = res.data['suggestions']
        self.assertEqual(len(suggestions), 2)
        action_types = [item['actions'][0]['type'] for item in suggestions]
        self.assertEqual(action_types, ['create_task', 'send_notification'])
        self.assertTrue(all(item['target_model'] == 'ticket' for item in suggestions))

    @patch.dict(os.environ, {'OPENAI_API_KEY': '', 'GEMINI_API_KEY': ''})
    def test_suggestion_requires_prompt_and_limits_length(self):
        missing = self.client.post('/api/ai/automation-suggestions/', {}, format='json')
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        long_prompt = self.client.post(
            '/api/ai/automation-suggestions/', {'prompt': 'x' * 1001}, format='json',
        )
        self.assertEqual(long_prompt.status_code, status.HTTP_400_BAD_REQUEST)

    @patch.dict(os.environ, {'OPENAI_API_KEY': 'sk-test'})
    @patch('ai_assistant.services.AIService._get_openai_client')
    def test_live_ai_suggestions_are_normalized_and_ids_are_stripped(self, mock_client):
        import json as _json
        from unittest.mock import Mock

        fake = Mock()
        fake.chat.completions.create.return_value = Mock(
            choices=[Mock(message=Mock(content=_json.dumps([
                {
                    'name': 'Notify on critical ticket',
                    'description': 'Tell the team when a critical ticket is created.',
                    'target_model': 'ticket',
                    'trigger_type': 'CREATED',
                    'trigger_conditions': {
                        'priority__in': 'critical,high',
                        'assigned_to_id__eq': 999,
                    },
                    'actions': [
                        {'type': 'send_notification', 'message': 'Critical ticket', 'user_ids': [999]},
                        {'type': 'delete_everything'},
                    ],
                },
                {
                    'name': 'Bad trigger',
                    'target_model': 'ticket',
                    'trigger_type': 'HACK',
                    'actions': [{'type': 'send_notification'}],
                },
                {
                    'name': 'Bad action',
                    'target_model': 'task',
                    'trigger_type': 'CREATED',
                    'actions': [{'type': 'trigger_webhook', 'webhook_id': 5}],
                },
            ])))],
            usage=Mock(total_tokens=33),
        )
        mock_client.return_value = fake
        res = self.client.post(
            '/api/ai/automation-suggestions/',
            {'prompt': 'notify on critical tickets'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertTrue(res.data['used_ai'])
        self.assertEqual(len(res.data['suggestions']), 1)
        suggestion = res.data['suggestions'][0]
        self.assertEqual(suggestion['trigger_conditions'], {'priority__in': ['CRITICAL', 'HIGH']})
        self.assertEqual(len(suggestion['actions']), 1)
        self.assertEqual(suggestion['actions'][0]['type'], 'send_notification')
        self.assertNotIn('user_ids', suggestion['actions'][0])


class AIObjectScopeTests(APITestCase):
    """AI prompt logs belong to a company; shared templates are admin-only."""

    def setUp(self):
        from users.models import Enterprise
        from .models import AIRequestLog, AIPromptTemplate

        self.AIRequestLog = AIRequestLog
        self.AIPromptTemplate = AIPromptTemplate
        self.company_a = Enterprise.objects.create(name='AI A', domain='ai-a.test')
        self.company_b = Enterprise.objects.create(name='AI B', domain='ai-b.test')
        self.admin_a = User.objects.create_user(
            username='ai_admin_a', email='ai_a@a.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.admin_b = User.objects.create_user(
            username='ai_admin_b', email='ai_b@b.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.member_a = User.objects.create_user(
            username='ai_member_a', email='ai_m@a.test', password='Password123!',
            role='MEMBER', enterprise=self.company_a,
        )
        self.log = AIRequestLog.objects.create(
            user=self.member_a, request_type='SUMMARIZE',
            input_text='Company A confidential prompt', output_text='summary',
        )
        self.template = AIPromptTemplate.objects.create(
            name='Shared Prompt', template_text='Summarize {{text}}',
            enterprise=self.company_a,
        )

    def test_admin_does_not_read_another_companys_prompts(self):
        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(self.client.get('/api/ai/logs/').data, [])
        self.assertEqual(
            self.client.get(f'/api/ai/logs/{self.log.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_admin_reads_their_own_companys_prompts(self):
        self.client.force_authenticate(user=self.admin_a)
        self.assertIn(self.log.id, [row['id'] for row in self.client.get('/api/ai/logs/').data])

    def test_member_cannot_change_shared_prompt_templates(self):
        self.client.force_authenticate(user=self.member_a)
        detail = f'/api/ai/templates/{self.template.id}/'
        self.assertEqual(
            self.client.patch(detail, {'template_text': 'hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN)
        self.template.refresh_from_db()
        self.assertEqual(self.template.template_text, 'Summarize {{text}}')

    def test_admin_can_change_templates(self):
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(
            self.client.patch(
                f'/api/ai/templates/{self.template.id}/',
                {'template_text': 'Summarize {{text}} briefly'}, format='json',
            ).status_code,
            status.HTTP_200_OK,
        )

    def test_another_companys_admin_cannot_change_or_see_the_template(self):
        self.client.force_authenticate(user=self.admin_b)
        detail = f'/api/ai/templates/{self.template.id}/'
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail, {'template_text': 'hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.template.refresh_from_db()
        self.assertEqual(self.template.template_text, 'Summarize {{text}}')

    def test_new_company_template_is_created_for_the_callers_company(self):
        self.client.force_authenticate(user=self.admin_a)
        res = self.client.post('/api/ai/templates/', {
            'name': 'Company A Prompt', 'template_text': 'Hello {{name}}',
            'enterprise': self.company_b.id,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            self.AIPromptTemplate.objects.get(id=res.data['id']).enterprise_id,
            self.company_a.id,
        )


class AIWorkspaceQATests(APITestCase):
    """Workspace answers use real rows and writes wait for confirmation."""

    def setUp(self):
        from datetime import timedelta
        from django.utils import timezone
        from users.models import Enterprise
        from projects.models import Project, ProjectMember, ProjectStatus, Task
        from tickets.models import Ticket
        from knowledge.models import Document, WikiPage

        self.company_a = Enterprise.objects.create(name='QA Co', domain='qa.test')
        self.company_b = Enterprise.objects.create(name='Other QA Co', domain='other-qa.test')
        self.owner = User.objects.create_user(
            username='qa_owner', email='owner@qa.test', password='Password123!',
            role='ADMIN', enterprise=self.company_a,
        )
        self.viewer = User.objects.create_user(
            username='qa_viewer', email='viewer@qa.test', password='Password123!',
            role='MEMBER', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='qa_outsider', email='outsider@other-qa.test', password='Password123!',
            role='ADMIN', enterprise=self.company_b,
        )
        self.project = Project.objects.create(name='Alpha Project', key='ALPHA', created_by=self.owner)
        self.project.members.add(self.owner, self.viewer)
        ProjectMember.objects.create(project=self.project, user=self.viewer, role='VIEWER')
        self.shipped = ProjectStatus.objects.create(
            project=self.project, name='Shipped', category='DONE', order=2,
        )
        self.overdue = Task.objects.create(
            project=self.project, title='Fix overdue billing', status='TODO',
            due_date=timezone.now() - timedelta(days=2),
        )
        self.done_task = Task.objects.create(
            project=self.project, title='Finished task', status='DONE',
            due_date=timezone.now() - timedelta(days=3),
        )
        self.ticket = Ticket.objects.create(
            title='Printer outage', description='The floor printer is down.',
            submitted_by=self.owner, priority='HIGH',
        )

        other_project = Project.objects.create(name='Secret Project B', key='SECB', created_by=self.outsider)
        Task.objects.create(
            project=other_project, title='Secret task B', status='TODO',
            due_date=timezone.now() - timedelta(days=4),
        )
        Ticket.objects.create(title='Secret ticket B', description='B only', submitted_by=self.outsider)
        Document.objects.create(
            title='Deployment guide', description='Steps for release', is_public=True,
            uploaded_by=self.owner,
        )
        Document.objects.create(
            title='Secret guide B', description='B only', is_public=True,
            uploaded_by=self.outsider,
        )
        WikiPage.objects.create(
            title='Onboarding handbook', slug='onboarding-a', content='Welcome steps',
            created_by=self.owner, is_public=True,
        )
        WikiPage.objects.create(
            title='Secret handbook B', slug='onboarding-b', content='B only',
            created_by=self.outsider, is_public=True,
        )
        self.client.force_authenticate(user=self.owner)

    def test_question_answers_from_real_visible_data_only(self):
        res = self.client.post('/api/ai/workspace/ask/', {'question': 'What tasks are overdue?'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertIn('Fix overdue billing', res.data['answer'])
        self.assertNotIn('Finished task', res.data['answer'])
        self.assertNotIn('Secret task B', res.data['answer'])
        source_titles = [s['title'] for s in res.data['sources']]
        self.assertIn('Fix overdue billing', source_titles)
        self.assertNotIn('Secret task B', source_titles)

        res = self.client.post('/api/ai/workspace/ask/', {'question': 'Show open tickets'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertIn('Printer outage', res.data['answer'])
        self.assertNotIn('Secret ticket B', res.data['answer'])
        self.assertNotIn('Secret ticket B', [s['title'] for s in res.data['sources']])

        res = self.client.post('/api/ai/workspace/ask/', {'question': 'Where is the deployment guide?'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        source_titles = [s['title'] for s in res.data['sources']]
        self.assertIn('Deployment guide', source_titles)
        self.assertNotIn('Secret guide B', source_titles)

        from .models import AIRequestLog
        self.assertTrue(AIRequestLog.objects.filter(user=self.owner, request_type='QA').exists())

        self.client.force_authenticate(user=self.outsider)
        res = self.client.post('/api/ai/workspace/ask/', {'question': 'deployment guide'}, format='json')
        titles = [s['title'] for s in res.data['sources']]
        self.assertNotIn('Deployment guide', titles)
        self.assertIn('Secret guide B', titles)

    def test_ask_can_propose_a_task_that_waits_for_confirmation(self):
        from projects.models import Task
        before = Task.objects.filter(project=self.project).count()
        res = self.client.post(
            '/api/ai/workspace/ask/',
            {'question': 'create task: Fix billing page in project Alpha'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(Task.objects.filter(project=self.project).count(), before)
        proposal = res.data['proposed_action']
        self.assertIsNotNone(proposal)
        self.assertEqual(proposal['action'], 'CREATE_TASK')
        self.assertEqual(proposal['status'], 'PENDING')

        confirmed = self.client.post(f"/api/ai/actions/{proposal['id']}/confirm/")
        self.assertEqual(confirmed.status_code, status.HTTP_200_OK, confirmed.data)
        self.assertEqual(confirmed.data['status'], 'EXECUTED')
        self.assertEqual(confirmed.data['result']['type'], 'task')
        task = Task.objects.get(title='Fix billing page')
        self.assertEqual(task.project, self.project)
        self.assertEqual(Task.objects.filter(project=self.project).count(), before + 1)

        again = self.client.post(f"/api/ai/actions/{proposal['id']}/confirm/")
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

    def test_propose_update_status_and_create_ticket_and_cancel(self):
        from projects.models import Task
        from tickets.models import Ticket
        from .models import AIProposedAction

        res = self.client.post('/api/ai/actions/propose/', {
            'action': 'UPDATE_TASK_STATUS',
            'payload': {'task_id': self.overdue.id, 'status': 'DONE'},
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        # Project has a custom DONE column, so DONE resolves to that column.
        self.assertEqual(res.data['payload']['status'], 'Shipped')
        confirmed = self.client.post(f"/api/ai/actions/{res.data['id']}/confirm/")
        self.assertEqual(confirmed.status_code, status.HTTP_200_OK, confirmed.data)
        self.overdue.refresh_from_db()
        self.assertEqual(self.overdue.status, 'Shipped')

        res = self.client.post('/api/ai/actions/propose/', {
            'action': 'CREATE_TICKET',
            'payload': {'title': 'New login issue', 'priority': 'HIGH'},
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        confirmed = self.client.post(f"/api/ai/actions/{res.data['id']}/confirm/")
        self.assertEqual(confirmed.status_code, status.HTTP_200_OK, confirmed.data)
        ticket = Ticket.objects.get(title='New login issue')
        self.assertEqual(ticket.submitted_by, self.owner)
        self.assertEqual(ticket.priority, 'HIGH')

        res = self.client.post('/api/ai/actions/propose/', {
            'action': 'CREATE_TASK',
            'payload': {'project_id': self.project.id, 'title': 'Cancelled task'},
        }, format='json')
        cancelled = self.client.post(f"/api/ai/actions/{res.data['id']}/cancel/")
        self.assertEqual(cancelled.status_code, status.HTTP_200_OK, cancelled.data)
        self.assertEqual(cancelled.data['status'], 'CANCELLED')
        self.assertFalse(Task.objects.filter(title='Cancelled task').exists())
        self.assertFalse(AIProposedAction.objects.filter(
            user=self.owner, status='EXECUTED', summary__contains='Cancelled task',
        ).exists())

    def test_viewer_cannot_propose_writes_and_other_user_cannot_confirm(self):
        from .models import AIProposedAction
        self.client.force_authenticate(user=self.viewer)
        res = self.client.post('/api/ai/actions/propose/', {
            'action': 'CREATE_TASK',
            'payload': {'project_id': self.project.id, 'title': 'Viewer task'},
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(AIProposedAction.objects.filter(user=self.viewer).exists())

        self.client.force_authenticate(user=self.owner)
        res = self.client.post('/api/ai/actions/propose/', {
            'action': 'CREATE_TASK',
            'payload': {'project_id': self.project.id, 'title': 'Owner task'},
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        proposal_id = res.data['id']

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get('/api/ai/actions/').data, [])
        blocked = self.client.post(f'/api/ai/actions/{proposal_id}/confirm/')
        self.assertEqual(blocked.status_code, status.HTTP_404_NOT_FOUND)

    def test_subtask_action_creates_children_only_after_confirmation(self):
        from projects.models import Task
        res = self.client.post('/api/ai/actions/propose/', {
            'action': 'CREATE_SUBTASKS',
            'payload': {
                'task_id': self.overdue.id,
                'subtasks': [
                    {'title': 'Check invoice data', 'priority': 'HIGH'},
                    {'title': 'Call the customer', 'priority': 'LOW'},
                ],
            },
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(Task.objects.filter(parent_task=self.overdue).count(), 0)
        confirmed = self.client.post(f"/api/ai/actions/{res.data['id']}/confirm/")
        self.assertEqual(confirmed.status_code, status.HTTP_200_OK, confirmed.data)
        children = list(Task.objects.filter(parent_task=self.overdue).values_list('title', flat=True))
        self.assertEqual(set(children), {'Check invoice data', 'Call the customer'})

