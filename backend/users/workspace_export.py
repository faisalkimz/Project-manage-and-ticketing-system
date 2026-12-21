"""Build one JSON export of the records the caller can access.

Every query uses the same visibility rule as the matching API list, so a
private project, another company's records, hidden comments and secret tokens
never appear in the file.
"""
import os
from datetime import date, datetime
from decimal import Decimal

from activity.access import visible_content_filter
from activity.models import Attachment, Comment
from collaboration.models import MeetingNote
from knowledge.access import visible_documents, visible_folders, visible_wiki_pages
from knowledge.models import SavedView
from projects.access import enterprise_visible, projects_for
from projects.models import (
    ApprovalRequest, Deliverable, Milestone, ProjectGoal, ProjectMember,
    ProjectPhase, ProjectRisk, ProjectStatus, Release, Sprint, Tag, Task,
    TaskChecklistItem,
)
from tickets.access import tickets_for
from timetracking.models import TimeEntry, Timesheet
from users.utils import user_role_in

INTERNAL_COMMENT_ROLES = ['ADMIN', 'DEVELOPER', 'PROJECT_MANAGER']


def _value(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    return value


def _rows(queryset, fields):
    return [
        {field: _value(row.get(field)) for field in fields}
        for row in queryset.values(*fields)
    ]


def _time_entries_for(user, project_ids):
    if user.is_superuser:
        qs = TimeEntry.objects.all()
    elif user_role_in(user, ['ADMIN', 'PROJECT_MANAGER']):
        qs = TimeEntry.objects.filter(
            project_id__in=project_ids
        ) | TimeEntry.objects.filter(
            project__isnull=True, user__enterprise_id=user.enterprise_id,
        )
    else:
        qs = TimeEntry.objects.filter(user=user) | TimeEntry.objects.filter(
            project__members=user
        )
    return qs.distinct().order_by('id')


def _timesheets_for(user):
    if user.is_superuser:
        return Timesheet.objects.all().order_by('id')
    if user_role_in(user, ['ADMIN', 'MANAGER', 'PROJECT_MANAGER']) and user.enterprise_id:
        return Timesheet.objects.filter(
            user__enterprise_id=user.enterprise_id
        ) | Timesheet.objects.filter(user=user)
    return Timesheet.objects.filter(user=user)


def build_workspace_export(user):
    """Return the export payload as a Python dict."""
    project_qs = projects_for(user).select_related('team').prefetch_related(
        'members'
    ).order_by('id')
    project_ids = list(project_qs.values_list('id', flat=True))

    projects = []
    for project in project_qs:
        projects.append({
            'id': project.id,
            'name': project.name,
            'key': project.key,
            'description': project.description,
            'status': project.status,
            'health_status': project.health_status,
            'visibility': project.visibility,
            'start_date': _value(project.start_date),
            'end_date': _value(project.end_date),
            'budget': _value(project.budget),
            'budget_currency': project.budget_currency,
            'hourly_rate': _value(project.hourly_rate),
            'actual_cost': _value(project.actual_cost),
            'is_template': project.is_template,
            'is_archived': project.is_archived,
            'created_by': project.created_by_id,
            'team': project.team_id,
            'parent_project': project.parent_project_id,
            'category': project.category_id,
            'program': project.program_id,
            'portfolio': project.portfolio_id,
            'member_ids': sorted(member.id for member in project.members.all()),
            'created_at': _value(project.created_at),
            'updated_at': _value(project.updated_at),
        })

    project_members = [
        {
            'project': row['project_id'],
            'user': row['user_id'],
            'username': row['user__username'],
            'role': row['role'],
        }
        for row in ProjectMember.objects.filter(
            project_id__in=project_ids,
        ).values('project_id', 'user_id', 'user__username', 'role').order_by('id')
    ]

    project_statuses = _rows(
        ProjectStatus.objects.filter(project_id__in=project_ids).order_by('id'),
        ['id', 'project_id', 'name', 'category', 'color', 'order'],
    )
    milestones = _rows(
        Milestone.objects.filter(project_id__in=project_ids).order_by('id'),
        ['id', 'project_id', 'name', 'description', 'due_date',
         'is_completed', 'created_at'],
    )
    phases = _rows(
        ProjectPhase.objects.filter(project_id__in=project_ids).order_by('id'),
        ['id', 'project_id', 'name', 'description', 'start_date', 'end_date',
         'status', 'order', 'created_at'],
    )
    deliverables = _rows(
        Deliverable.objects.filter(project_id__in=project_ids).order_by('id'),
        ['id', 'project_id', 'milestone_id', 'name', 'description',
         'due_date', 'is_completed'],
    )
    sprints = _rows(
        Sprint.objects.filter(project_id__in=project_ids).order_by('id'),
        ['id', 'project_id', 'name', 'goal', 'start_date', 'end_date',
         'status', 'created_at'],
    )
    releases = _rows(
        Release.objects.filter(project_id__in=project_ids).order_by('id'),
        ['id', 'project_id', 'name', 'version', 'description',
         'release_date', 'is_released', 'created_at'],
    )
    risks = []
    for risk in ProjectRisk.objects.filter(
        project_id__in=project_ids
    ).order_by('id'):
        risks.append({
            'id': risk.id,
            'project': risk.project_id,
            'title': risk.title,
            'description': risk.description,
            'probability': risk.probability,
            'impact': risk.impact,
            'score': risk.score,
            'status': risk.status,
            'owner': risk.owner_id,
            'mitigation_plan': risk.mitigation_plan,
            'due_date': _value(risk.due_date),
            'created_by': risk.created_by_id,
            'created_at': _value(risk.created_at),
            'updated_at': _value(risk.updated_at),
        })
    goals = _rows(
        ProjectGoal.objects.filter(project_id__in=project_ids).order_by('id'),
        ['id', 'project_id', 'title', 'description', 'target_date', 'is_achieved'],
    )
    approvals = _rows(
        ApprovalRequest.objects.filter(project_id__in=project_ids).order_by('id'),
        ['id', 'project_id', 'task_id', 'kind', 'title', 'note', 'status',
         'requested_by_id', 'decided_by_id', 'decision_note',
         'created_at', 'decided_at'],
    )

    task_qs = Task.objects.filter(
        project_id__in=project_ids
    ).prefetch_related('assignees', 'tags', 'dependencies').order_by('id')
    task_ids = list(task_qs.values_list('id', flat=True))
    tasks = []
    for task in task_qs:
        tasks.append({
            'id': task.id,
            'key': task.key,
            'project': task.project_id,
            'title': task.title,
            'description': task.description,
            'issue_type': task.issue_type,
            'status': task.status,
            'priority': task.priority,
            'assigned_to': task.assigned_to_id,
            'assignees': sorted(user.id for user in task.assignees.all()),
            'story_points': task.story_points,
            'estimated_hours': _value(task.estimated_hours),
            'start_date': _value(task.start_date),
            'due_date': _value(task.due_date),
            'parent_task': task.parent_task_id,
            'milestone': task.milestone_id,
            'sprint': task.sprint_id,
            'phase': task.phase_id,
            'tags': sorted(tag.name for tag in task.tags.all()),
            'dependencies': sorted(dep.id for dep in task.dependencies.all()),
            'custom_fields': task.custom_fields,
            'is_archived': task.is_archived,
            'is_recurring': task.is_recurring,
            'recurrence_rule': task.recurrence_rule,
            'created_at': _value(task.created_at),
            'updated_at': _value(task.updated_at),
        })
    checklist_items = _rows(
        TaskChecklistItem.objects.filter(task_id__in=task_ids).order_by('id'),
        ['id', 'task_id', 'text', 'is_completed', 'created_at'],
    )

    tickets = []
    for ticket in tickets_for(user).prefetch_related('tags').order_by('id'):
        tickets.append({
            'id': ticket.id,
            'ticket_number': ticket.ticket_number,
            'title': ticket.title,
            'description': ticket.description,
            'category': ticket.category,
            'priority': ticket.priority,
            'status': ticket.status,
            'ticket_category': ticket.ticket_category_id,
            'queue': ticket.queue_id,
            'submitted_by': ticket.submitted_by_id,
            'assigned_to': ticket.assigned_to_id,
            'guest_name': ticket.guest_name,
            'guest_email': ticket.guest_email,
            'is_public': ticket.is_public,
            'project_task': ticket.project_task_id,
            'tags': sorted(tag.name for tag in ticket.tags.all()),
            'sla_policy': ticket.sla_policy_id,
            'sla_due_date': _value(ticket.sla_due_date),
            'first_response_at': _value(ticket.first_response_at),
            'resolved_at': _value(ticket.resolved_at),
            'sla_breached': ticket.sla_breached,
            'escalated': ticket.escalated,
            'escalated_to': ticket.escalated_to_id,
            'escalated_at': _value(ticket.escalated_at),
            'escalation_reason': ticket.escalation_reason,
            'is_internal': ticket.is_internal,
            'created_at': _value(ticket.created_at),
            'updated_at': _value(ticket.updated_at),
        })

    comment_qs = Comment.objects.filter(
        visible_content_filter(user)
    ).select_related('content_type').order_by('id')
    if not user_role_in(user, INTERNAL_COMMENT_ROLES):
        comment_qs = comment_qs.exclude(is_internal=True)
    comments = [
        {
            'id': comment.id,
            'content_type': comment.content_type.model,
            'object_id': comment.object_id,
            'user': comment.user_id,
            'author_email': comment.author_email,
            'text': comment.text,
            'parent': comment.parent_id,
            'is_internal': comment.is_internal,
            'created_at': _value(comment.created_at),
            'updated_at': _value(comment.updated_at),
        }
        for comment in comment_qs
    ]
    attachments = []
    for attachment in Attachment.objects.filter(
        visible_content_filter(user)
    ).select_related('content_type').order_by('id'):
        attachments.append({
            'id': attachment.id,
            'content_type': attachment.content_type.model,
            'object_id': attachment.object_id,
            'uploaded_by': attachment.uploaded_by_id,
            'file_name': os.path.basename(attachment.file.name or ''),
            'uploaded_at': _value(attachment.uploaded_at),
        })

    time_entries = _rows(
        _time_entries_for(user, project_ids),
        ['id', 'user_id', 'task_id', 'project_id', 'start_time', 'end_time',
         'duration_minutes', 'description', 'is_running', 'is_billable',
         'hourly_rate', 'is_manual', 'approval_status', 'approved_by_id',
         'approved_at', 'rejection_reason', 'created_at', 'updated_at'],
    )
    timesheets = _rows(
        _timesheets_for(user),
        ['id', 'user_id', 'week_start', 'status', 'submitted_at',
         'reviewed_by_id', 'reviewed_at', 'rejection_reason',
         'created_at', 'updated_at'],
    )

    documents = []
    for document in visible_documents(user).select_related('uploaded_by').order_by('id'):
        documents.append({
            'id': document.id,
            'title': document.title,
            'description': document.description,
            'category': document.category,
            'file_name': os.path.basename(document.file.name or ''),
            'file_size': document.file_size,
            'file_type': document.file_type,
            'uploaded_by': document.uploaded_by_id,
            'version': document.version,
            'parent_version': document.parent_version_id,
            'is_public': document.is_public,
            'folder': document.folder_id,
            'created_at': _value(document.created_at),
            'updated_at': _value(document.updated_at),
        })
    wiki_pages = _rows(
        visible_wiki_pages(user).order_by('id'),
        ['id', 'project_id', 'title', 'slug', 'content', 'parent_page_id',
         'created_by_id', 'last_edited_by_id', 'is_public', 'is_pinned',
         'created_at', 'updated_at'],
    )
    folders = _rows(
        visible_folders(user).order_by('id'),
        ['id', 'name', 'description', 'project_id', 'parent_folder_id',
         'created_by_id', 'created_at'],
    )
    if user.is_superuser:
        saved_views_qs = SavedView.objects.all()
    elif user.enterprise_id:
        saved_views_qs = SavedView.objects.filter(
            user=user
        ) | SavedView.objects.filter(
            is_shared=True, user__enterprise_id=user.enterprise_id,
        )
    else:
        saved_views_qs = SavedView.objects.filter(
            user=user
        ) | SavedView.objects.filter(
            is_shared=True, user__enterprise_id__isnull=True,
        )
    saved_views = _rows(
        saved_views_qs.distinct().order_by('id'),
        ['id', 'user_id', 'name', 'description', 'view_type', 'filters',
         'is_default', 'is_shared', 'created_at', 'updated_at'],
    )
    meeting_notes = []
    for note in MeetingNote.objects.filter(
        project_id__in=project_ids
    ).prefetch_related('attendees').order_by('id'):
        meeting_notes.append({
            'id': note.id,
            'project': note.project_id,
            'title': note.title,
            'meeting_date': _value(note.meeting_date),
            'attendee_ids': sorted(person.id for person in note.attendees.all()),
            'agenda': note.agenda,
            'notes': note.notes,
            'action_items': note.action_items,
            'created_by': note.created_by_id,
            'created_at': _value(note.created_at),
            'updated_at': _value(note.updated_at),
        })
    tags = _rows(
        enterprise_visible(Tag.objects.all(), user).order_by('id'),
        ['id', 'name', 'color'],
    )

    records = {
        'projects': projects,
        'project_members': project_members,
        'project_statuses': project_statuses,
        'tasks': tasks,
        'task_checklist_items': checklist_items,
        'milestones': milestones,
        'phases': phases,
        'deliverables': deliverables,
        'sprints': sprints,
        'releases': releases,
        'risks': risks,
        'goals': goals,
        'approvals': approvals,
        'tickets': tickets,
        'comments': comments,
        'attachments': attachments,
        'time_entries': time_entries,
        'timesheets': timesheets,
        'documents': documents,
        'wiki_pages': wiki_pages,
        'folders': folders,
        'saved_views': saved_views,
        'meeting_notes': meeting_notes,
        'tags': tags,
    }
    return {
        'format': 'kimz-pms-workspace-export',
        'version': 1,
        'exported_at': _value(datetime_now()),
        'workspace': {
            'user_id': user.id,
            'username': user.username,
            'enterprise_id': user.enterprise_id,
            'enterprise_name': user.enterprise.name if user.enterprise else None,
        },
        'counts': {name: len(rows) for name, rows in records.items()},
        **records,
    }


def datetime_now():
    from django.utils import timezone

    return timezone.now()
