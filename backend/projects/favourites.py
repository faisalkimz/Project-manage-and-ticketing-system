from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from knowledge.access import visible_wiki_pages

from .access import projects_for
from .models import Task


def _project_row(project):
    return {
        'id': project.id,
        'name': project.name,
        'key': project.key,
        'status': project.status,
        'health_status': project.health_status,
        'background_color': project.background_color,
    }


def _task_row(task):
    return {
        'id': task.id,
        'key': task.key,
        'title': task.title,
        'status': task.status,
        'priority': task.priority,
        'due_date': task.due_date,
        'project': {
            'id': task.project_id,
            'name': task.project.name,
            'key': task.project.key,
        },
    }


def _wiki_row(page):
    project = page.project
    return {
        'id': page.id,
        'title': page.title,
        'slug': page.slug,
        'updated_at': page.updated_at,
        'project': (
            {'id': project.id, 'name': project.name} if project else None
        ),
    }


class FavouritesView(APIView):
    """Starred and watched work the caller can still open."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        projects = projects_for(user).filter(
            is_archived=False, is_template=False,
        )
        starred = projects.filter(starred_by=user).order_by('name')
        watched = projects.filter(watchers=user).order_by('name')
        tasks = Task.objects.filter(
            watchers=user,
            is_archived=False,
            project__in=projects,
        ).select_related('project').order_by('title')
        pages = visible_wiki_pages(user).filter(
            is_pinned=True,
        ).select_related('project').order_by('-updated_at')

        return Response({
            'starred_projects': [_project_row(item) for item in starred],
            'watched_projects': [_project_row(item) for item in watched],
            'watched_tasks': [_task_row(item) for item in tasks],
            'pinned_wiki_pages': [_wiki_row(item) for item in pages],
        })
