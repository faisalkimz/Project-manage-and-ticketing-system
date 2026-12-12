"""Who a knowledge item may be shared with, and what it may be attached to.

Documents, wiki pages and folders carry free-form permission fields and a
project or generic target, all writable from the API. Those ids come from the
client, so they are checked here against the caller's company and project
membership instead of being trusted.
"""
from django.db.models import Q
from rest_framework.exceptions import PermissionDenied


def shareable_users(user):
    """Accounts the caller may grant access to: their own company's people."""
    from users.models import User

    qs = User.objects.filter(is_active=True)
    if user.is_superuser:
        return qs
    if user.enterprise_id:
        return qs.filter(enterprise_id=user.enterprise_id)
    return qs.filter(Q(id=user.id) | Q(teams__in=user.teams.all())).distinct()


def assert_users_shareable(user, users, label='item'):
    """Reject a permission list that names someone outside the caller's company."""
    targets = {target.pk for target in (users or [])}
    if not targets:
        return
    allowed = set(
        shareable_users(user).filter(pk__in=targets).values_list('id', flat=True)
    )
    if targets - allowed:
        raise PermissionDenied(
            f'You can only share this {label} with people in your company.'
        )


def assert_project_visible(user, project):
    """A knowledge item may only be filed under a project the caller can open."""
    from projects.access import can_access_project

    if project is not None and not can_access_project(user, project):
        raise PermissionDenied('You do not have access to that project.')


def visible_documents(user):
    """Documents this user may see.

    A document's own sharing fields (``is_public``, ``uploaded_by``,
    ``allowed_users``) are not enough on their own: a document that is
    marked public but attached to a project the user cannot open must stay
    hidden. So a public document is only visible when it is not attached to
    a project, task, sprint, milestone or release the user cannot see.
    """
    from django.db.models import Q
    from projects.access import projects_for
    from projects.models import Milestone, Project, Release, Sprint, Task
    from .models import Document

    accessible_projects = projects_for(user)
    visible = Q(uploaded_by=user) | Q(allowed_users=user)

    public = Q(is_public=True)
    for model_name, queryset in (
        ('project', Project.objects.exclude(id__in=accessible_projects)),
        ('task', Task.objects.exclude(project__in=accessible_projects)),
        ('sprint', Sprint.objects.exclude(project__in=accessible_projects)),
        ('milestone', Milestone.objects.exclude(project__in=accessible_projects)),
        ('release', Release.objects.exclude(project__in=accessible_projects)),
    ):
        public = public & ~Q(content_type__model=model_name, object_id__in=queryset.values('id'))

    visible |= public
    return Document.objects.filter(visible).distinct()
