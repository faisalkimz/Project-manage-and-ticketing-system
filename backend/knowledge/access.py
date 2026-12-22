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
    from users.directory import people_you_can_reach

    return people_you_can_reach(user).filter(is_active=True)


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


def visible_wiki_pages(user, queryset=None):
    """Wiki pages this user may read.

    A page is readable when the user wrote it, it is shared with them, it
    belongs to a project they can open, or it is public inside their own
    company. A page marked public is not visible to another company, and an
    account with no company reads only its own pages, its shared pages and the
    pages of projects it can open.
    """
    from .models import WikiPage

    base = queryset if queryset is not None else WikiPage.objects.all()
    if getattr(user, 'is_superuser', False):
        return base

    from projects.access import projects_for

    accessible_projects = projects_for(user)
    scope = Q(created_by=user) | Q(allowed_viewers=user) | Q(allowed_editors=user)
    scope |= Q(project__in=accessible_projects)
    if user.enterprise_id:
        scope |= Q(is_public=True, created_by__enterprise_id=user.enterprise_id)

    visible = base.filter(scope).distinct()
    # A page filed under a project the user cannot open stays hidden, even
    # from the person who wrote it.
    return visible.exclude(
        pk__in=base.filter(project__isnull=False)
        .exclude(project__in=accessible_projects)
        .values('pk')
    )


def deleted_wiki_pages_for(user):
    """Soft-deleted wiki pages the caller may see."""
    from .models import WikiPage

    return visible_wiki_pages(
        user, queryset=WikiPage.all_objects.filter(deleted_at__isnull=False),
    )


def visible_folders(user):
    """Folders this user may see.

    A folder is visible when the user made it, it is shared with them, or it
    belongs to a project they can open. A folder filed under a project the
    user cannot open stays hidden, even if it is shared with them.
    """
    from projects.access import projects_for
    from .models import Folder

    if getattr(user, 'is_superuser', False):
        return Folder.objects.all()

    accessible_projects = projects_for(user)
    scope = (
        Q(created_by=user)
        | Q(allowed_users=user)
        | Q(project__in=accessible_projects)
    )
    visible = Folder.objects.filter(scope).distinct()
    return visible.exclude(
        pk__in=Folder.objects.filter(project__isnull=False)
        .exclude(project__in=accessible_projects)
        .values('pk')
    )


APPROVER_ROLES = ('ADMIN', 'MANAGER', 'PROJECT_MANAGER')


def is_document_approver(user, approval):
    """A manager or admin in the document's company may decide an approval."""
    if getattr(user, 'is_superuser', False):
        return True
    if approval is None or approval.requested_by_id == getattr(user, 'id', None):
        return False
    if getattr(user, 'role', None) not in APPROVER_ROLES:
        return False
    enterprise_id = getattr(user, 'enterprise_id', None)
    if enterprise_id is None:
        return False
    if getattr(approval.requested_by, 'enterprise_id', None) != enterprise_id:
        return False
    uploader = getattr(getattr(approval, 'document', None), 'uploaded_by', None)
    if uploader is not None and uploader.enterprise_id != enterprise_id:
        return False
    return True


def visible_documents(user, queryset=None):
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

    base = queryset if queryset is not None else Document.objects.all()
    accessible_projects = projects_for(user)
    visible = Q(uploaded_by=user) | Q(allowed_users=user)

    # Public means public inside the uploader's company. A document marked
    # public must never cross a company boundary.
    if user.enterprise_id:
        public = Q(is_public=True, uploaded_by__enterprise_id=user.enterprise_id)
    else:
        public = Q(pk__in=[])
    # A document sent for approval is visible to the company's managers while
    # the request is open, so they can read it before they decide.
    if user.enterprise_id and getattr(user, 'role', None) in APPROVER_ROLES:
        visible |= Q(
            approvals__status='PENDING',
            approvals__requested_by__enterprise_id=user.enterprise_id,
        )
    for model_name, queryset in (
        ('project', Project.objects.exclude(id__in=accessible_projects)),
        ('task', Task.objects.exclude(project__in=accessible_projects)),
        ('sprint', Sprint.objects.exclude(project__in=accessible_projects)),
        ('milestone', Milestone.objects.exclude(project__in=accessible_projects)),
        ('release', Release.objects.exclude(project__in=accessible_projects)),
    ):
        public = public & ~Q(content_type__model=model_name, object_id__in=queryset.values('id'))

    visible |= public
    return base.filter(visible).distinct()


def visible_document_templates(user, queryset=None):
    """Document templates shared inside the creator's company."""
    from .models import DocumentTemplate

    base = queryset if queryset is not None else DocumentTemplate.objects.all()
    if getattr(user, 'is_superuser', False):
        return base
    if user.enterprise_id:
        return base.filter(
            Q(created_by=user) | Q(created_by__enterprise_id=user.enterprise_id)
        ).distinct()
    return base.filter(created_by=user).distinct()


def deleted_documents_for(user):
    """Soft-deleted documents the caller may see."""
    from .models import Document

    return visible_documents(
        user, queryset=Document.all_objects.filter(deleted_at__isnull=False),
    )
