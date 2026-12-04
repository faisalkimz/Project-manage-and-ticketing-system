"""Project visibility rules shared by project and task endpoints.

Visibility is enforced server-side so hiding a project in the UI is not the
only thing keeping it private:

* PRIVATE      the creator and the explicit project members
* TEAM_ONLY    the creator, the members, and the owning team
* PUBLIC       the owning team's company (or any signed-in user when the
               project has no company)
"""
from django.db.models import Q

from .models import Project


def projects_for(user):
    """Return the projects the given user is allowed to read."""
    if user.is_superuser:
        return Project.objects.all()

    scope = Q(created_by=user) | Q(members=user)
    scope |= Q(visibility=Project.Visibility.TEAM_ONLY) & (
        Q(team__members=user) | Q(team__lead=user)
    )
    if user.enterprise_id:
        scope |= Q(
            visibility=Project.Visibility.PUBLIC,
            team__enterprise_id=user.enterprise_id,
        )
    scope |= Q(visibility=Project.Visibility.PUBLIC, team__isnull=True)
    return Project.objects.filter(scope).distinct()


def can_access_project(user, project):
    return project is not None and projects_for(user).filter(pk=project.pk).exists()


def scoped_to_visible_projects(queryset, user, field='project', project_id=None):
    """Restrict a related queryset to projects the user can see.

    `field` is the path from the model to its project (for checklists that is
    'task__project'). Passing `project_id` narrows to one project.
    """
    scoped = queryset.filter(**{f'{field}__in': projects_for(user)})
    if project_id:
        scoped = scoped.filter(**{f'{field}_id': project_id})
    return scoped
