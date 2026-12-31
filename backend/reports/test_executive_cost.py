"""The executive dashboard total actual cost includes billable time cost."""
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project
from timetracking.models import TimeEntry
from users.models import Enterprise, User


class ExecutiveCostTests(APITestCase):
    def test_total_actual_cost_adds_billable_time(self):
        company = Enterprise.objects.create(name='CostOrg', domain='cost.test')
        user = User.objects.create_user(
            username='cost_admin', email='admin@cost.test',
            password='Password123!', role='ADMIN', enterprise=company,
        )
        project = Project.objects.create(
            name='Cost project', created_by=user, actual_cost='50.00',
            hourly_rate='100.00', status='ACTIVE',
        )
        project.members.add(user)
        start = timezone.now() - timedelta(hours=2)
        TimeEntry.objects.create(
            user=user, project=project, start_time=start,
            end_time=start + timedelta(hours=1), duration_minutes=60,
            is_billable=True, approval_status='APPROVED',
        )
        self.client.force_authenticate(user=user)
        res = self.client.get('/api/reports/analytics/executive_dashboard/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        # 50.00 entered cost plus 1 hour at 100.00.
        self.assertEqual(res.data['summary']['total_actual_cost'], 150.0)
