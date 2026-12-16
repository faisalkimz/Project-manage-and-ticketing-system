"""Answer questions from real workspace rows and propose safe AI writes.

All reads use the same company and project visibility rules as the normal API.
All writes are stored as a pending proposal and run only after the user
confirms it. The confirmation call rechecks permissions and then executes.
"""
import json
import re
import time
from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from knowledge.access import visible_documents, visible_wiki_pages
from projects.access import can_access_project, can_write_project_tasks, projects_for
from projects.models import (
    ProjectRisk, ProjectStatus, Sprint, Task, TaskHistory, done_status_values,
    new_card_status, resolve_task_status,
)
from tickets.access import tickets_for
from tickets.models import Ticket

from .models import AIProposedAction, AIRequestLog
from .services import AIService

PROPOSAL_TTL_MINUTES = 15
MAX_QUESTION_LENGTH = 1000
MAX_KEYWORD_TERMS = 8
STOPWORDS = {
    'the', 'and', 'for', 'with', 'that', 'this', 'what', 'when', 'where', 'who',
    'which', 'from', 'about', 'into', 'show', 'list', 'find', 'give', 'tell',
    'please', 'are', 'is', 'was', 'were', 'have', 'has', 'had', 'any', 'all',
    'can', 'could', 'would', 'should', 'there', 'their', 'they', 'them', 'our',
    'your', 'you', 'how', 'why', 'does', 'did', 'doing', 'done', 'complete',
    'completed', 'open', 'ticket', 'tickets', 'task', 'tasks', 'project',
    'projects', 'work', 'workspace', 'current', 'currently', 'today', 'now',
}


def _terms(question):
    words = re.findall(r'[a-zA-Z0-9][a-zA-Z0-9_-]+', (question or '').lower())
    result = []
    for word in words:
        if len(word) < 3 or word in STOPWORDS or word in result:
            continue
        result.append(word)
        if len(result) >= MAX_KEYWORD_TERMS:
            break
    return result


def _source(kind, row, title, subtitle='', url=''):
    return {
        'type': kind,
        'id': row.pk,
        'title': title,
        'subtitle': subtitle,
        'url': url,
    }


def _done_exclude():
    return Q(status='DONE') | Q(
        project__custom_statuses__category=ProjectStatus.Category.DONE,
        project__custom_statuses__name=models_F_status(),
    )


def models_F_status():
    from django.db.models import F
    return F('status')


def _task_q(terms):
    query = Q()
    for term in terms:
        query |= (
            Q(title__icontains=term) | Q(description__icontains=term)
            | Q(key__icontains=term)
        )
    return query


def _collect_context(question, user):
    """Find visible records that relate to the question, and useful totals."""
    lower = (question or '').lower()
    terms = _terms(question)
    projects = projects_for(user)
    project_ids = list(projects.values_list('id', flat=True))
    tasks = Task.objects.filter(project__in=projects).select_related('project', 'assigned_to')
    tickets = tickets_for(user).select_related('assigned_to')
    documents = visible_documents(user)
    wiki_pages = visible_wiki_pages(user)
    now = timezone.now()

    open_task_qs = tasks.exclude(_done_exclude())
    sources = []
    lines = []
    seen = set()

    def add(kind, row, title, subtitle='', url=''):
        key = (kind, row.pk)
        if key in seen:
            return
        seen.add(key)
        sources.append(_source(kind, row, title, subtitle, url))

    if 'overdue' in lower or 'late' in lower:
        overdue = list(open_task_qs.filter(due_date__lt=now).order_by('due_date')[:10])
        lines.append(f'Overdue tasks ({overdue_count(open_task_qs, now)}):')
        if not overdue:
            lines.append('- None.')
        for task in overdue:
            lines.append(f'- {task.key or task.id}: {task.title} ({task.project.name})')
            add('task', task, task.title, f'{task.project.name} · due {task.due_date:%Y-%m-%d}',
                f'/projects/{task.project_id}/tasks/{task.id}')

    if 'my task' in lower or 'assigned to me' in lower:
        mine = list(open_task_qs.filter(assigned_to=user).order_by('due_date', '-priority')[:10])
        lines.append(f'Tasks assigned to you ({len(mine)} shown):')
        if not mine:
            lines.append('- None.')
        for task in mine:
            lines.append(f'- {task.key or task.id}: {task.title} ({task.project.name})')
            add('task', task, task.title, f'{task.project.name} · {task.status}',
                f'/projects/{task.project_id}/tasks/{task.id}')

    if 'ticket' in lower:
        open_tickets = tickets.exclude(status__in=['CLOSED', 'RESOLVED']).order_by('-updated_at')
        if 'breach' in lower or 'sla' in lower:
            selected = list(open_tickets.filter(sla_breached=True)[:10])
            lines.append(f'Tickets with an SLA breach ({len(selected)}):')
        else:
            selected = list(open_tickets[:10])
            lines.append(f'Open tickets ({len(selected)}):')
        if not selected:
            lines.append('- None.')
        for ticket in selected:
            lines.append(f'- {ticket.ticket_number}: {ticket.title} ({ticket.status})')
            add('ticket', ticket, ticket.title, f'{ticket.ticket_number} · {ticket.status}',
                f'/tickets/{ticket.id}')

    if 'risk' in lower:
        risks = list(ProjectRisk.objects.filter(project__in=projects)
                     .exclude(status='CLOSED').select_related('project')[:10])
        lines.append(f'Open project risks ({len(risks)} shown):')
        if not risks:
            lines.append('- None.')
        for risk in risks:
            lines.append(f'- {risk.title} ({risk.project.name}, score {risk.score})')
            add('risk', risk, risk.title, f'{risk.project.name} · score {risk.score}',
                f'/projects/{risk.project_id}?tab=risks')

    if 'sprint' in lower:
        sprints = list(Sprint.objects.filter(project__in=projects, status='ACTIVE')
                       .select_related('project')[:10])
        lines.append(f'Active sprints ({len(sprints)}):')
        if not sprints:
            lines.append('- None.')
        for sprint in sprints:
            lines.append(f'- {sprint.name} ({sprint.project.name})')
            add('sprint', sprint, sprint.name, sprint.project.name,
                f'/projects/{sprint.project_id}?tab=overview')

    if terms:
        task_matches = list(tasks.filter(_task_q(terms))[:6])
        for task in task_matches:
            add('task', task, task.title, f'{task.project.name} · {task.status}',
                f'/projects/{task.project_id}/tasks/{task.id}')
        ticket_q = Q()
        for term in terms:
            ticket_q |= (
                Q(title__icontains=term) | Q(description__icontains=term)
                | Q(ticket_number__icontains=term)
            )
        for ticket in tickets.filter(ticket_q)[:6]:
            add('ticket', ticket, ticket.title, f'{ticket.ticket_number} · {ticket.status}',
                f'/tickets/{ticket.id}')
        project_q = Q()
        doc_q = Q()
        wiki_q = Q()
        for term in terms:
            project_q |= Q(name__icontains=term) | Q(description__icontains=term)
            doc_q |= Q(title__icontains=term) | Q(description__icontains=term)
            wiki_q |= Q(title__icontains=term) | Q(content__icontains=term)
        for project in projects.filter(project_q)[:5]:
            add('project', project, project.name, f'Project · {project.status}',
                f'/projects/{project.id}')
        for doc in documents.filter(doc_q)[:5]:
            add('document', doc, doc.title, doc.description[:120],
                '/knowledge')
        for page in wiki_pages.filter(wiki_q)[:5]:
            add('wiki', page, page.title, 'Wiki page', '/knowledge')

    # If the question had no clear keyword or short intent, show recent work.
    if not sources and not lines:
        for task in open_task_qs.select_related('project').order_by('-updated_at')[:5]:
            add('task', task, task.title, f'{task.project.name} · {task.status}',
                f'/projects/{task.project_id}/tasks/{task.id}')
        for ticket in tickets.exclude(status__in=['CLOSED', 'RESOLVED'])[:5]:
            add('ticket', ticket, ticket.title, f'{ticket.ticket_number} · {ticket.status}',
                f'/tickets/{ticket.id}')

    if sources and not lines:
        lines.append(f'Found {len(sources)} matching item(s):')
        for item in sources[:10]:
            lines.append(f'- {item["title"]} ({item["type"]})')

    counts = {
        'projects': len(project_ids),
        'tasks': tasks.count(),
        'tickets': tickets.count(),
        'documents': documents.count(),
        'wiki_pages': wiki_pages.count(),
    }
    return {
        'lines': lines,
        'sources': sources[:15],
        'context_text': '\n'.join(lines)[:4000],
        'counts': counts,
        'terms': terms,
    }


def overdue_count(open_task_qs, now):
    return open_task_qs.filter(due_date__lt=now).count()


def _fallback_answer(context, question):
    if context['lines']:
        return '\n'.join(context['lines'])
    if context['sources']:
        return 'Found these matching items:\n' + '\n'.join(
            f'- {item["title"]} ({item["type"]})' for item in context['sources']
        )
    return (
        'I could not find matching work in your workspace. Try a project name, '
        'a task key such as PRJ-12, or a word from a title.'
    )


def _ai_answer(question, context):
    client = AIService._get_openai_client()
    if not client or not context['context_text']:
        return None, 0, 'SUCCESS'
    import os

    try:
        response = client.chat.completions.create(
            model=os.getenv('AI_MODEL', 'gpt-4o-mini'),
            messages=[
                {
                    'role': 'system',
                    'content': (
                        'You answer questions about a project workspace. Use only the provided '
                        'context. Do not invent items or numbers. Keep the answer short and '
                        'refer to item titles.'
                    ),
                },
                {
                    'role': 'user',
                    'content': f'Question: {question}\n\nWorkspace context:\n{context["context_text"]}',
                },
            ],
            max_tokens=300,
            temperature=0.2,
        )
        answer = response.choices[0].message.content.strip()
        tokens = response.usage.total_tokens if response.usage else 0
        return answer, tokens, 'SUCCESS'
    except Exception:
        return None, 0, 'FAILED'


# --- Action proposals -------------------------------------------------------

def _normalise_text(value, label, max_length, required=True):
    text = str(value or '').strip()
    if required and not text:
        raise ValidationError(f'{label} is required.')
    if len(text) > max_length:
        raise ValidationError(f'{label} is longer than {max_length} characters.')
    return text


def _project_for_action(user, project_id):
    try:
        project = projects_for(user).get(pk=int(project_id))
    except (Project.DoesNotExist, TypeError, ValueError):
        raise ValidationError('Project not found.')
    if not can_access_project(user, project) or not can_write_project_tasks(user, project):
        raise PermissionDenied('You cannot change tasks in this project.')
    return project


def _task_for_action(user, task_id):
    try:
        task = Task.objects.select_related('project').filter(
            pk=int(task_id), project__in=projects_for(user),
        ).first()
    except (TypeError, ValueError):
        task = None
    if task is None:
        raise ValidationError('Task not found.')
    if not can_write_project_tasks(user, task.project):
        raise PermissionDenied('You cannot change tasks in this project.')
    return task


def _prepare_action(user, action, payload):
    payload = dict(payload or {})
    if action == AIProposedAction.Action.CREATE_TASK:
        project = _project_for_action(user, payload.get('project_id'))
        title = _normalise_text(payload.get('title'), 'Task title', 255)
        description = _normalise_text(payload.get('description'), 'Description', 5000, required=False)
        priority = str(payload.get('priority') or Task.Priority.MEDIUM).upper()
        if priority not in Task.Priority.values:
            raise ValidationError('Invalid task priority.')
        clean = {
            'project_id': project.pk,
            'title': title,
            'description': description,
            'priority': priority,
        }
        return clean, f'Create task "{title}" in project {project.name}.'

    if action == AIProposedAction.Action.UPDATE_TASK_STATUS:
        task = _task_for_action(user, payload.get('task_id'))
        status = _normalise_text(payload.get('status'), 'Task status', 50)
        stored = resolve_task_status(task.project, status)
        if not stored:
            raise ValidationError(f'"{status}" is not a status of this project.')
        return (
            {'task_id': task.pk, 'status': stored},
            f'Set task {task.key or task.pk} "{task.title}" to {stored}.',
        )

    if action == AIProposedAction.Action.CREATE_TICKET:
        title = _normalise_text(payload.get('title'), 'Ticket title', 255)
        description = _normalise_text(payload.get('description'), 'Description', 5000, required=False)
        priority = str(payload.get('priority') or Ticket.Priority.MEDIUM).upper()
        category = str(payload.get('category') or Ticket.Category.OTHER).upper()
        if priority not in Ticket.Priority.values:
            raise ValidationError('Invalid ticket priority.')
        if category not in Ticket.Category.values:
            raise ValidationError('Invalid ticket category.')
        return (
            {'title': title, 'description': description, 'priority': priority, 'category': category},
            f'Create ticket "{title}" with priority {priority}.',
        )

    if action == AIProposedAction.Action.CREATE_SUBTASKS:
        task = _task_for_action(user, payload.get('task_id'))
        subtasks = payload.get('subtasks')
        if not isinstance(subtasks, list) or not subtasks:
            raise ValidationError('Add at least one subtask.')
        if len(subtasks) > 20:
            raise ValidationError('Add at most 20 subtasks at a time.')
        clean = []
        for index, item in enumerate(subtasks, start=1):
            if not isinstance(item, dict):
                raise ValidationError(f'Subtask {index} is not valid.')
            title = _normalise_text(item.get('title'), f'Subtask {index} title', 255)
            priority = str(item.get('priority') or Task.Priority.MEDIUM).upper()
            if priority not in Task.Priority.values:
                raise ValidationError(f'Invalid priority on subtask {index}.')
            clean.append({'title': title, 'priority': priority})
        return (
            {'task_id': task.pk, 'subtasks': clean},
            f'Create {len(clean)} subtask(s) under {task.key or task.pk} "{task.title}".',
        )

    raise ValidationError('Unknown AI action.')


def create_proposal(user, action, payload):
    clean, summary = _prepare_action(user, action, payload)
    now = timezone.now()
    return AIProposedAction.objects.create(
        user=user,
        enterprise=user.enterprise,
        action=action,
        payload=clean,
        summary=summary,
        expires_at=now + timedelta(minutes=PROPOSAL_TTL_MINUTES),
    )


@transaction.atomic
def execute_proposal(proposal, user):
    if proposal.status != AIProposedAction.Status.PENDING:
        raise ValidationError('This action was already handled.')
    now = timezone.now()
    if proposal.expires_at <= now:
        proposal.status = AIProposedAction.Status.CANCELLED
        proposal.error = 'This action expired before it was confirmed.'
        proposal.resolved_at = now
        proposal.save(update_fields=['status', 'error', 'resolved_at'])
        raise ValidationError('This action expired. Ask again to make a new one.')

    # Recheck access at execution time: the user may have lost access since
    # the proposal was made.
    clean, _summary = _prepare_action(user, proposal.action, proposal.payload)

    if proposal.action == AIProposedAction.Action.CREATE_TASK:
        project = _project_for_action(user, clean['project_id'])
        task = Task.objects.create(
            project=project,
            title=clean['title'],
            description=clean['description'],
            priority=clean['priority'],
            status=new_card_status(project),
        )
        result = {
            'type': 'task',
            'task_id': task.pk,
            'task_key': task.key,
            'title': task.title,
            'url': f'/projects/{project.pk}/tasks/{task.pk}',
        }
    elif proposal.action == AIProposedAction.Action.UPDATE_TASK_STATUS:
        task = _task_for_action(user, clean['task_id'])
        old_status = task.status
        task.status = clean['status']
        task.save(update_fields=['status', 'updated_at'])
        TaskHistory.objects.create(
            task=task, status=task.status, story_points=task.story_points,
            changed_by=user,
        )
        result = {
            'type': 'task',
            'task_id': task.pk,
            'task_key': task.key,
            'title': task.title,
            'old_status': old_status,
            'status': task.status,
            'url': f'/projects/{task.project_id}/tasks/{task.pk}',
        }
    elif proposal.action == AIProposedAction.Action.CREATE_TICKET:
        ticket = Ticket.objects.create(
            title=clean['title'],
            description=clean['description'] or clean['title'],
            priority=clean['priority'],
            category=clean['category'],
            submitted_by=user,
        )
        result = {
            'type': 'ticket',
            'ticket_id': ticket.pk,
            'ticket_number': ticket.ticket_number,
            'title': ticket.title,
            'url': f'/tickets/{ticket.pk}',
        }
    else:
        parent = _task_for_action(user, clean['task_id'])
        created = []
        for item in clean['subtasks']:
            child = Task.objects.create(
                project=parent.project,
                parent_task=parent,
                title=item['title'],
                priority=item['priority'],
                status=new_card_status(parent.project),
            )
            TaskHistory.objects.create(
                task=child, status=child.status, story_points=child.story_points,
                changed_by=user,
            )
            created.append({
                'task_id': child.pk,
                'task_key': child.key,
                'title': child.title,
            })
        result = {
            'type': 'subtasks',
            'parent_task_id': parent.pk,
            'parent_task_key': parent.key,
            'tasks': created,
        }

    proposal.status = AIProposedAction.Status.EXECUTED
    proposal.payload = clean
    proposal.result = result
    proposal.error = ''
    proposal.resolved_at = now
    proposal.save(update_fields=['status', 'payload', 'result', 'error', 'resolved_at'])
    return proposal


def cancel_proposal(proposal):
    if proposal.status != AIProposedAction.Status.PENDING:
        raise ValidationError('This action was already handled.')
    proposal.status = AIProposedAction.Status.CANCELLED
    proposal.resolved_at = timezone.now()
    proposal.save(update_fields=['status', 'resolved_at'])
    return proposal


def _clean_quoted(value):
    text = (value or '').strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in ('"', "'"):
        return text[1:-1].strip()
    return text


def _find_project(user, name):
    name = _clean_quoted(name)
    if not name:
        return None
    return projects_for(user).filter(
        Q(name__iexact=name) | Q(key__iexact=name)
        | Q(name__icontains=name) | Q(key__icontains=name)
    ).order_by('id').first()


def _find_task(user, key):
    key = _clean_quoted(key)
    query = Q(key__iexact=key)
    if key.isdigit():
        query |= Q(pk=int(key))
    return Task.objects.filter(project__in=projects_for(user)).filter(query).first()


def _parse_command(question):
    text = (question or '').strip()

    match = re.match(
        r'^(?:please\s+)?(?:create|add)\s+(?:a\s+)?task\s*[:\-]\s*(?P<title>.+?)\s+in\s+project\s+(?P<project>.+?)[.!]?$',
        text, re.IGNORECASE,
    )
    if match:
        return AIProposedAction.Action.CREATE_TASK, {
            'title': _clean_quoted(match.group('title')),
            'project_name': _clean_quoted(match.group('project')),
        }

    match = re.match(
        r'^(?:please\s+)?(?:create|add)\s+(?:a\s+)?ticket\s*[:\-]\s*(?P<title>.+?)[.!]?$',
        text, re.IGNORECASE,
    )
    if match:
        return AIProposedAction.Action.CREATE_TICKET, {
            'title': _clean_quoted(match.group('title')),
        }

    match = re.match(
        r'^(?:please\s+)?(?:mark|set|complete)\s+(?:task\s+)?(?P<key>[A-Za-z0-9_-]+)\s+(?:as\s+)?(?P<status>done|complete|completed|in progress|review)[.!]?$',
        text, re.IGNORECASE,
    )
    if match:
        status = match.group('status').lower()
        if status in ('done', 'complete', 'completed'):
            status = 'DONE'
        elif status == 'in progress':
            status = 'IN_PROGRESS'
        else:
            status = 'REVIEW'
        return AIProposedAction.Action.UPDATE_TASK_STATUS, {
            'task_key': match.group('key'),
            'status': status,
        }

    return None


def _proposal_from_command(question, user):
    parsed = _parse_command(question)
    if parsed is None:
        return None, None, None
    action, raw = parsed
    try:
        if action == AIProposedAction.Action.CREATE_TASK:
            project = _find_project(user, raw.get('project_name'))
            if project is None:
                return action, None, f'I could not find a project named "{raw.get("project_name")}".'
            payload = {'project_id': project.pk, 'title': raw['title']}
        elif action == AIProposedAction.Action.UPDATE_TASK_STATUS:
            task = _find_task(user, raw.get('task_key'))
            if task is None:
                return action, None, f'I could not find task "{raw.get("task_key")}".'
            payload = {'task_id': task.pk, 'status': raw['status']}
        else:
            payload = {'title': raw['title']}
        proposal = create_proposal(user, action, payload)
        return action, proposal, None
    except PermissionDenied as exc:
        return action, None, f'I cannot do that: {exc.detail}'
    except ValidationError as exc:
        detail = exc.detail
        message = detail[0] if isinstance(detail, list) else str(detail)
        return action, None, f'I cannot do that: {message}'


def ask_workspace(question, user):
    """Answer a workspace question from real data, or propose a write action."""
    question = str(question or '').strip()
    if not question:
        raise ValidationError('Ask a question.')
    if len(question) > MAX_QUESTION_LENGTH:
        raise ValidationError(f'Keep the question under {MAX_QUESTION_LENGTH} characters.')

    started = time.time()
    action, proposal, command_error = _proposal_from_command(question, user)
    if action is not None:
        if proposal is not None:
            answer = (
                f'{proposal.summary} This changes data, so it is waiting for your '
                'confirmation. Confirm it to run the action.'
            )
        else:
            answer = command_error or 'I could not prepare that action.'
        AIRequestLog.objects.create(
            user=user,
            request_type='QA',
            input_text=question[:1000],
            output_text=answer,
            status='SUCCESS',
            tokens_used=0,
            processing_time_ms=int((time.time() - started) * 1000),
        )
        return {
            'answer': answer,
            'sources': [],
            'proposed_action': proposal,
            'used_ai': False,
        }

    context = _collect_context(question, user)
    answer, tokens, status = _ai_answer(question, context)
    used_ai = bool(answer)
    if not answer:
        answer = _fallback_answer(context, question)
    elapsed_ms = int((time.time() - started) * 1000)
    AIRequestLog.objects.create(
        user=user,
        request_type='QA',
        input_text=question[:1000],
        output_text=answer[:4000],
        status=status,
        tokens_used=tokens,
        processing_time_ms=elapsed_ms,
    )
    return {
        'answer': answer,
        'sources': context['sources'],
        'proposed_action': None,
        'used_ai': used_ai,
    }
