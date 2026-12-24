import json

from rest_framework import viewsets
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.decorators import action
from django.db.models import Q, F
from django.utils import timezone
from django.utils.dateparse import parse_date
from knowledge.access import visible_documents, visible_wiki_pages
from projects.access import projects_for
from projects.models import Task
from tickets.access import tickets_for
from knowledge.models import Document, WikiPage
from users.models import User

TEXT_OPS = {'contains', 'not_contains', 'equals', 'not_equals', 'starts_with', 'is_empty', 'is_not_empty'}
ENUM_OPS = {'equals', 'not_equals', 'is_empty', 'is_not_empty'}
NUM_OPS = {'equals', 'not_equals', 'gt', 'gte', 'lt', 'lte', 'is_empty', 'is_not_empty'}
DATE_OPS = {'before', 'after', 'on', 'is_empty', 'is_not_empty'}
NO_VALUE_OPS = {'is_empty', 'is_not_empty', 'overdue'}

# field -> (value kind, model lookup)
TASK_FIELDS = {
    'title': ('text', 'title'),
    'description': ('text', 'description'),
    'key': ('text', 'key'),
    'status': ('enum', 'status'),
    'priority': ('enum', 'priority'),
    'issue_type': ('enum', 'issue_type'),
    'assigned_to': ('assignee', 'assigned_to_id'),
    'due_date': ('date', 'due_date'),
    'created_at': ('date', 'created_at'),
    'updated_at': ('date', 'updated_at'),
    'story_points': ('number', 'story_points'),
    'estimated_hours': ('number', 'estimated_hours'),
}
PROJECT_FIELDS = {
    'name': ('text', 'name'),
    'description': ('text', 'description'),
    'key': ('text', 'key'),
    'status': ('enum', 'status'),
    'health_status': ('enum', 'health_status'),
    'visibility': ('enum', 'visibility'),
}
TICKET_FIELDS = {
    'title': ('text', 'title'),
    'description': ('text', 'description'),
    'ticket_number': ('text', 'ticket_number'),
    'status': ('enum', 'status'),
    'priority': ('enum', 'priority'),
    'category': ('enum', 'category'),
}
FIELD_MAPS = {'tasks': TASK_FIELDS, 'projects': PROJECT_FIELDS, 'tickets': TICKET_FIELDS}


def _allowed_ops(kind, field):
    value_kind, _ = FIELD_MAPS[kind][field]
    if value_kind == 'text':
        return TEXT_OPS
    if value_kind == 'enum':
        return ENUM_OPS
    if value_kind == 'number':
        return NUM_OPS
    if value_kind == 'assignee':
        return {'equals', 'not_equals', 'is_empty', 'is_not_empty'}
    ops = set(DATE_OPS)
    if field == 'due_date':
        ops.add('overdue')
    return ops


def _parse_conditions(request):
    raw = request.query_params.get('conditions')
    match = 'any' if request.query_params.get('match') == 'any' else 'all'
    if not raw:
        return [], match
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        raise ValueError('conditions must be a JSON list.')
    if not isinstance(data, list):
        raise ValueError('conditions must be a JSON list.')
    conditions = []
    for index, row in enumerate(data):
        if not isinstance(row, dict):
            raise ValueError(f'Condition {index + 1} must be an object.')
        field = str(row.get('field', '')).strip()
        operator = str(row.get('operator', '')).strip()
        value = row.get('value')
        if not field or not operator:
            raise ValueError(f'Condition {index + 1} needs a field and an operator.')
        conditions.append({
            'field': field, 'operator': operator,
            'value': '' if value is None else value,
        })
    return conditions, match


def _validate_conditions(conditions, kinds):
    for index, condition in enumerate(conditions):
        field = condition['field']
        operator = condition['operator']
        valid = any(
            field in FIELD_MAPS[kind] and operator in _allowed_ops(kind, field)
            for kind in kinds
        )
        if not valid:
            raise ValueError(
                f'Condition {index + 1}: "{field}" does not support "{operator}".'
            )
        if operator not in NO_VALUE_OPS and str(condition['value']).strip() == '':
            raise ValueError(f'Condition {index + 1} needs a value.')


def _condition_q(condition, kind, user):
    field = condition['field']
    operator = condition['operator']
    value = condition['value']
    if field not in FIELD_MAPS[kind] or operator not in _allowed_ops(kind, field):
        return None
    value_kind, lookup = FIELD_MAPS[kind][field]

    if value_kind == 'assignee':
        if operator == 'is_empty':
            return Q(**{f'{lookup}__isnull': True})
        if operator == 'is_not_empty':
            return Q(**{f'{lookup}__isnull': False})
        text = str(value).strip().lower()
        if text == 'unassigned':
            target = None
        elif text == 'me':
            target = user.id
        else:
            try:
                target = int(text)
            except ValueError:
                raise ValueError(f'"{field}" needs a user id, "me" or "unassigned".')
        query = Q(**{lookup: target})
        return ~query if operator == 'not_equals' else query

    if value_kind == 'number':
        if operator == 'is_empty':
            return Q(**{f'{lookup}__isnull': True})
        if operator == 'is_not_empty':
            return Q(**{f'{lookup}__isnull': False})
        try:
            number = float(value)
        except (TypeError, ValueError):
            raise ValueError(f'"{field}" needs a number.')
        lookups = {
            'equals': 'exact', 'not_equals': 'exact', 'gt': 'gt',
            'gte': 'gte', 'lt': 'lt', 'lte': 'lte',
        }
        query = Q(**{f'{lookup}__{lookups[operator]}': number})
        return ~query if operator == 'not_equals' else query

    if value_kind == 'date':
        if operator == 'is_empty':
            return Q(**{f'{lookup}__isnull': True})
        if operator == 'is_not_empty':
            return Q(**{f'{lookup}__isnull': False})
        if operator == 'overdue':
            done = Q(status='DONE') | Q(
                project__custom_statuses__category='DONE',
                project__custom_statuses__name=F('status'),
            )
            return Q(**{f'{lookup}__lt': timezone.now()}) & ~done
        day = parse_date(str(value).strip())
        if day is None:
            raise ValueError(f'"{field}" needs a date such as 2026-12-31.')
        lookups = {'before': 'date__lt', 'after': 'date__gt', 'on': 'date'}
        return Q(**{f'{lookup}__{lookups[operator]}': day})

    # text or enum
    if operator == 'is_empty':
        return Q(**{f'{lookup}__isnull': True}) | Q(**{lookup: ''})
    if operator == 'is_not_empty':
        return ~Q(**{f'{lookup}__isnull': True}) & ~Q(**{lookup: ''})
    text = str(value)
    if operator == 'contains':
        return Q(**{f'{lookup}__icontains': text})
    if operator == 'not_contains':
        return ~Q(**{f'{lookup}__icontains': text})
    if operator == 'starts_with':
        return Q(**{f'{lookup}__istartswith': text})
    if operator == 'not_equals':
        return ~Q(**{lookup: text})
    return Q(**{lookup: text})


def _apply_conditions(queryset, kind, conditions, match, user):
    if not conditions:
        return queryset
    queries = []
    for condition in conditions:
        query = _condition_q(condition, kind, user)
        if query is not None:
            queries.append(query)
    if not queries:
        return queryset
    combined = queries[0]
    for query in queries[1:]:
        combined = (combined | query) if match == 'any' else (combined & query)
    return queryset.filter(combined).distinct()


class SearchViewSet(viewsets.ViewSet):
    permission_classes = [IsAuthenticated]

    @staticmethod
    def _parse_nl_intent(query):
        """Extract semantic / natural-language filter hints from free-text queries."""
        q_lower = query.lower()
        intent = {'priority': None, 'status': None, 'issue_type': None, 'overdue': False, 'mine': False, 'keywords': []}
        priority_map = {'critical': 'CRITICAL', 'urgent': 'CRITICAL', 'blocker': 'CRITICAL', 'high': 'HIGH', 'medium': 'MEDIUM', 'low': 'LOW'}
        status_map = {'todo': 'TODO', 'open': 'TODO', 'in progress': 'IN_PROGRESS', 'review': 'REVIEW', 'done': 'DONE', 'completed': 'DONE', 'closed': 'CLOSED'}
        type_map = {'epic': 'EPIC', 'story': 'STORY', 'bug': 'BUG', 'subtask': 'SUBTASK'}
        stop_words = {'my', 'me', 'the', 'a', 'an', 'in', 'on', 'for', 'with', 'to', 'of', 'tasks', 'task', 'tickets', 'ticket', 'issues', 'issue', 'priority', 'assigned', 'show', 'find', 'all'}

        for kw, val in priority_map.items():
            if kw in q_lower:
                intent['priority'] = val
        for kw, val in status_map.items():
            if kw in q_lower:
                intent['status'] = val
        for kw, val in type_map.items():
            if kw in q_lower:
                intent['issue_type'] = val
        if 'overdue' in q_lower or 'late' in q_lower:
            intent['overdue'] = True
        if 'my ' in q_lower or 'assigned to me' in q_lower or q_lower.strip() == 'mine':
            intent['mine'] = True

        tokens = [t for t in q_lower.split() if t not in stop_words and t not in priority_map and t not in type_map and t not in ('overdue', 'late', 'mine', 'done', 'open', 'closed', 'todo')]
        intent['keywords'] = tokens
        return intent

    @action(detail=False, methods=['get'])
    def search(self, request):
        """Global & project-scoped search with filters and multi-tenant isolation."""
        query = request.query_params.get('q', '').strip()
        search_type = request.query_params.get('type', 'all')
        project_id = request.query_params.get('project_id')
        if project_id:
            try:
                project_id = int(project_id)
            except (TypeError, ValueError):
                return Response({'detail': 'project_id must be an integer.'}, status=400)

        try:
            conditions, match = _parse_conditions(request)
        except ValueError as error:
            return Response({'detail': str(error)}, status=400)

        if not query and not conditions:
            return Response([])

        if search_type in ('tasks', 'projects', 'tickets'):
            target_kinds = [search_type]
        else:
            target_kinds = ['tasks', 'projects', 'tickets']
        try:
            _validate_conditions(conditions, target_kinds)
        except ValueError as error:
            return Response({'detail': str(error)}, status=400)

        results = []
        user = request.user
        intent = self._parse_nl_intent(query)

        # Scoped Projects: the same visibility rule the project list uses, so a
        # colleague's PRIVATE project never appears in search results.
        accessible_projects = projects_for(user)

        if project_id:
            accessible_projects = accessible_projects.filter(id=project_id)

        # Search Projects (skip if scoped to single project unless explicitly requested)
        if search_type in ['all', 'projects'] and not project_id:
            projects = accessible_projects
            if query:
                projects = projects.filter(
                    Q(name__icontains=query) | Q(description__icontains=query) | Q(key__icontains=query)
                )
            projects = _apply_conditions(projects, 'projects', conditions, match, user)
            for p in projects.distinct()[:10]:
                results.append({
                    'type': 'PROJECT',
                    'id': p.id,
                    'key': p.key,
                    'title': p.name,
                    'preview': p.description[:100] if p.description else f"{p.status} • {p.members.count()} members",
                    'url': f'/projects/{p.id}'
                })

        # Search Tasks (supports project_id + semantic NL filters)
        if search_type in ['all', 'tasks']:
            task_qs = Task.objects.filter(project__in=accessible_projects)
            if project_id:
                task_qs = task_qs.filter(project_id=project_id)
            if query:
                if intent['priority']:
                    task_qs = task_qs.filter(priority=intent['priority'])
                if intent['status'] and intent['status'] in ('TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'):
                    task_qs = task_qs.filter(status=intent['status'])
                if intent['issue_type']:
                    task_qs = task_qs.filter(issue_type=intent['issue_type'])
                if intent['overdue']:
                    task_qs = task_qs.filter(due_date__lt=timezone.now()).exclude(
                        Q(status='DONE') | Q(
                            project__custom_statuses__category='DONE',
                            project__custom_statuses__name=F('status'),
                        )
                    )
                if intent['mine']:
                    task_qs = task_qs.filter(assigned_to=user)

                has_nl_filter = any([intent['priority'], intent['status'], intent['issue_type'], intent['overdue'], intent['mine']])
                if intent['keywords']:
                    kw_q = Q()
                    for kw in intent['keywords']:
                        kw_q &= (
                            Q(title__icontains=kw) | Q(description__icontains=kw)
                            | Q(key__icontains=kw)
                        )
                    task_qs = task_qs.filter(kw_q)
                elif not has_nl_filter:
                    task_qs = task_qs.filter(
                        Q(title__icontains=query) | Q(description__icontains=query)
                        | Q(key__icontains=query)
                    )
            task_qs = _apply_conditions(task_qs, 'tasks', conditions, match, user)

            for t in task_qs.distinct()[:15]:
                results.append({
                    'type': 'TASK',
                    'id': t.id,
                    'key': t.key,
                    'title': t.title,
                    'preview': f"{t.key or t.project.name} • {t.project.name} • {t.status} • {t.priority}",
                    'url': f'/projects/{t.project.id}/tasks/{t.key or t.id}'
                })

        # Search Tickets
        if search_type in ['all', 'tickets']:
            tickets_qs = tickets_for(user)
            if query:
                tickets_qs = tickets_qs.filter(
                    Q(title__icontains=query) | Q(description__icontains=query) | Q(ticket_number__icontains=query)
                )
            tickets_qs = _apply_conditions(tickets_qs, 'tickets', conditions, match, user)

            for t in tickets_qs.distinct()[:10]:
                results.append({
                    'type': 'TICKET',
                    'id': t.id,
                    'title': f"#{t.ticket_number or t.id}: {t.title}",
                    'preview': f"{t.status} • {t.priority}",
                    'url': f'/tickets/{t.id}'
                })

        # Search Users / Team
        if search_type in ['all', 'users'] and query:
            if user.is_superuser:
                users_qs = User.objects.all()
            elif getattr(user, 'enterprise', None):
                users_qs = User.objects.filter(enterprise=user.enterprise)
            else:
                users_qs = User.objects.filter(Q(id=user.id) | Q(teams__in=user.teams.all())).distinct()

            users = users_qs.filter(
                Q(username__icontains=query) | Q(email__icontains=query) | Q(first_name__icontains=query) | Q(last_name__icontains=query)
            )[:10]

            for u in users:
                results.append({
                    'type': 'USER',
                    'id': str(u.id),
                    'title': u.get_full_name() or u.username,
                    'preview': f"{u.email} • {u.role}",
                    'url': f'/team'
                })

        # Search Knowledge Base & Wiki
        if search_type in ['all', 'knowledge', 'wiki'] and query:
            docs = visible_documents(user).filter(
                Q(title__icontains=query) | Q(description__icontains=query)
            ).distinct()[:10]

            for d in docs:
                results.append({
                    'type': 'DOCUMENT',
                    'id': d.id,
                    'title': d.title,
                    'preview': f"Document • {d.category or 'General'}",
                    'url': '/knowledge'
                })

            wiki_pages = visible_wiki_pages(user).filter(
                Q(title__icontains=query) | Q(content__icontains=query)
            ).distinct()[:10]

            for w in wiki_pages:
                results.append({
                    'type': 'WIKI',
                    'id': w.id,
                    'title': w.title,
                    'preview': f"Wiki • {w.project.name if w.project else 'General'}",
                    'url': f'/knowledge?wiki={w.slug}'
                })

        return Response(results)
