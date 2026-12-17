"""Visibility rules for intake forms and their uploaded files."""
from django.db.models import Q

from users.utils import user_has_role


def forms_for(user):
    """Forms a user may read: their own, plus their company's for admins."""
    from .models import Form

    if user.is_superuser:
        return Form.objects.all()
    scope = Q(created_by=user)
    if user_has_role(user, 'ADMIN') and user.enterprise_id:
        scope |= Q(enterprise_id=user.enterprise_id)
    return Form.objects.filter(scope).distinct()


def visible_form_uploads(user):
    """Files a user may download: forms they can manage, or linked work."""
    from projects.access import projects_for
    from tickets.access import tickets_for
    from .models import FormUpload

    if user.is_superuser:
        return FormUpload.objects.all()
    scope = (
        Q(form__in=forms_for(user))
        | Q(submission__task__project__in=projects_for(user))
        | Q(submission__ticket__in=tickets_for(user))
    )
    return FormUpload.objects.filter(scope).distinct()
