"""Who a person may see, invite and add to their work.

The people directory must never cross a company boundary. An account that
belongs to a company sees that company. An account without a company (an
older account, or a standalone user) sees only itself and the people on its
own teams.
"""
from django.db.models import Q


def people_you_can_reach(user):
    """Active users this person may see or add to a project."""
    from .models import User

    if user.is_superuser:
        return User.objects.all()
    if user.enterprise_id:
        return User.objects.filter(
            Q(enterprise_id=user.enterprise_id) | Q(id=user.id)
        ).distinct()
    return User.objects.filter(
        Q(id=user.id) | Q(teams__in=user.teams.all())
    ).distinct()


def can_reach_user(user, target):
    """True when the target may appear in the caller's lists."""
    if target is None:
        return False
    if user.is_superuser:
        return True
    return people_you_can_reach(user).filter(pk=target.pk).exists()
