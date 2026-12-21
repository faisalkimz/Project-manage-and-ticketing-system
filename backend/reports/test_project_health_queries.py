"""project_health uses a fixed number of queries, whatever the project count."""
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, Task
from users.models import Enterprise, User


class ProjectHealthQueryTests(APITestCase):
    def setUp(self):
        self.company = Enterprise.objects.create(name='Health Co', domain='health.test')
        self.user = User.objects.create_user(
            username='health_admin', email='admin@health.test',
            password='Password123!', role='ADMIN', enterprise=self.company,
        )
        past = timezone.now() - timedelta(days=2)
        self.projects = []
        for number in range(5):
            project = Project.objects.create(
                name=f'Health Project {number}', key=f'HLT{number}',
                created_by=self.user,
            )
            project.members.add(self.user)
            # Add a second member to check member counts.
            other = User.objects.create_user(
                username=f'health_member_{number}',
                email=f'member{number}@health.test',
                password='Password123!', role='MEMBER', enterprise=self.company,
            )
            project.members.add(other)
            Task.objects.create(project=project, title='Done task', status='DONE')
            Task.objects.create(project=project, title='Open task', status='TODO')
            Task.objects.create(
                project=project, title='Overdue task', status='TODO', due_date=past,
            )
            self.projects.append(project)
        self.client.force_authenticate(user=self.user)

    def test_project_health_query_count_is_fixed(self):
        # 1 projects + 3 grouped task aggregates + 1 member aggregate.
        with self.assertNumQueries(5):
            res = self.client.get('/api/reports/analytics/project_health/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 5)
        first = res.data[0]
        self.assertEqual(first['total_tasks'], 3)
        self.assertEqual(first['completed_tasks'], 1)
        self.assertEqual(first['overdue_tasks'], 1)
        self.assertEqual(first['progress'], 33)
        self.assertEqual(first['members'], 2)
        self.assertEqual(first['health'], 'ON_TRACK')
