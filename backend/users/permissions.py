"""Server-side role policy for the API.

The frontend hides some actions by role, but the API is the authority: these
helpers decide what a role may write, independently of the UI.
"""
from rest_framework.exceptions import PermissionDenied

from .utils import user_has_role, user_role_in

ADMIN = 'ADMIN'
MANAGER = 'MANAGER'
MEMBER = 'MEMBER'
EMPLOYEE = 'EMPLOYEE'
GUEST = 'GUEST'

# Everyone who does project work may start a new project; guests stay read-only.
PROJECT_CREATOR_ROLES = (ADMIN, MANAGER, MEMBER, EMPLOYEE)
# Anyone who works inside a project may edit it; guests are read-only.
PROJECT_EDITOR_ROLES = (ADMIN, MANAGER, MEMBER, EMPLOYEE)
# Guests are read-only everywhere; employees may work on their own projects.
TASK_WRITER_ROLES = (ADMIN, MANAGER, MEMBER, EMPLOYEE)


def is_admin(user):
    """Admins and superusers may manage other accounts."""
    return bool(
        getattr(user, 'is_superuser', False)
        or (getattr(user, 'is_authenticated', False) and user_has_role(user, ADMIN))
    )


def is_guest(user):
    return user_role_in(user, (GUEST,))


def is_project_creator(user):
    return bool(getattr(user, 'is_superuser', False) or user_role_in(user, PROJECT_CREATOR_ROLES))


def require_project_creator(user):
    if not is_project_creator(user):
        raise PermissionDenied('Your role cannot create projects.')


def require_project_editor(user):
    if not (getattr(user, 'is_superuser', False) or user_role_in(user, PROJECT_EDITOR_ROLES)):
        raise PermissionDenied('Your role cannot edit projects.')


def require_task_writer(user):
    if not (getattr(user, 'is_superuser', False) or user_role_in(user, TASK_WRITER_ROLES)):
        raise PermissionDenied('Your role cannot create or edit tasks.')
