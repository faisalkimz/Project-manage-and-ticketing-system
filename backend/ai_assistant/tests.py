from rest_framework.test import APITestCase
from rest_framework import status
from users.models import User
from projects.models import Project, Task, Sprint
from .services import AIService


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
