"""Import projects and tasks from an Excel .xlsx workbook.

The reader uses only the Python standard library: an .xlsx file is a zip of
XML parts. Task rows pass through the same importer as CSV and Jira exports,
so status names, assignees, duplicate checks and row errors behave the same.
"""
import io
import re
import zipfile
from datetime import date, datetime, timedelta
from xml.etree import ElementTree as ET

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime

from projects.access import projects_for
from projects.csv_import import (
    CsvImportError, _header_map, import_tasks_from_rows,
)
from projects.models import Project, project_key_is_free
from users.permissions import require_project_creator

from .importer import ImportValidationError

MAX_XLSX_BYTES = 5 * 1024 * 1024
MAX_XLSX_UNZIPPED_BYTES = 30 * 1024 * 1024
MAX_ROWS = 2000
MAX_REPORTED_ERRORS = 50
MAX_REPORTED_DUPLICATES = 100

MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'
NS = {'m': MAIN_NS}

PROJECT_HEADER_ALIASES = {
    'name': ('name', 'project', 'project name', 'title'),
    'key': ('key', 'project key'),
    'description': ('description', 'details', 'notes'),
    'visibility': ('visibility', 'access'),
    'status': ('status', 'state'),
    'start_date': ('start date', 'start_date', 'start'),
    'end_date': ('end date', 'end_date', 'end', 'finish date'),
}

VISIBILITY_ALIASES = {
    'private': 'PRIVATE',
    'public': 'PUBLIC',
    'team only': 'TEAM_ONLY',
    'team': 'TEAM_ONLY',
}

PROJECT_STATUS_ALIASES = {
    'planning': 'PLANNING',
    'active': 'ACTIVE',
    'on hold': 'ON_HOLD',
    'hold': 'ON_HOLD',
    'completed': 'COMPLETED',
    'complete': 'COMPLETED',
    'cancelled': 'CANCELLED',
    'canceled': 'CANCELLED',
}

TASK_PROJECT_ALIASES = {
    'project': 'project',
    'project name': 'project',
    'project key': 'project',
}


def _norm(value):
    return ' '.join(
        str(value or '').strip().lower().replace('_', ' ').replace('-', ' ').split()
    )


def _name_key(name):
    return ' '.join(str(name or '').casefold().split())


def _is_date_format(num_fmt_id, code):
    if 14 <= num_fmt_id <= 22 or 45 <= num_fmt_id <= 47:
        return True
    if not code:
        return False
    cleaned = re.sub(r'"[^"]*"', '', code)
    cleaned = re.sub(r'\[[^\]]*\]', '', cleaned)
    return bool(re.search(r'[ymdhs]', cleaned, re.I))


def _read_xml(zf, path):
    try:
        raw = zf.read(path)
    except KeyError:
        raise ImportValidationError('The file is not a valid Excel .xlsx workbook.')
    try:
        return ET.fromstring(raw)
    except ET.ParseError:
        raise ImportValidationError('The file is not a valid Excel .xlsx workbook.')


def _shared_strings(zf):
    if 'xl/sharedStrings.xml' not in zf.namelist():
        return []
    root = _read_xml(zf, 'xl/sharedStrings.xml')
    strings = []
    for item in root.findall(f'{{{MAIN_NS}}}si'):
        strings.append(''.join(
            node.text or '' for node in item.iter(f'{{{MAIN_NS}}}t')
        ))
    return strings


def _date_styles(zf):
    if 'xl/styles.xml' not in zf.namelist():
        return set()
    root = _read_xml(zf, 'xl/styles.xml')
    custom = {}
    for fmt in root.findall(f'.//{{{MAIN_NS}}}numFmts/{{{MAIN_NS}}}numFmt'):
        try:
            fmt_id = int(fmt.attrib.get('numFmtId', '0'))
        except ValueError:
            continue
        custom[fmt_id] = fmt.attrib.get('formatCode', '')
    styles = set()
    cell_xfs = root.find(f'{{{MAIN_NS}}}cellXfs')
    if cell_xfs is None:
        return styles
    for index, xf in enumerate(cell_xfs.findall(f'{{{MAIN_NS}}}xf')):
        try:
            fmt_id = int(xf.attrib.get('numFmtId', '0'))
        except ValueError:
            continue
        if _is_date_format(fmt_id, custom.get(fmt_id, '')):
            styles.add(index)
    return styles


def _column_index(ref):
    letters = ''.join(ch for ch in ref if ch.isalpha()).upper()
    if not letters:
        return 0
    value = 0
    for ch in letters:
        value = value * 26 + (ord(ch) - 64)
    return value - 1


def _excel_date(raw, date1904):
    serial = float(raw)
    base = datetime(1904, 1, 1) if date1904 else datetime(1899, 12, 30)
    value = base + timedelta(days=serial)
    if abs(serial - int(serial)) < 1e-9:
        return value.date().isoformat()
    return value.replace(microsecond=0).isoformat()


def _cell_value(cell, shared, date_styles, date1904):
    cell_type = cell.attrib.get('t')
    style = cell.attrib.get('s')
    try:
        style_index = int(style) if style is not None else -1
    except ValueError:
        style_index = -1

    if cell_type == 'inlineStr':
        inline = cell.find(f'{{{MAIN_NS}}}is')
        if inline is None:
            return ''
        return ''.join(node.text or '' for node in inline.iter(f'{{{MAIN_NS}}}t'))

    node = cell.find(f'{{{MAIN_NS}}}v')
    raw = node.text if node is not None and node.text is not None else ''
    if cell_type == 's':
        try:
            return shared[int(raw)]
        except (ValueError, IndexError):
            return ''
    if cell_type == 'b':
        return 'TRUE' if raw == '1' else 'FALSE'
    if cell_type in ('str', 'e'):
        return raw
    if raw != '' and style_index in date_styles:
        try:
            return _excel_date(raw, date1904)
        except (ValueError, OverflowError):
            return raw
    return raw


def _read_sheet(zf, sheet_path, shared, date_styles, date1904, max_rows):
    root = _read_xml(zf, sheet_path)
    sheet_data = root.find(f'{{{MAIN_NS}}}sheetData')
    if sheet_data is None:
        return [], []

    raw_rows = []
    for row in sheet_data.findall(f'{{{MAIN_NS}}}row'):
        try:
            row_number = int(row.attrib.get('r', len(raw_rows) + 1))
        except ValueError:
            row_number = len(raw_rows) + 1
        cells = {}
        last_col = -1
        for cell in row.findall(f'{{{MAIN_NS}}}c'):
            ref = cell.attrib.get('r', '')
            col = _column_index(ref) if ref else last_col + 1
            cells[col] = _cell_value(cell, shared, date_styles, date1904)
            last_col = max(last_col, col)
        if last_col < 0:
            continue
        values = [str(cells.get(i, '') or '') for i in range(last_col + 1)]
        if all(not value.strip() for value in values):
            continue
        raw_rows.append((row_number, values))

    if not raw_rows:
        return [], []

    header_values = raw_rows[0][1]
    headers = []
    seen = {}
    for index, value in enumerate(header_values):
        header = str(value or '').strip() or f'Column {index + 1}'
        count = seen.get(header, 0) + 1
        seen[header] = count
        headers.append(header if count == 1 else f'{header} ({count})')

    rows = []
    for row_number, values in raw_rows[1:]:
        row = {}
        for index, header in enumerate(headers):
            row[header] = values[index] if index < len(values) else ''
        if all(not str(value or '').strip() for value in row.values()):
            continue
        rows.append((row_number, row))
    if len(rows) > max_rows:
        raise ImportValidationError(
            f'The sheet has more than {max_rows} rows. Split it.'
        )
    return headers, rows


def read_xlsx_workbook(upload, max_rows=MAX_ROWS):
    """Return a list of sheets as ``{name, headers, rows}`` dicts."""
    name = getattr(upload, 'name', '') or ''
    if not name.lower().endswith('.xlsx'):
        raise ImportValidationError('Upload an Excel .xlsx file.')
    raw = upload.read(MAX_XLSX_BYTES + 1)
    if not raw:
        raise ImportValidationError('The Excel file is empty.')
    if len(raw) > MAX_XLSX_BYTES:
        raise ImportValidationError('The Excel file is larger than 5 MB.')
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except (zipfile.BadZipFile, OSError):
        raise ImportValidationError('The file is not a valid Excel .xlsx workbook.')

    with zf:
        names = set(zf.namelist())
        if 'xl/workbook.xml' not in names:
            raise ImportValidationError('The file is not a valid Excel .xlsx workbook.')
        if sum(info.file_size for info in zf.infolist()) > MAX_XLSX_UNZIPPED_BYTES:
            raise ImportValidationError('The Excel file is too large when opened.')
        workbook = _read_xml(zf, 'xl/workbook.xml')
        rels_root = _read_xml(zf, 'xl/_rels/workbook.xml.rels')
        targets = {}
        for rel in rels_root.findall(f'{{{PKG_REL_NS}}}Relationship'):
            targets[rel.attrib.get('Id')] = rel.attrib.get('Target', '')
        pr = workbook.find(f'{{{MAIN_NS}}}workbookPr')
        date1904 = pr is not None and pr.attrib.get('date1904', '').lower() in ('1', 'true')
        shared = _shared_strings(zf)
        date_styles = _date_styles(zf)

        sheets = []
        for index, sheet in enumerate(workbook.findall(f'.//{{{MAIN_NS}}}sheet'), start=1):
            sheet_name = sheet.attrib.get('name') or f'Sheet{index}'
            rel_id = sheet.attrib.get(f'{{{REL_NS}}}id')
            target = targets.get(rel_id, '')
            if not target:
                continue
            path = target.lstrip('/')
            if not path.startswith('xl/'):
                path = 'xl/' + path
            headers, rows = _read_sheet(
                zf, path, shared, date_styles, date1904, max_rows,
            )
            if headers:
                sheets.append({'name': sheet_name, 'headers': headers, 'rows': rows})
        if not sheets:
            raise ImportValidationError('The workbook has no data.')
        return sheets


def _sheet_named(sheets, name):
    wanted = name.casefold()
    for sheet in sheets:
        if sheet['name'].casefold() == wanted:
            return sheet
    return None


def _project_column_map(headers):
    lookup = {}
    for canonical, aliases in PROJECT_HEADER_ALIASES.items():
        for alias in aliases:
            lookup[_norm(alias)] = canonical
    found = {}
    for header in headers or []:
        canonical = lookup.get(_norm(header))
        if canonical and canonical not in found:
            found[canonical] = header
    return found


def _value_of(row, columns, field):
    column = columns.get(field)
    if not column:
        return ''
    value = row.get(column)
    return '' if value is None else str(value).strip()


def _parse_date_value(value, label):
    text = str(value or '').strip()
    if not text:
        return None
    parsed = parse_date(text)
    if parsed is None:
        stamp = parse_datetime(text)
        if stamp is not None:
            parsed = stamp.date()
    if parsed is None:
        raise ImportValidationError(f'"{text}" is not a valid {label} (use YYYY-MM-DD)')
    return parsed


def _choice(value, aliases, label, allowed):
    key = _norm(value)
    if not key:
        return None
    if key in aliases:
        return aliases[key]
    if key.replace(' ', '_').upper() in allowed:
        return key.replace(' ', '_').upper()
    raise ImportValidationError(
        f'"{value}" is not a valid {label} ({", ".join(sorted(allowed))})'
    )


def import_excel_tasks(project, upload, actor):
    """Import task rows from the Tasks sheet (or first sheet) of an .xlsx file."""
    sheets = read_xlsx_workbook(upload)
    sheet = _sheet_named(sheets, 'Tasks') or sheets[0]
    try:
        summary = import_tasks_from_rows(
            project, sheet['headers'], sheet['rows'], actor, source='Excel sheet',
        )
    except CsvImportError as exc:
        raise ImportValidationError(str(exc))
    summary['provider'] = 'EXCEL'
    return summary


def _task_title(task_headers, row):
    title_column = None
    for header in task_headers:
        if _norm(header) in ('title', 'summary', 'name', 'task', 'card', 'issue'):
            title_column = header
            break
    if not title_column:
        return ''
    return str(row.get(title_column) or '').strip()[:255]


@transaction.atomic
def import_excel_projects(upload, actor):
    """Create projects and their tasks from a workbook with a Projects sheet."""
    require_project_creator(actor)
    sheets = read_xlsx_workbook(upload)
    projects_sheet = _sheet_named(sheets, 'Projects') or sheets[0]
    tasks_sheet = _sheet_named(sheets, 'Tasks')

    columns = _project_column_map(projects_sheet['headers'])
    if 'name' not in columns:
        raise ImportValidationError(
            'The Projects sheet needs a Name column.'
        )
    if tasks_sheet is not None:
        task_columns = _header_map(tasks_sheet['headers'])
        if 'title' not in task_columns:
            raise ImportValidationError(
                'The Tasks sheet needs a title column. '
                'Name it title, summary, name or task.'
            )

    existing_names = {
        _name_key(name) for name in projects_for(actor).values_list('name', flat=True)
    }
    duplicate_names = set()

    projects_imported = 0
    projects_duplicates = []
    projects_errors = []
    projects_skipped = 0
    created_projects = []
    project_by_name = {}
    project_by_key = {}

    for row_number, row in projects_sheet['rows']:
        name = _value_of(row, columns, 'name')
        try:
            if not name:
                raise ImportValidationError('name is empty')
            if len(name) > 255:
                raise ImportValidationError('name is longer than 255 characters')
            key_name = _name_key(name)
            if key_name in existing_names:
                projects_duplicates.append({'row': row_number, 'name': name})
                duplicate_names.add(key_name)
                projects_skipped += 1
                continue

            key_value = _value_of(row, columns, 'key').upper()
            if key_value:
                if len(key_value) > 10 or not key_value.isalnum():
                    raise ImportValidationError(
                        'key must be 1 to 10 letters or numbers'
                    )
                if not project_key_is_free(key_value):
                    raise ImportValidationError('that project key is not available')

            visibility = _choice(
                _value_of(row, columns, 'visibility'),
                VISIBILITY_ALIASES,
                'visibility',
                {choice.value for choice in Project.Visibility},
            ) or Project.Visibility.TEAM_ONLY
            status = _choice(
                _value_of(row, columns, 'status'),
                PROJECT_STATUS_ALIASES,
                'status',
                {choice.value for choice in Project.Status},
            ) or Project.Status.PLANNING
            start_date = _parse_date_value(
                _value_of(row, columns, 'start_date'), 'start date'
            )
            end_date = _parse_date_value(
                _value_of(row, columns, 'end_date'), 'end date'
            )
            if start_date and end_date and end_date < start_date:
                raise ImportValidationError('end date is before the start date')

            project = Project.objects.create(
                name=name,
                key=key_value or None,
                description=_value_of(row, columns, 'description'),
                visibility=visibility,
                status=status,
                start_date=start_date or timezone.now().date(),
                end_date=end_date,
                created_by=actor,
            )
            project.members.add(actor)
        except ImportValidationError as exc:
            projects_skipped += 1
            projects_errors.append(f'row {row_number}: {exc}')
            continue

        created_projects.append(project)
        project_by_name[_name_key(project.name)] = project
        if project.key:
            project_by_key[project.key.upper()] = project
        existing_names.add(_name_key(project.name))
        projects_imported += 1

    tasks_imported = 0
    tasks_duplicates = []
    task_errors = []
    tasks_skipped = 0
    if tasks_sheet is not None and tasks_sheet['rows']:
        task_headers = tasks_sheet['headers']
        project_columns = {}
        for header in task_headers:
            canonical = TASK_PROJECT_ALIASES.get(_norm(header))
            if canonical and canonical not in project_columns:
                project_columns[canonical] = header

        grouped = {}
        for row_number, row in tasks_sheet['rows']:
            title = _task_title(task_headers, row)
            ref = _value_of(row, project_columns, 'project')
            project = None
            if ref:
                project = (
                    project_by_name.get(_name_key(ref))
                    or project_by_key.get(ref.strip().upper())
                )
                if project is None:
                    tasks_skipped += 1
                    if _name_key(ref) in duplicate_names:
                        tasks_duplicates.append({
                            'row': row_number, 'title': title,
                            'reason': 'project already exists',
                        })
                    else:
                        task_errors.append(
                            f'row {row_number}: project "{ref}" was not found in the Projects sheet'
                        )
                    continue
            elif len(created_projects) == 1:
                project = created_projects[0]
            else:
                tasks_skipped += 1
                task_errors.append(f'row {row_number}: project is empty')
                continue
            grouped.setdefault(project.id, (project, []))[1].append((row_number, row))

        for project, rows in grouped.values():
            try:
                summary = import_tasks_from_rows(
                    project, task_headers, rows, actor, source='Excel sheet',
                )
            except CsvImportError as exc:
                raise ImportValidationError(str(exc))
            tasks_imported += summary['imported']
            tasks_duplicates.extend(summary['duplicates'])
            task_errors.extend(summary['errors'])
            tasks_skipped += summary['skipped']

    all_duplicates = projects_duplicates + tasks_duplicates
    all_errors = projects_errors + task_errors
    return {
        'provider': 'EXCEL_PROJECTS',
        'imported': projects_imported + tasks_imported,
        'project_ids': [project.id for project in created_projects],
        'project_names': [project.name for project in created_projects][:10],
        'projects_imported': projects_imported,
        'projects_duplicate_count': len(projects_duplicates),
        'projects_duplicates': projects_duplicates[:MAX_REPORTED_DUPLICATES],
        'projects_skipped': projects_skipped,
        'projects_error_count': len(projects_errors),
        'projects_errors': projects_errors[:MAX_REPORTED_ERRORS],
        'tasks_imported': tasks_imported,
        'tasks_duplicate_count': len(tasks_duplicates),
        'tasks_duplicates': tasks_duplicates[:MAX_REPORTED_DUPLICATES],
        'tasks_skipped': tasks_skipped,
        'tasks_error_count': len(task_errors),
        'tasks_errors': task_errors[:MAX_REPORTED_ERRORS],
        'duplicate_count': len(all_duplicates),
        'duplicates': all_duplicates[:MAX_REPORTED_DUPLICATES],
        'skipped': projects_skipped + tasks_skipped,
        'error_count': len(all_errors),
        'errors': all_errors[:MAX_REPORTED_ERRORS],
    }
