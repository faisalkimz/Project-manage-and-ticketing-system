"""Ticket visibility helpers.

A ticket belongs to a company through the people who raised or handle it, and
to a project through an optional `project_task`. Everything that lists tickets
(including the reminders feed and comment/attachment scoping) uses this rule.
"""
from django.db.models import Q

from users.permissions import is_guest


def tickets_for(user, queryset=None):
    from .models import Ticket

    qs = queryset if queryset is not None else Ticket.objects.all()
    if user.is_superuser:
        return qs

    if is_guest(user):
        # A guest sees only their own tickets and tickets linked to projects
        # shared with them, never every ticket in the company.
        from projects.access import projects_for

        return qs.filter(
            Q(submitted_by=user) |
            Q(assigned_to=user) |
            Q(project_task__project__in=projects_for(user))
        ).distinct()

    if getattr(user, 'enterprise', None):
        return qs.filter(
            Q(submitted_by__enterprise=user.enterprise) |
            Q(assigned_to__enterprise=user.enterprise)
        ).distinct()

    from projects.access import projects_for

    return qs.filter(
        Q(submitted_by=user) |
        Q(assigned_to=user) |
        Q(project_task__project__in=projects_for(user))
    ).distinct()


def deleted_tickets_for(user):
    """Soft-deleted tickets the caller is allowed to see and restore."""
    from .models import Ticket

    return tickets_for(
        user, Ticket.all_objects.filter(deleted_at__isnull=False),
    )
