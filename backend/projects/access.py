"""Project visibility rules shared by project and task endpoints.

Visibility is enforced server-side so hiding a project in the UI is not the
only thing keeping it private:

* PRIVATE      the creator and the explicit project members
* TEAM_ONLY    the creator, the members, and the owning team
* PUBLIC       the owning team's company (or any signed-in user when the
               project has no company)
"""
from django.db.models import Q

from users.utils import user_has_role

from .models import Portfolio, Program, Project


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


def enterprise_visible(queryset, user):
    """Shared (null-enterprise) rows plus the caller's own company's rows."""
    if user.is_superuser:
        return queryset
    if user.enterprise_id:
        return queryset.filter(
            Q(enterprise__isnull=True) | Q(enterprise_id=user.enterprise_id)
        )
    return queryset.filter(enterprise__isnull=True)


def can_use_tenant_row(user, obj):
    """Shared rows are usable by everyone; company rows only by that company."""
    if user.is_superuser:
        return True
    return obj.enterprise_id is None or (
        user.enterprise_id is not None and obj.enterprise_id == user.enterprise_id
    )


def portfolios_for(user):
    """Portfolios a user may read, or link one of their projects into."""
    if user.is_superuser:
        return Portfolio.objects.all()
    if user_has_role(user, 'ADMIN') and user.enterprise_id:
        return Portfolio.objects.filter(owner__enterprise_id=user.enterprise_id)
    return Portfolio.objects.filter(owner=user)


def programs_for(user):
    """Programs a user may read, or place one of their projects under."""
    if user.is_superuser:
        return Program.objects.all()
    if user_has_role(user, 'ADMIN') and user.enterprise_id:
        return Program.objects.filter(owner__enterprise_id=user.enterprise_id)
    return Program.objects.filter(owner=user)


def scoped_to_visible_projects(queryset, user, field='project', project_id=None):
    """Restrict a related queryset to projects the user can see.

    `field` is the path from the model to its project (for checklists that is
    'task__project'). Passing `project_id` narrows to one project.
    """
    scoped = queryset.filter(**{f'{field}__in': projects_for(user)})
    if project_id:
        scoped = scoped.filter(**{f'{field}_id': project_id})
    return scoped
