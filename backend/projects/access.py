"""Project visibility rules shared by project and task endpoints.

Visibility is enforced server-side so hiding a project in the UI is not the
only thing keeping it private:

* PRIVATE      the creator and the explicit project members
* TEAM_ONLY    the creator, the members, and the owning team
* PUBLIC       the owning team's company, or the people the creator can
               reach when the project has no team
"""
from django.db.models import Q

from users.permissions import TASK_WRITER_ROLES, is_guest
from users.utils import user_has_role, user_role_in

from .models import Portfolio, Program, Project, ProjectMember

# What a project role may do. A bigger role may do what a smaller one may.
MANAGER_ROLES = (ProjectMember.Role.ADMIN, ProjectMember.Role.MANAGER)
WRITER_ROLES = MANAGER_ROLES + (ProjectMember.Role.MEMBER,)


def projects_for(user):
    """Return the projects the given user is allowed to read."""
    if user.is_superuser:
        return Project.objects.all()

    if is_guest(user):
        # A guest only sees the projects shared with them, never company-wide
        # public or team projects.
        return Project.objects.filter(
            Q(members=user) | Q(created_by=user)
        ).distinct()

    from users.directory import people_you_can_reach

    scope = Q(created_by=user) | Q(members=user)
    scope |= Q(visibility=Project.Visibility.TEAM_ONLY) & (
        Q(team__members=user) | Q(team__lead=user)
    )
    if user.enterprise_id:
        scope |= Q(
            visibility=Project.Visibility.PUBLIC,
            team__enterprise_id=user.enterprise_id,
        )
    # A public project with no team is not public to the world: it belongs to
    # the workspace of the person who created it.
    scope |= Q(
        visibility=Project.Visibility.PUBLIC,
        team__isnull=True,
        created_by__in=people_you_can_reach(user).values('pk'),
    )
    return Project.objects.filter(scope).distinct()


def can_access_project(user, project):
    return project is not None and projects_for(user).filter(pk=project.pk).exists()


def deleted_projects_for(user):
    """Deleted projects the caller may see in the restore list."""
    qs = Project.all_objects.filter(deleted_at__isnull=False)
    if user.is_superuser:
        return qs
    scope = Q(created_by=user)
    if user.enterprise_id:
        scope |= Q(team__enterprise_id=user.enterprise_id)
        scope |= Q(
            team__isnull=True, created_by__enterprise_id=user.enterprise_id,
        )
    else:
        scope |= Q(
            team__isnull=True, created_by__enterprise_id__isnull=True,
        )
    return qs.filter(scope)


def can_delete_task(user, task):
    """A task may be deleted by a project manager or admin, or by its assignee.

    A plan member who is not assigned to the task may edit it, but may not
    delete it. The project writer check still applies on top of this rule.
    """
    if user.is_superuser:
        return True
    if project_role(user, task.project) in MANAGER_ROLES:
        return True
    user_id = getattr(user, 'id', None)
    if task.assigned_to_id == user_id:
        return True
    return task.assignees.filter(pk=user_id).exists()


def can_restore_task(user, task):
    """A task can be restored by whoever may write it and delete it."""
    if not (getattr(user, 'is_superuser', False) or user_role_in(user, TASK_WRITER_ROLES)):
        return False
    return can_write_project_tasks(user, task.project) and can_delete_task(user, task)


def can_restore_project_content(user, project):
    """A deleted project item follows the same rule as deleting it."""
    if user.is_superuser:
        return True
    return (
        user_role_in(user, TASK_WRITER_ROLES)
        and can_write_project_tasks(user, project)
    )


def can_restore_project(user, project):
    """Only a company admin or manager, or the creator, may restore a project."""
    if user.is_superuser:
        return True
    if project.created_by_id == getattr(user, 'id', None):
        return True
    return user_role_in(user, ('ADMIN', 'MANAGER'))


def project_role(user, project):
    """The caller's role in a project, or None when they have no role.

    The creator is an admin. A person on the member list without a role row is
    a MEMBER, because they joined before roles existed.
    """
    if project is None:
        return None
    if getattr(user, 'is_superuser', False):
        return ProjectMember.Role.ADMIN
    if project.created_by_id == getattr(user, 'id', None):
        return ProjectMember.Role.ADMIN
    membership = ProjectMember.objects.filter(project=project, user=user).first()
    if membership is not None:
        return membership.role
    if project.members.filter(pk=getattr(user, 'id', None)).exists():
        return ProjectMember.Role.MEMBER
    return None


def can_manage_project_members(user, project):
    """Only a project admin or manager may change the member list."""
    if is_guest(user):
        return False
    return project_role(user, project) in MANAGER_ROLES


def can_write_project_tasks(user, project):
    """A project viewer is read-only; every other role may write tasks."""
    if is_guest(user):
        return False
    return project_role(user, project) in WRITER_ROLES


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
