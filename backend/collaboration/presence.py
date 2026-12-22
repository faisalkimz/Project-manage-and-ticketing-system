"""Presence and typing state for signed-in workspace members.

Presence rows are scoped to the caller's company. A user in company A never
sees the online state, page or typing context of a user in company B.
"""

from datetime import timedelta

from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from .models import UserPresence

ONLINE_WINDOW_SECONDS = 60
VISIBLE_WINDOW_SECONDS = 300
TYPING_WINDOW_SECONDS = 6
ALLOWED_CONTEXT_TYPES = ('team', 'project', 'ticket', 'task', 'dm', 'wiki')


def _integer(value, field):
    try:
        return int(value)
    except (TypeError, ValueError):
        raise ValidationError(f'{field} must be an integer.')


def _visible_users(user):
    """Users whose presence this caller may see."""
    from users.models import User

    if user.is_superuser:
        return User.objects.filter(is_active=True)
    if getattr(user, 'enterprise_id', None) is None:
        return User.objects.filter(pk=user.pk)
    return User.objects.filter(enterprise_id=user.enterprise_id, is_active=True)


def validate_context(user, context_type='', context_id=None):
    """Check that the context exists and that the caller may use it.

    The context is the room or record where the user is active, for example a
    project chat or a ticket. It prevents a user from posting typing state for
    a record in another company.
    """
    context_type = (context_type or '').strip().lower()
    if not context_type:
        return '', None
    if context_type not in ALLOWED_CONTEXT_TYPES:
        raise ValidationError('Unknown presence context type.')
    if context_id in (None, ''):
        raise ValidationError('context_id is required.')
    context_id = _integer(context_id, 'context_id')

    if context_type == 'team':
        if context_id != 1:
            raise ValidationError('Unknown team chat.')
        return context_type, context_id

    from projects.access import projects_for
    from projects.models import Task
    from tickets.access import tickets_for

    if context_type == 'project':
        if not projects_for(user).filter(pk=context_id).exists():
            raise PermissionDenied('You do not have access to that project.')
        return context_type, context_id

    if context_type == 'ticket':
        if not tickets_for(user).filter(pk=context_id).exists():
            raise PermissionDenied('You do not have access to that ticket.')
        return context_type, context_id

    if context_type == 'task':
        if not Task.objects.filter(
            pk=context_id, project__in=projects_for(user)
        ).exists():
            raise PermissionDenied('You do not have access to that task.')
        return context_type, context_id

    if context_type == 'wiki':
        from knowledge.access import visible_wiki_pages

        if not visible_wiki_pages(user).filter(pk=context_id).exists():
            raise PermissionDenied('You do not have access to that wiki page.')
        return context_type, context_id

    # Direct message typing context. The target must be a different active
    # user in the same company.
    from users.models import User

    target = User.objects.filter(pk=context_id, is_active=True).first()
    if target is None or target.id == user.id:
        raise ValidationError('Unknown direct message recipient.')
    if not user.is_superuser:
        if user.enterprise_id is None or target.enterprise_id != user.enterprise_id:
            raise PermissionDenied('You cannot message users outside your company.')
    return context_type, context_id


def _reset_if_context_changed(row, context_type, context_id):
    if (row.context_type or '') != context_type or row.context_id != context_id:
        row.typing_until = None


def touch_presence(user, current_page='', context_type='', context_id=None):
    """Record a heartbeat and update the user's current page and context."""
    context_type, context_id = validate_context(user, context_type, context_id)
    now = timezone.now()
    page = (current_page or '').strip()[:200]

    row, _ = UserPresence.objects.get_or_create(user=user)
    # A page-level heartbeat has no room context. Keep a live typing context
    # until it expires, so a heartbeat does not erase a room typing indicator.
    keep_typing_context = (
        not context_type
        and row.context_type
        and row.typing_until
        and row.typing_until > now
    )
    if not keep_typing_context:
        _reset_if_context_changed(row, context_type, context_id)
        row.context_type = context_type
        row.context_id = context_id
    row.last_seen = now
    row.current_page = page
    row.save(update_fields=[
        'last_seen', 'current_page', 'context_type', 'context_id', 'typing_until',
    ])
    return row


def set_typing(user, context_type, context_id, typing=True):
    """Start or stop a typing state. A typing state expires on its own."""
    context_type, context_id = validate_context(user, context_type, context_id)
    if not context_type:
        raise ValidationError('A context is required for typing.')
    if isinstance(typing, str):
        typing = typing.strip().lower() not in ('false', '0', 'no', 'off')
    now = timezone.now()

    row, _ = UserPresence.objects.get_or_create(user=user)
    _reset_if_context_changed(row, context_type, context_id)
    row.last_seen = now
    row.context_type = context_type
    row.context_id = context_id
    row.typing_until = (
        now + timedelta(seconds=TYPING_WINDOW_SECONDS) if typing else None
    )
    row.save(update_fields=[
        'last_seen', 'context_type', 'context_id', 'typing_until',
    ])
    return row


def _serialize(row, now):
    user = row.user
    full_name = (user.get_full_name() or '').strip() or user.username
    typing = bool(row.typing_until and row.typing_until > now)
    return {
        'id': user.id,
        'username': user.username,
        'full_name': full_name,
        'role': getattr(user, 'role', ''),
        'current_page': row.current_page,
        'context_type': row.context_type,
        'context_id': row.context_id,
        'status': (
            'ONLINE'
            if row.last_seen >= now - timedelta(seconds=ONLINE_WINDOW_SECONDS)
            else 'AWAY'
        ),
        'last_seen': row.last_seen.isoformat(),
        'is_typing': typing,
        'typing_context_type': row.context_type if typing else '',
        'typing_context_id': row.context_id if typing else None,
    }


def presence_snapshot(user):
    """Return visible users seen in the last five minutes, newest first."""
    now = timezone.now()
    cutoff = now - timedelta(seconds=VISIBLE_WINDOW_SECONDS)
    rows = (
        UserPresence.objects.filter(
            user__in=_visible_users(user), last_seen__gte=cutoff,
        )
        .select_related('user')
        .order_by('-last_seen')
    )
    users = [_serialize(row, now) for row in rows]
    return {
        'users': users,
        'online_count': sum(1 for row in users if row['status'] == 'ONLINE'),
    }
