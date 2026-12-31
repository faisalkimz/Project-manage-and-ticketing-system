"""Import one workspace export JSON back into the caller's company.

The import makes new records and never changes or deletes existing ones.
Every record goes into the caller's company. User links only resolve to people
in the caller's company. Files, comments and time records are not in the
export or need records that cannot be rebuilt, so they are reported as
skipped.
"""
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.utils.text import slugify

from knowledge.models import Folder, WikiPage
from projects.models import (
    ApprovalRequest, Deliverable, Milestone, Project, ProjectGoal,
    ProjectMember, ProjectPhase, ProjectRisk, ProjectStatus, Release, Sprint,
    Tag, Task, TaskChecklistItem,
)
from tickets.models import Ticket
from users.models import User

FORMAT = 'kimz-pms-workspace-export'
VERSION = 1
MAX_ROWS = 50000

IMPORTED = (
    'projects', 'project_members', 'project_statuses', 'tasks',
    'task_checklist_items', 'milestones', 'phases', 'deliverables', 'sprints',
    'releases', 'risks', 'goals', 'approvals', 'tickets', 'wiki_pages',
    'folders', 'tags',
)
SKIPPED = (
    'documents', 'comments', 'attachments', 'time_entries', 'timesheets',
    'saved_views', 'meeting_notes',
)


class WorkspaceImportError(ValueError):
    """The uploaded file is not a usable workspace export."""


def _choice(value, choices, default):
    return value if value in choices else default


def _rows(payload, key):
    value = payload.get(key) or []
    if not isinstance(value, list):
        raise WorkspaceImportError(f'"{key}" must be a list.')
    return [row for row in value if isinstance(row, dict)]


def _date(value, fallback=None):
    if not value or not isinstance(value, str):
        return fallback
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return fallback


def _datetime(value):
    if not value or not isinstance(value, str):
        return None
    parsed = parse_datetime(value)
    if parsed is None:
        try:
            parsed = datetime.fromisoformat(value)
        except ValueError:
            return None
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed)
    return parsed


def _decimal(value):
    if value in (None, ''):
        return None
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    return number if number.is_finite() else None


def _int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _text(value, limit=None):
    text = '' if value is None else str(value)
    return text[:limit] if limit else text


def _unique_slug(raw, title):
    base = slugify(raw or title) or 'page'
    base = base[:240]
    slug, suffix = base, 2
    while WikiPage.objects.filter(slug=slug).exists():
        slug = f'{base}-{suffix}'
        suffix += 1
    return slug[:255]


def import_workspace(user, payload):
    """Create records from an export payload. Return created and skipped counts."""
    if not isinstance(payload, dict) or payload.get('format') != FORMAT:
        raise WorkspaceImportError('This file is not a Kimz-PMS workspace export.')
    if payload.get('version') != VERSION:
        raise WorkspaceImportError(
            f'Only workspace export version {VERSION} can be imported.'
        )

    data = {key: _rows(payload, key) for key in (*IMPORTED, *SKIPPED)}
    if sum(len(rows) for rows in data.values()) > MAX_ROWS:
        raise WorkspaceImportError(
            f'The file has more than {MAX_ROWS} records. Split it and try again.'
        )

    from projects.views import default_workspace_for

    company = user.enterprise
    if company is not None:
        people = User.objects.filter(enterprise=company, is_active=True)
    else:
        people = User.objects.filter(pk=user.pk)
    users_by_name = {person.username.lower(): person for person in people}

    source_names = {user.username.lower(): user.id}
    for row in data['project_members']:
        username = row.get('username')
        if username and row.get('user') is not None:
            source_names[str(username).lower()] = row.get('user')
    workspace_row = payload.get('workspace') if isinstance(payload.get('workspace'), dict) else {}
    if workspace_row.get('username') and workspace_row.get('user_id') is not None:
        source_names[str(workspace_row['username']).lower()] = workspace_row['user_id']
    name_by_source_id = {source_id: name for name, source_id in source_names.items()}

    def resolve_person(source_id):
        if source_id is None:
            return None
        name = name_by_source_id.get(source_id)
        if not name:
            name = source_names.get(str(source_id).lower())
        return users_by_name.get(name) if name else None

    created = {key: 0 for key in IMPORTED}
    skipped = {key: len(data[key]) for key in SKIPPED}
    skipped.update({key: 0 for key in IMPORTED})

    with transaction.atomic():
        default_workspace = default_workspace_for(user)
        today = timezone.localdate()

        # Tags
        tag_by_name = {}
        for row in data['tags']:
            name = _text(row.get('name'), 50).strip()
            if not name:
                skipped['tags'] += 1
                continue
            tag = Tag.objects.filter(name=name, enterprise=company).first()
            if tag is None:
                color = _text(row.get('color'), 7) or '#6366F1'
                tag = Tag.objects.create(name=name, color=color, enterprise=company)
            tag_by_name[name] = tag
            created['tags'] += 1

        # Projects
        project_map = {}
        project_rows = []
        for row in data['projects']:
            name = _text(row.get('name'), 255).strip()
            if not name:
                skipped['projects'] += 1
                continue
            project = Project.objects.create(
                name=name,
                description=_text(row.get('description')),
                key=None,
                status=_choice(
                    row.get('status'), Project.Status.values, Project.Status.PLANNING,
                ),
                health_status=_choice(
                    row.get('health_status'), Project.Health.values, Project.Health.HEALTHY,
                ),
                visibility=_choice(
                    row.get('visibility'), Project.Visibility.values,
                    Project.Visibility.TEAM_ONLY,
                ),
                start_date=_date(row.get('start_date'), today),
                end_date=_date(row.get('end_date')),
                budget=_decimal(row.get('budget')),
                budget_currency=_text(row.get('budget_currency'), 3) or 'USD',
                hourly_rate=_decimal(row.get('hourly_rate')),
                actual_cost=_decimal(row.get('actual_cost')),
                is_template=bool(row.get('is_template')),
                is_archived=bool(row.get('is_archived')),
                created_by=user,
                workspace=default_workspace,
            )
            if row.get('id') is not None:
                project_map[row.get('id')] = project
            project_rows.append((row, project))
            created['projects'] += 1

        for row, project in project_rows:
            parent = project_map.get(row.get('parent_project'))
            if parent is not None and parent.pk != project.pk:
                project.parent_project = parent
                project.save(update_fields=['parent_project'])

        # Project members
        for row in data['project_members']:
            project = project_map.get(row.get('project'))
            person = resolve_person(row.get('user'))
            if project is None or person is None:
                skipped['project_members'] += 1
                continue
            project.members.add(person)
            role = _choice(row.get('role'), ProjectMember.Role.values, ProjectMember.Role.MEMBER)
            ProjectMember.objects.update_or_create(
                project=project, user=person, defaults={'role': role},
            )
            created['project_members'] += 1

        # Custom project statuses
        custom_statuses = {}
        for row in data['project_statuses']:
            project = project_map.get(row.get('project_id'))
            name = _text(row.get('name'), 50).strip()
            if project is None or not name:
                skipped['project_statuses'] += 1
                continue
            status, made = ProjectStatus.objects.get_or_create(
                project=project, name=name,
                defaults={
                    'category': _choice(
                        row.get('category'), ProjectStatus.Category.values,
                        ProjectStatus.Category.TODO,
                    ),
                    'color': _text(row.get('color'), 20) or '#DFE1E6',
                    'order': _int(row.get('order')),
                },
            )
            custom_statuses.setdefault(project.pk, set()).add(status.name)
            created['project_statuses'] += 1 if made else 0
            if not made:
                skipped['project_statuses'] += 1

        # Milestones
        milestone_map = {}
        for row in data['milestones']:
            project = project_map.get(row.get('project_id'))
            name = _text(row.get('name'), 255).strip()
            if project is None or not name:
                skipped['milestones'] += 1
                continue
            milestone = Milestone.objects.create(
                project=project, name=name,
                description=_text(row.get('description')),
                due_date=_date(row.get('due_date'), project.start_date),
                is_completed=bool(row.get('is_completed')),
            )
            if row.get('id') is not None:
                milestone_map[row.get('id')] = milestone
            created['milestones'] += 1

        # Phases
        phase_map = {}
        for row in data['phases']:
            project = project_map.get(row.get('project_id'))
            name = _text(row.get('name'), 255).strip()
            if project is None or not name:
                skipped['phases'] += 1
                continue
            phase = ProjectPhase.objects.create(
                project=project, name=name,
                description=_text(row.get('description')),
                start_date=_date(row.get('start_date')),
                end_date=_date(row.get('end_date')),
                status=_choice(
                    row.get('status'), ProjectPhase.Status.values,
                    ProjectPhase.Status.PLANNED,
                ),
                order=_int(row.get('order')),
            )
            if row.get('id') is not None:
                phase_map[row.get('id')] = phase
            created['phases'] += 1

        # Sprints
        sprint_map = {}
        for row in data['sprints']:
            project = project_map.get(row.get('project_id'))
            name = _text(row.get('name'), 100).strip()
            if project is None or not name:
                skipped['sprints'] += 1
                continue
            start = _date(row.get('start_date'), project.start_date)
            end = _date(row.get('end_date'), start + timedelta(days=14))
            if end < start:
                end = start
            sprint = Sprint.objects.create(
                project=project, name=name, goal=_text(row.get('goal')),
                start_date=start, end_date=end,
                status=_choice(row.get('status'), Sprint.Status.values, Sprint.Status.PLANNED),
            )
            if row.get('id') is not None:
                sprint_map[row.get('id')] = sprint
            created['sprints'] += 1

        # Deliverables
        for row in data['deliverables']:
            project = project_map.get(row.get('project_id'))
            name = _text(row.get('name'), 255).strip()
            if project is None or not name:
                skipped['deliverables'] += 1
                continue
            Deliverable.objects.create(
                project=project,
                milestone=milestone_map.get(row.get('milestone_id')),
                name=name,
                description=_text(row.get('description')),
                due_date=_date(row.get('due_date')),
                is_completed=bool(row.get('is_completed')),
            )
            created['deliverables'] += 1

        # Releases
        for row in data['releases']:
            project = project_map.get(row.get('project_id'))
            name = _text(row.get('name'), 100).strip()
            if project is None or not name:
                skipped['releases'] += 1
                continue
            Release.objects.create(
                project=project, name=name,
                version=_text(row.get('version'), 20),
                description=_text(row.get('description')),
                release_date=_date(row.get('release_date'), project.start_date),
                is_released=bool(row.get('is_released')),
            )
            created['releases'] += 1

        # Goals
        for row in data['goals']:
            project = project_map.get(row.get('project_id'))
            title = _text(row.get('title'), 255).strip()
            if project is None or not title:
                skipped['goals'] += 1
                continue
            ProjectGoal.objects.create(
                project=project, title=title,
                description=_text(row.get('description')),
                target_date=_date(row.get('target_date')),
                is_achieved=bool(row.get('is_achieved')),
            )
            created['goals'] += 1

        # Risks
        for row in data['risks']:
            project = project_map.get(row.get('project'))
            title = _text(row.get('title'), 255).strip()
            if project is None or not title:
                skipped['risks'] += 1
                continue
            ProjectRisk.objects.create(
                project=project, title=title,
                description=_text(row.get('description')),
                probability=max(1, min(5, _int(row.get('probability'), 3) or 3)),
                impact=max(1, min(5, _int(row.get('impact'), 3) or 3)),
                status=_choice(row.get('status'), ProjectRisk.Status.values, ProjectRisk.Status.OPEN),
                owner=resolve_person(row.get('owner')),
                mitigation_plan=_text(row.get('mitigation_plan')),
                due_date=_date(row.get('due_date')),
                created_by=user,
            )
            created['risks'] += 1

        # Tasks
        task_map = {}
        task_rows = []
        for row in data['tasks']:
            project = project_map.get(row.get('project'))
            title = _text(row.get('title'), 255).strip()
            if project is None or not title:
                skipped['tasks'] += 1
                continue
            valid_statuses = set(Task.Status.values) | custom_statuses.get(project.pk, set())
            status = row.get('status') if row.get('status') in valid_statuses else Task.Status.TODO
            task = Task.objects.create(
                project=project,
                title=title,
                description=_text(row.get('description')),
                issue_type=_choice(
                    row.get('issue_type'), Task.IssueType.values, Task.IssueType.TASK,
                ),
                status=status,
                priority=_choice(
                    row.get('priority'), Task.Priority.values, Task.Priority.MEDIUM,
                ),
                assigned_to=resolve_person(row.get('assigned_to')),
                story_points=_int(row.get('story_points')),
                estimated_hours=_decimal(row.get('estimated_hours')),
                start_date=_datetime(row.get('start_date')),
                due_date=_datetime(row.get('due_date')),
                custom_fields=row.get('custom_fields') if isinstance(row.get('custom_fields'), dict) else {},
                is_archived=bool(row.get('is_archived')),
                is_recurring=bool(row.get('is_recurring')),
                recurrence_rule=_text(row.get('recurrence_rule'), 100) or None,
            )
            if row.get('id') is not None:
                task_map[row.get('id')] = task
            task_rows.append((row, task, project))
            created['tasks'] += 1

        for row, task, project in task_rows:
            changed = []
            parent = task_map.get(row.get('parent_task'))
            if parent is not None and parent.project_id == project.pk and parent.pk != task.pk:
                task.parent_task = parent
                changed.append('parent_task')
            milestone = milestone_map.get(row.get('milestone'))
            if milestone is not None and milestone.project_id == project.pk:
                task.milestone = milestone
                changed.append('milestone')
            sprint = sprint_map.get(row.get('sprint'))
            if sprint is not None and sprint.project_id == project.pk:
                task.sprint = sprint
                changed.append('sprint')
            phase = phase_map.get(row.get('phase'))
            if phase is not None and phase.project_id == project.pk:
                task.phase = phase
                changed.append('phase')
            if changed:
                task.save(update_fields=changed)

            people = [
                person for person in (resolve_person(source_id) for source_id in row.get('assignees') or [])
                if person is not None
            ]
            if people:
                task.assignees.set(people)
            tags = [tag_by_name[name] for name in row.get('tags') or [] if name in tag_by_name]
            if tags:
                task.tags.set(tags)

        for row, task, project in task_rows:
            for source_id in row.get('dependencies') or []:
                dep = task_map.get(source_id)
                if dep is not None and dep.pk != task.pk and dep.project_id == project.pk:
                    task.dependencies.add(dep)

        for row in data['task_checklist_items']:
            task = task_map.get(row.get('task_id'))
            text = _text(row.get('text'), 255).strip()
            if task is None or not text:
                skipped['task_checklist_items'] += 1
                continue
            TaskChecklistItem.objects.create(
                task=task, text=text, is_completed=bool(row.get('is_completed')),
            )
            created['task_checklist_items'] += 1

        # Approvals
        for row in data['approvals']:
            project = project_map.get(row.get('project_id'))
            title = _text(row.get('title'), 255).strip()
            if project is None or not title:
                skipped['approvals'] += 1
                continue
            task = task_map.get(row.get('task_id'))
            if task is not None and task.project_id != project.pk:
                task = None
            ApprovalRequest.objects.create(
                project=project, task=task,
                kind=_choice(row.get('kind'), ApprovalRequest.Kind.values, ApprovalRequest.Kind.PROJECT),
                title=title,
                note=_text(row.get('note')),
                status=_choice(
                    row.get('status'), ApprovalRequest.Status.values,
                    ApprovalRequest.Status.PENDING,
                ),
                requested_by=resolve_person(row.get('requested_by_id')) or user,
                decided_by=resolve_person(row.get('decided_by_id')),
                decision_note=_text(row.get('decision_note')),
                decided_at=_datetime(row.get('decided_at')),
            )
            created['approvals'] += 1

        # Tickets
        for row in data['tickets']:
            title = _text(row.get('title'), 255).strip()
            if not title:
                skipped['tickets'] += 1
                continue
            linked = task_map.get(row.get('project_task'))
            if linked is not None and Ticket.objects.filter(project_task=linked).exists():
                linked = None
            ticket = Ticket.objects.create(
                title=title,
                description=_text(row.get('description')),
                category=_choice(row.get('category'), Ticket.Category.values, Ticket.Category.OTHER),
                priority=_choice(row.get('priority'), Ticket.Priority.values, Ticket.Priority.MEDIUM),
                status=_choice(row.get('status'), Ticket.Status.values, Ticket.Status.OPEN),
                submitted_by=resolve_person(row.get('submitted_by')) or user,
                assigned_to=resolve_person(row.get('assigned_to')),
                guest_name=_text(row.get('guest_name'), 150),
                guest_email=_text(row.get('guest_email')),
                is_public=bool(row.get('is_public')),
                is_internal=bool(row.get('is_internal')),
                project_task=linked,
            )
            tags = [tag_by_name[name] for name in row.get('tags') or [] if name in tag_by_name]
            if tags:
                ticket.tags.set(tags)
            created['tickets'] += 1

        # Knowledge folders
        folder_map = {}
        folder_rows = []
        for row in data['folders']:
            name = _text(row.get('name'), 255).strip()
            if not name:
                skipped['folders'] += 1
                continue
            folder = Folder.objects.create(
                name=name,
                description=_text(row.get('description')),
                project=project_map.get(row.get('project_id')),
                created_by=user,
            )
            if row.get('id') is not None:
                folder_map[row.get('id')] = folder
            folder_rows.append((row, folder))
            created['folders'] += 1
        for row, folder in folder_rows:
            parent = folder_map.get(row.get('parent_folder_id'))
            if parent is not None and parent.pk != folder.pk:
                folder.parent_folder = parent
                folder.save(update_fields=['parent_folder'])

        # Wiki pages
        wiki_map = {}
        wiki_rows = []
        for row in data['wiki_pages']:
            title = _text(row.get('title'), 255).strip()
            if not title:
                skipped['wiki_pages'] += 1
                continue
            page = WikiPage.objects.create(
                title=title,
                slug=_unique_slug(row.get('slug'), title),
                content=_text(row.get('content')),
                project=project_map.get(row.get('project_id')),
                created_by=user,
                last_edited_by=user,
                is_public=bool(row.get('is_public', True)),
                is_pinned=bool(row.get('is_pinned')),
            )
            if row.get('id') is not None:
                wiki_map[row.get('id')] = page
            wiki_rows.append((row, page))
            created['wiki_pages'] += 1
        for row, page in wiki_rows:
            parent = wiki_map.get(row.get('parent_page_id'))
            if parent is not None and parent.pk != page.pk:
                page.parent_page = parent
                page.save(update_fields=['parent_page'])

    return {'created': created, 'skipped': skipped}
