from rest_framework import status
from rest_framework.test import APITestCase

from users.models import Enterprise, User

from .models import DocumentTemplate


class DocumentTemplateTests(APITestCase):
    """Document templates are reusable inside the creator's company only."""

    def setUp(self):
        self.company_a = Enterprise.objects.create(
            name='Template A', domain='template-a.test',
        )
        self.company_b = Enterprise.objects.create(
            name='Template B', domain='template-b.test',
        )
        self.member = User.objects.create_user(
            username='template_member', email='member@template-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.teammate = User.objects.create_user(
            username='template_teammate', email='teammate@template-a.test',
            password='Password123!', role='MEMBER', enterprise=self.company_a,
        )
        self.admin = User.objects.create_user(
            username='template_admin', email='admin@template-a.test',
            password='Password123!', role='ADMIN', enterprise=self.company_a,
        )
        self.outsider = User.objects.create_user(
            username='template_outsider', email='out@template-b.test',
            password='Password123!', role='MEMBER', enterprise=self.company_b,
        )
        self.outsider_admin = User.objects.create_user(
            username='template_outsider_admin', email='admin@template-b.test',
            password='Password123!', role='ADMIN', enterprise=self.company_b,
        )

    def test_member_can_create_list_update_and_delete_template(self):
        self.client.force_authenticate(user=self.member)
        created = self.client.post('/api/knowledge/document-templates/', {
            'name': 'Project Charter',
            'description': 'Standard kickoff document.',
            'category': 'PROJECT_DOC',
            'content': '# Charter\n\n| Field | Value |\n| --- | --- |\n| Owner | |',
        }, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(created.data['created_by_details']['username'], 'template_member')
        template_id = created.data['id']

        listed = self.client.get('/api/knowledge/document-templates/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        rows = listed.data['results'] if isinstance(listed.data, dict) else listed.data
        self.assertEqual([row['id'] for row in rows], [template_id])

        updated = self.client.patch(
            f'/api/knowledge/document-templates/{template_id}/',
            {'description': 'Updated kickoff template.'},
            format='json',
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK, updated.data)
        self.assertEqual(updated.data['description'], 'Updated kickoff template.')

        deleted = self.client.delete(
            f'/api/knowledge/document-templates/{template_id}/'
        )
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(DocumentTemplate.objects.filter(pk=template_id).exists())

    def test_template_name_must_not_be_blank(self):
        self.client.force_authenticate(user=self.member)
        res = self.client.post('/api/knowledge/document-templates/', {
            'name': '   ', 'content': 'Body',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_templates_are_hidden_from_other_companies(self):
        template = DocumentTemplate.objects.create(
            name='Company A Template', content='Private to A',
            created_by=self.member,
        )
        self.client.force_authenticate(user=self.teammate)
        listed = self.client.get('/api/knowledge/document-templates/')
        rows = listed.data['results'] if isinstance(listed.data, dict) else listed.data
        self.assertEqual([row['id'] for row in rows], [template.id])

        self.client.force_authenticate(user=self.outsider)
        listed = self.client.get('/api/knowledge/document-templates/')
        rows = listed.data['results'] if isinstance(listed.data, dict) else listed.data
        self.assertEqual(rows, [])
        detail = f'/api/knowledge/document-templates/{template.id}/'
        self.assertEqual(self.client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail, {'name': 'Hijacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(detail).status_code, status.HTTP_404_NOT_FOUND,
        )

    def test_only_creator_or_same_company_admin_can_edit_or_delete(self):
        template = DocumentTemplate.objects.create(
            name='Company A Template', content='Private to A',
            created_by=self.member,
        )
        detail = f'/api/knowledge/document-templates/{template.id}/'

        self.client.force_authenticate(user=self.teammate)
        self.assertEqual(
            self.client.patch(detail, {'name': 'Teammate Edit'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.outsider_admin)
        self.assertEqual(
            self.client.patch(detail, {'name': 'Foreign Admin Edit'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        self.client.force_authenticate(user=self.admin)
        updated = self.client.patch(detail, {'name': 'Admin Edit'}, format='json')
        self.assertEqual(updated.status_code, status.HTTP_200_OK, updated.data)
        self.assertEqual(updated.data['name'], 'Admin Edit')
        self.assertEqual(
            self.client.delete(detail).status_code, status.HTTP_204_NO_CONTENT,
        )
