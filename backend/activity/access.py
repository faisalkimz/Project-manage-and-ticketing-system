"""Which objects can carry comments and attachments, and who can see them.

Comment and Attachment use a generic foreign key, so "can I see this comment?"
reduces to "can I see the object it hangs off?". Each supported target model
contributes the ids of its rows the user can see, and the same map answers both
the list filter and the create check.
"""
from django.db.models import Q


def _visible_ids(user):
    """Map ContentType model name -> queryset of ids this user can see."""
    from knowledge.access import visible_documents, visible_wiki_pages
    from projects.access import projects_for
    from projects.models import Milestone, Project, Release, Sprint, Task
    from tickets.access import tickets_for
    from knowledge.models import Document

    visible_projects = projects_for(user)
    return {
        'task': Task.objects.filter(project__in=visible_projects).values('id'),
        'ticket': tickets_for(user).values('id'),
        'project': visible_projects.values('id'),
        'sprint': Sprint.objects.filter(project__in=visible_projects).values('id'),
        'milestone': Milestone.objects.filter(project__in=visible_projects).values('id'),
        'release': Release.objects.filter(project__in=visible_projects).values('id'),
        # Documents follow the knowledge app's visibility rule, which also
        # checks the project a document is attached to.
        'document': visible_documents(user).values('id'),
        'wikipage': visible_wiki_pages(user).values('id'),
    }


def visible_ids_for_model(user, model_name):
    """Ids of one supported target type the user can see, or None if unsupported."""
    if not model_name:
        return None
    return _visible_ids(user).get(str(model_name).lower())


def visible_content_filter(user):
    """Q object matching comments/attachments whose target the user can see."""
    condition = Q(pk__in=[])
    for model_name, ids in _visible_ids(user).items():
        condition |= Q(content_type__model=model_name, object_id__in=ids)
    return condition


def can_view_content_target(user, content_type, object_id):
    """Whether the user can see the object a comment/attachment hangs off."""
    model_name = getattr(content_type, 'model', None)
    if model_name is None or not object_id:
        return False
    ids = _visible_ids(user).get(model_name)
    return ids is not None and ids.filter(pk=object_id).exists()


def assert_content_target_visible(user, content_type, object_id):
    """Reject a comment/attachment aimed at a target the user cannot see."""
    from rest_framework.exceptions import PermissionDenied

    model_name = getattr(content_type, 'model', None)
    if model_name is None or not object_id:
        raise PermissionDenied('A content type and object id are required.')

    visible = _visible_ids(user)
    ids = visible.get(model_name)
    if ids is None:
        supported = ', '.join(sorted(visible))
        raise PermissionDenied(
            f'Comments and attachments are only supported on: {supported}.'
        )
    if not ids.filter(pk=object_id).exists():
        raise PermissionDenied('You do not have access to that object.')
