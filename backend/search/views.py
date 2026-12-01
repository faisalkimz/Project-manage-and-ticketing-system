from rest_framework import viewsets
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.decorators import action
from django.db.models import Q
from django.utils import timezone
from projects.models import Project, Task
from tickets.models import Ticket
from knowledge.models import Document, WikiPage
from users.models import User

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
        """Global & project-scoped search with natural-language intent parsing and multi-tenant isolation."""
        query = request.query_params.get('q', '').strip()
        search_type = request.query_params.get('type', 'all')
        project_id = request.query_params.get('project_id')

        if not query:
            return Response([])

        results = []
        user = request.user
        intent = self._parse_nl_intent(query)

        # Scoped Projects
        if user.is_superuser:
            accessible_projects = Project.objects.all()
        elif getattr(user, 'enterprise', None):
            accessible_projects = Project.objects.filter(
                Q(team__enterprise=user.enterprise) | Q(members=user) | Q(created_by=user)
            ).distinct()
        else:
            accessible_projects = Project.objects.filter(
                Q(members=user) | Q(team__members=user) | Q(created_by=user)
            ).distinct()

        if project_id:
            accessible_projects = accessible_projects.filter(id=project_id)

        # Search Projects (skip if scoped to single project unless explicitly requested)
        if search_type in ['all', 'projects'] and not project_id:
            projects = accessible_projects.filter(
                Q(name__icontains=query) | Q(description__icontains=query) | Q(key__icontains=query)
            ).distinct()[:10]
            
            for p in projects:
                results.append({
                    'type': 'PROJECT',
                    'id': p.id,
                    'title': p.name,
                    'preview': p.description[:100] if p.description else f"{p.status} • {p.members.count()} members",
                    'url': f'/projects/{p.id}'
                })
        
        # Search Tasks (supports project_id + semantic NL filters)
        if search_type in ['all', 'tasks']:
            task_qs = Task.objects.filter(Q(project__in=accessible_projects) | Q(assigned_to=user))
            if project_id:
                task_qs = task_qs.filter(project_id=project_id)
            if intent['priority']:
                task_qs = task_qs.filter(priority=intent['priority'])
            if intent['status'] and intent['status'] in ('TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'):
                task_qs = task_qs.filter(status=intent['status'])
            if intent['issue_type']:
                task_qs = task_qs.filter(issue_type=intent['issue_type'])
            if intent['overdue']:
                task_qs = task_qs.filter(due_date__lt=timezone.now()).exclude(status='DONE')
            if intent['mine']:
                task_qs = task_qs.filter(assigned_to=user)

            has_nl_filter = any([intent['priority'], intent['status'], intent['issue_type'], intent['overdue'], intent['mine']])
            if intent['keywords']:
                kw_q = Q()
                for kw in intent['keywords']:
                    kw_q &= (Q(title__icontains=kw) | Q(description__icontains=kw))
                task_qs = task_qs.filter(kw_q)
            elif not has_nl_filter:
                task_qs = task_qs.filter(Q(title__icontains=query) | Q(description__icontains=query))

            for t in task_qs.distinct()[:15]:
                results.append({
                    'type': 'TASK',
                    'id': t.id,
                    'title': t.title,
                    'preview': f"{t.project.name} • {t.status} • {t.priority}",
                    'url': f'/projects/{t.project.id}?task={t.id}'
                })
                
        # Search Tickets
        if search_type in ['all', 'tickets']:
            if user.is_superuser:
                tickets_qs = Ticket.objects.all()
            elif getattr(user, 'enterprise', None):
                tickets_qs = Ticket.objects.filter(
                    Q(submitted_by__enterprise=user.enterprise) |
                    Q(assigned_to__enterprise=user.enterprise) |
                    Q(project_task__project__in=accessible_projects)
                ).distinct()
            else:
                tickets_qs = Ticket.objects.filter(
                    Q(submitted_by=user) | Q(assigned_to=user) | Q(project_task__project__in=accessible_projects)
                ).distinct()

            tickets = tickets_qs.filter(
                Q(title__icontains=query) | Q(description__icontains=query) | Q(ticket_number__icontains=query)
            ).distinct()[:10]
            
            for t in tickets:
                results.append({
                    'type': 'TICKET',
                    'id': t.id,
                    'title': f"#{t.ticket_number or t.id}: {t.title}",
                    'preview': f"{t.status} • {t.priority}",
                    'url': f'/tickets/{t.id}'
                })
                
        # Search Users / Team
        if search_type in ['all', 'users']:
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
        if search_type in ['all', 'knowledge', 'wiki']:
            docs = Document.objects.filter(
                (Q(title__icontains=query) | Q(description__icontains=query)) &
                (Q(is_public=True) | Q(uploaded_by=user) | Q(allowed_users=user))
            ).distinct()[:10]
            
            for d in docs:
                results.append({
                    'type': 'DOCUMENT',
                    'id': d.id,
                    'title': d.title,
                    'preview': f"Document • {d.category or 'General'}",
                    'url': '/knowledge'
                })
                
            wiki_pages = WikiPage.objects.filter(
                (Q(title__icontains=query) | Q(content__icontains=query)) &
                (Q(is_public=True) | Q(created_by=user) | Q(project__in=accessible_projects))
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
