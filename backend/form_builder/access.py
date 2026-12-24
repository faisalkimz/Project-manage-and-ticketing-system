"""Visibility rules for intake forms and their uploaded files."""
from django.db.models import Q

from users.utils import user_role_in

APPROVER_ROLES = ('ADMIN', 'MANAGER', 'PROJECT_MANAGER')


def forms_for(user):
    """Forms a user may read: their own, plus their company's for managers."""
    from .models import Form

    if user.is_superuser:
        return Form.objects.all()
    scope = Q(created_by=user)
    if user_role_in(user, APPROVER_ROLES) and user.enterprise_id:
        scope |= Q(enterprise_id=user.enterprise_id)
    return Form.objects.filter(scope).distinct()


def can_decide_form_submission(user, submission):
    """The form owner, a company manager or an admin may decide a pending submission."""
    from .models import FormSubmission

    if user is None or not getattr(user, 'is_authenticated', False):
        return False
    if submission.status != FormSubmission.Status.PENDING:
        return False
    if submission.submitted_by_id == user.id:
        return False
    form = submission.form
    if user.is_superuser:
        return True
    if form.enterprise_id and form.enterprise_id != user.enterprise_id:
        return False
    return form.created_by_id == user.id or user_role_in(user, APPROVER_ROLES)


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
