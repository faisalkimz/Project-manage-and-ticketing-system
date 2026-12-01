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
