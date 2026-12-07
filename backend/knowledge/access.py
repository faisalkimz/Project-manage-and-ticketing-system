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
