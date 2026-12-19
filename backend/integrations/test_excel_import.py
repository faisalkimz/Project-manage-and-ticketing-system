"""Excel import for projects and tasks, with duplicate and isolation checks."""
import io
import zipfile
from datetime import date, datetime
from xml.sax.saxutils import escape

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from projects.models import Project, ProjectMember, Task
from users.models import Enterprise, User

from .models import ImportJob

MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'


def _col_letter(index):
    letters = ''
    index += 1
    while index:
        index, rem = divmod(index - 1, 26)
        letters = chr(65 + rem) + letters
    return letters


def build_xlsx(sheets):
    """Make a small valid .xlsx file with shared strings and date styles."""
    shared = []
    shared_index = {}

    def shared_id(text):
        if text not in shared_index:
            shared_index[text] = len(shared)
            shared.append(text)
        return shared_index[text]

    sheet_xml = []
    for _, rows in sheets:
        row_xml = []
        for r_index, row in enumerate(rows, start=1):
            cells = []
            for c_index, value in enumerate(row):
                if value is None or value == '':
                    continue
                ref = f'{_col_letter(c_index)}{r_index}'
                if isinstance(value, bool):
                    cells.append(f'<c r="{ref}" t="b"><v>{1 if value else 0}</v></c>')
                elif isinstance(value, (int, float)):
                    cells.append(f'<c r="{ref}"><v>{value}</v></c>')
                elif isinstance(value, (date, datetime)):
                    stamp = value if isinstance(value, datetime) else datetime.combine(value, datetime.min.time())
                    serial = (stamp - datetime(1899, 12, 30)).total_seconds() / 86400
                    cells.append(f'<c r="{ref}" s="1"><v>{serial}</v></c>')
                else:
                    cells.append(f'<c r="{ref}" t="s"><v>{shared_id(str(value))}</v></c>')
            row_xml.append(f'<row r="{r_index}">{"".join(cells)}</row>')
        sheet_xml.append(
            f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<worksheet xmlns="{MAIN_NS}"><sheetData>{"".join(row_xml)}</sheetData></worksheet>'
        )

    workbook_sheets = ''.join(
        f'<sheet name="{escape(name)}" sheetId="{i}" r:id="rId{i}"/>'
        for i, (name, _) in enumerate(sheets, start=1)
    )
    relationships = ''.join(
        f'<Relationship Id="rId{i}" '
        f'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
        f'Target="worksheets/sheet{i}.xml"/>'
        for i in range(1, len(sheets) + 1)
    )
    workbook = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<workbook xmlns="{MAIN_NS}" xmlns:r="{REL_NS}">'
        f'<sheets>{workbook_sheets}</sheets></workbook>'
    )
    rels = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<Relationships xmlns="{PKG_REL_NS}">{relationships}</Relationships>'
    )
    shared_xml = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<sst xmlns="{MAIN_NS}" count="{len(shared)}" uniqueCount="{len(shared)}">'
        + ''.join(f'<si><t xml:space="preserve">{escape(text)}</t></si>' for text in shared)
        + '</sst>'
    )
    styles = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<styleSheet xmlns="{MAIN_NS}">'
        '<cellXfs count="2">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>'
        '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>'
        '</cellXfs></styleSheet>'
    )

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('xl/workbook.xml', workbook)
        zf.writestr('xl/_rels/workbook.xml.rels', rels)
        zf.writestr('xl/sharedStrings.xml', shared_xml)
        zf.writestr('xl/styles.xml', styles)
        for i, xml in enumerate(sheet_xml, start=1):
            zf.writestr(f'xl/worksheets/sheet{i}.xml', xml)
    return buffer.getvalue()


class ExcelImportBaseTests(APITestCase):
    def setUp(self):
        self.enterprise = Enterprise.objects.create(name='Excel Co', domain='excel.test')
        self.other = Enterprise.objects.create(name='Other Excel Co', domain='other-excel.test')
        self.owner = User.objects.create_user(
            username='excel_owner', email='owner@excel.test',
            password='Password123!', role='ADMIN', enterprise=self.enterprise,
        )
        self.dev = User.objects.create_user(
            username='excel_dev', email='dev@excel.test',
            password='Password123!', role='MEMBER', enterprise=self.enterprise,
        )
        self.viewer = User.objects.create_user(
            username='excel_viewer', email='viewer@excel.test',
            password='Password123!', role='MEMBER', enterprise=self.enterprise,
        )
        self.guest = User.objects.create_user(
            username='excel_guest', email='guest@excel.test',
            password='Password123!', role='GUEST', enterprise=self.enterprise,
        )
        self.outsider = User.objects.create_user(
            username='excel_outsider', email='outsider@other-excel.test',
            password='Password123!', role='ADMIN', enterprise=self.other,
        )
        self.project = Project.objects.create(
            name='Excel Target', key='XLTS', created_by=self.owner,
            visibility='PRIVATE',
        )
        self.project.members.add(self.owner, self.dev, self.viewer, self.guest)
        ProjectMember.objects.create(project=self.project, user=self.viewer, role='VIEWER')
        self.other_project = Project.objects.create(
            name='Other Board', key='OTHR', created_by=self.outsider,
            visibility='PRIVATE',
        )
        self.other_project.members.add(self.outsider)
        self.client.force_authenticate(user=self.owner)

    def upload(self, provider, content, name='import.xlsx', project=None):
        data = {'provider': provider, 'file': SimpleUploadedFile(name, content)}
        if provider != 'EXCEL_PROJECTS':
            data['project'] = (project or self.project).id
        return self.client.post('/api/integrations/imports/', data, format='multipart')


class ExcelTaskImportTests(ExcelImportBaseTests):
    def task_workbook(self):
        return build_xlsx([('Tasks', [
            ['Title', 'Description', 'Status', 'Priority', 'Issue Type', 'Due Date', 'Assignee', 'Story Points'],
            ['Excel task', 'From workbook', 'In Progress', 'High', 'Bug', date(2027, 1, 20), 'dev@excel.test', 3],
            ['excel task', 'From workbook', 'In Progress', 'High', 'Bug', date(2027, 1, 20), '', 3],
            ['Bad status task', '', 'Nope', 'Low', 'Task', '', '', 1],
            ['Next task', '', 'Done', 'Low', 'Task', '', '', 0],
        ])])

    def test_import_tasks_from_excel_and_skip_duplicates(self):
        res = self.upload('EXCEL', self.task_workbook())
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        summary = res.data['summary']
        self.assertEqual(summary['provider'], 'EXCEL')
        self.assertEqual(summary['imported'], 2)
        self.assertEqual(summary['duplicate_count'], 1)
        self.assertEqual(summary['duplicates'][0]['row'], 3)
        self.assertEqual(summary['error_count'], 1)
        self.assertIn('row 4', summary['errors'][0])

        task = Task.objects.get(project=self.project, title='Excel task')
        self.assertEqual(task.description, 'From workbook')
        self.assertEqual(task.status, 'IN_PROGRESS')
        self.assertEqual(task.priority, 'HIGH')
        self.assertEqual(task.issue_type, 'BUG')
        self.assertEqual(task.story_points, 3)
        self.assertEqual(task.assigned_to, self.dev)
        self.assertEqual(task.due_date.date(), date(2027, 1, 20))
        self.assertTrue(Task.objects.filter(project=self.project, title='Next task').exists())

        job = ImportJob.objects.get(provider='EXCEL')
        self.assertEqual(job.project, self.project)
        self.assertEqual(res.data['project_name'], self.project.name)

        again = self.upload('EXCEL', self.task_workbook())
        self.assertEqual(again.status_code, status.HTTP_201_CREATED, again.data)
        second = again.data['summary']
        self.assertEqual(second['imported'], 0)
        self.assertEqual(second['duplicate_count'], 3)
        self.assertEqual(second['error_count'], 1)
        self.assertEqual(Task.objects.filter(project=self.project).count(), 2)

    def test_bad_excel_files_are_refused(self):
        wrong_type = self.upload('EXCEL', self.task_workbook(), name='tasks.xls')
        self.assertEqual(wrong_type.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('.xlsx', wrong_type.data['error'])

        corrupt = self.upload('EXCEL', b'not a zip file', name='tasks.xlsx')
        self.assertEqual(corrupt.status_code, status.HTTP_400_BAD_REQUEST)

        no_title = self.upload('EXCEL', build_xlsx([('Tasks', [
            ['Foo', 'Bar'], ['one', 'two'],
        ])]))
        self.assertEqual(no_title.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('title', no_title.data['error'].lower())

        no_data = self.upload('EXCEL', build_xlsx([('Tasks', [[''], ['']])]))
        self.assertEqual(no_data.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Task.objects.filter(project=self.project).exists())

    def test_viewer_guest_and_outsider_cannot_import_excel_tasks(self):
        content = self.task_workbook()
        self.client.force_authenticate(user=self.viewer)
        self.assertEqual(
            self.upload('EXCEL', content).status_code, status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.guest)
        self.assertEqual(
            self.upload('EXCEL', content).status_code, status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.upload('EXCEL', content, project=self.project).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertFalse(Task.objects.filter(title='Excel task').exists())


class ExcelProjectImportTests(ExcelImportBaseTests):
    def setUp(self):
        super().setUp()
        self.other_project.name = 'Shared Launch'
        self.other_project.key = 'BKEY'
        self.other_project.save()
        self.other_task = Task.objects.create(
            project=self.other_project, title='Secret B task',
        )

    def project_workbook(self):
        return build_xlsx([
            ('Projects', [
                ['Name', 'Key', 'Description', 'Visibility', 'Status', 'Start Date', 'End Date'],
                ['Launch Plan', 'LNCH', 'First plan', 'PRIVATE', 'Active', date(2027, 1, 5), date(2027, 2, 1)],
                ['Shared Launch', '', 'New for Excel Co', 'TEAM_ONLY', 'Planning', '', ''],
                ['Launch Plan', '', 'Duplicate project row', '', '', '', ''],
                ['Key Clash', 'BKEY', 'Key belongs to another company', '', '', '', ''],
            ]),
            ('Tasks', [
                ['Project', 'Title', 'Description', 'Priority', 'Due Date', 'Assignee'],
                ['Launch Plan', 'Design page', 'Draw it', 'High', date(2027, 1, 15), 'dev@excel.test'],
                ['LNCH', 'Build page', 'Code it', 'Low', '', ''],
                ['Shared Launch', 'Check A task', '', 'Medium', '', ''],
                ['Launch Plan', 'Design page', 'Draw it', 'High', date(2027, 1, 15), ''],
                ['Shared Launch', 'Assign B user', '', '', '', 'outsider@other-excel.test'],
                ['Missing Project', 'Orphan task', '', '', '', ''],
            ]),
        ])

    def test_import_projects_and_tasks_from_excel(self):
        res = self.upload('EXCEL_PROJECTS', self.project_workbook())
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        summary = res.data['summary']
        self.assertEqual(summary['provider'], 'EXCEL_PROJECTS')
        self.assertEqual(summary['projects_imported'], 2)
        self.assertEqual(summary['tasks_imported'], 3)
        self.assertEqual(summary['projects_duplicate_count'], 1)
        self.assertEqual(summary['tasks_duplicate_count'], 1)
        self.assertEqual(summary['projects_error_count'], 1)
        self.assertEqual(summary['tasks_error_count'], 2)
        self.assertEqual(summary['duplicate_count'], 2)
        self.assertEqual(summary['error_count'], 3)
        self.assertEqual(res.data['project'], None)
        self.assertEqual(res.data['project_name'], 'Launch Plan, Shared Launch')

        launch = Project.objects.get(name='Launch Plan', created_by=self.owner)
        self.assertEqual(launch.key, 'LNCH')
        self.assertEqual(launch.description, 'First plan')
        self.assertEqual(launch.visibility, 'PRIVATE')
        self.assertEqual(launch.status, 'ACTIVE')
        self.assertEqual(launch.start_date, date(2027, 1, 5))
        self.assertEqual(launch.end_date, date(2027, 2, 1))
        self.assertTrue(launch.members.filter(pk=self.owner.pk).exists())

        # Company B has a project with the same name. Company A gets its own.
        shared = Project.objects.get(name='Shared Launch', created_by=self.owner)
        self.assertNotEqual(shared.pk, self.other_project.pk)
        self.assertEqual(shared.created_by, self.owner)
        self.assertEqual(self.other_project.created_by, self.outsider)
        self.assertEqual(
            list(Task.objects.filter(project=self.other_project).values_list('title', flat=True)),
            ['Secret B task'],
        )
        self.assertFalse(Project.all_objects.filter(name='Key Clash').exists())

        design = Task.objects.get(project=launch, title='Design page')
        self.assertEqual(design.priority, 'HIGH')
        self.assertEqual(design.assigned_to, self.dev)
        self.assertEqual(design.due_date.date(), date(2027, 1, 15))
        self.assertTrue(Task.objects.filter(project=launch, title='Build page').exists())
        self.assertTrue(Task.objects.filter(project=shared, title='Check A task').exists())
        self.assertFalse(
            Task.objects.filter(project__created_by=self.owner, title='Assign B user').exists()
        )
        # No task in company A was assigned to a company B user.
        self.assertFalse(
            Task.objects.filter(project__created_by=self.owner, assigned_to=self.outsider).exists()
        )

        job = ImportJob.objects.get(provider='EXCEL_PROJECTS')
        self.assertIsNone(job.project)
        self.assertEqual(job.created_by, self.owner)

        project_count = Project.objects.count()
        task_count = Task.objects.count()
        again = self.upload('EXCEL_PROJECTS', self.project_workbook())
        self.assertEqual(again.status_code, status.HTTP_201_CREATED, again.data)
        second = again.data['summary']
        self.assertEqual(second['projects_imported'], 0)
        self.assertEqual(second['tasks_imported'], 0)
        self.assertEqual(second['projects_duplicate_count'], 3)
        self.assertEqual(second['tasks_duplicate_count'], 4)
        self.assertEqual(Project.objects.count(), project_count)
        self.assertEqual(Task.objects.count(), task_count)
        self.assertEqual(Project.objects.filter(name='Launch Plan').count(), 1)

    def test_invalid_tasks_sheet_rolls_back_new_projects(self):
        content = build_xlsx([
            ('Projects', [['Name'], ['Rollback Project']]),
            ('Tasks', [['Project', 'Foo'], ['Rollback Project', 'x']]),
        ])
        res = self.upload('EXCEL_PROJECTS', content)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('title', res.data['error'].lower())
        self.assertFalse(Project.all_objects.filter(name='Rollback Project').exists())
        self.assertFalse(Project.all_objects.filter(name='Rollback Project', deleted_at__isnull=False).exists())

    def test_missing_name_column_and_guest_are_refused(self):
        no_name = self.upload('EXCEL_PROJECTS', build_xlsx([
            ('Projects', [['Title Missing'], ['Only description']]),
        ]))
        self.assertEqual(no_name.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Name', no_name.data['error'])

        self.client.force_authenticate(user=self.guest)
        guest = self.upload('EXCEL_PROJECTS', self.project_workbook())
        self.assertEqual(guest.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Project.all_objects.filter(name='Launch Plan').exists())

    def test_import_jobs_are_company_isolated(self):
        owner_res = self.upload('EXCEL_PROJECTS', self.project_workbook())
        self.assertEqual(owner_res.status_code, status.HTTP_201_CREATED, owner_res.data)
        owner_job_id = owner_res.data['id']

        self.client.force_authenticate(user=self.outsider)
        outsider_jobs = self.client.get('/api/integrations/imports/')
        self.assertEqual(outsider_jobs.status_code, status.HTTP_200_OK)
        self.assertEqual(outsider_jobs.data, [])

        outsider_res = self.upload('EXCEL_PROJECTS', build_xlsx([
            ('Projects', [['Name', 'Description'], ['B Only Project', 'From B']]),
        ]))
        self.assertEqual(outsider_res.status_code, status.HTTP_201_CREATED, outsider_res.data)
        outsider_job_id = outsider_res.data['id']
        outsider_ids = {row['id'] for row in self.client.get('/api/integrations/imports/').data}
        self.assertEqual(outsider_ids, {outsider_job_id})

        self.client.force_authenticate(user=self.owner)
        owner_ids = {row['id'] for row in self.client.get('/api/integrations/imports/').data}
        self.assertIn(owner_job_id, owner_ids)
        self.assertNotIn(outsider_job_id, owner_ids)
        self.assertFalse(Project.objects.filter(name='B Only Project', created_by=self.owner).exists())
