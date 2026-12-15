from datetime import date

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from projects.access import can_write_project_tasks
from projects.models import Task, TaskHistory, new_card_status
from tickets.emails import send_ticket_created_email
from tickets.models import Ticket

from .models import Form, FormSubmission

FIELD_TYPES = ('text', 'textarea', 'select', 'number', 'date', 'email', 'checkbox')


def clean_answers(form, data):
    """Check answers against the form fields and return the stored values.

    Raises a ValidationError with a list of clear messages under ``data``.
    """
    if not isinstance(data, dict):
        raise ValidationError({'data': ['Send the answers as an object.']})

    errors = []
    cleaned = {}
    for field in form.fields or []:
        fid = field.get('id')
        ftype = field.get('type', 'text')
        label = field.get('label') or fid
        raw = data.get(fid)

        if ftype == 'checkbox':
            value = raw if isinstance(raw, bool) else str(raw).lower() in ('1', 'true', 'on', 'yes')
            if field.get('required') and not value:
                errors.append(f'"{label}" must be checked.')
                continue
            cleaned[fid] = value
            continue

        value = '' if raw is None else str(raw).strip()
        if not value:
            if field.get('required'):
                errors.append(f'"{label}" is required.')
            else:
                cleaned[fid] = ''
            continue

        if ftype == 'number':
            try:
                float(value)
            except ValueError:
                errors.append(f'"{label}" must be a number.')
                continue
        elif ftype == 'date':
            try:
                date.fromisoformat(value)
            except ValueError:
                errors.append(f'"{label}" must be a date in YYYY-MM-DD form.')
                continue
        elif ftype == 'email':
            try:
                validate_email(value)
            except DjangoValidationError:
                errors.append(f'"{label}" must be an email address.')
                continue
        elif ftype == 'select':
            options = [str(option) for option in field.get('options') or []]
            if value not in options:
                errors.append(f'Choose a listed option for "{label}".')
                continue

        cleaned[fid] = value

    if errors:
        raise ValidationError({'data': errors})
    return cleaned


def build_content(form, cleaned):
    """Return the title and description for the new task or ticket."""
    fields = form.fields or []
    first = fields[0]
    title = str(cleaned.get(first['id']) or '').strip() or f'Submission to {form.name}'

    lines = []
    for field in fields[1:]:
        value = cleaned.get(field['id'])
        if value in (None, ''):
            continue
        if isinstance(value, bool):
            value = 'Yes' if value else 'No'
        lines.append(f"{field['label']}: {value}")
    lines.append(f'Submitted through form: {form.name}')
    return title[:255], '\n'.join(lines)


def submitter_details(form, cleaned):
    """Name and email from the answers, used for guest tickets."""
    name = ''
    email = ''
    for field in form.fields or []:
        value = str(cleaned.get(field.get('id')) or '').strip()
        if not value:
            continue
        if not email and field.get('type') == 'email':
            email = value
        if (
            not name
            and field.get('type') in ('text', 'textarea')
            and 'name' in (field.get('label') or '').lower()
        ):
            name = value
    return name[:150], email


def create_submission(form, cleaned, user=None):
    """Create the submission and the task or ticket it asks for."""
    authenticated = bool(getattr(user, 'is_authenticated', False))
    actor = user if authenticated else form.created_by
    name, email = submitter_details(form, cleaned)
    title, description = build_content(form, cleaned)

    with transaction.atomic():
        task = None
        ticket = None
        if form.target_type == Form.TargetType.TASK:
            project = form.project
            if project is None:
                raise ValidationError({'detail': 'This form has no project to add tasks to.'})
            if not can_write_project_tasks(form.created_by, project):
                raise PermissionDenied('The form owner cannot add tasks to this project.')
            if actor is not form.created_by and not can_write_project_tasks(actor, project):
                raise PermissionDenied('You do not have write access to this project.')
            task = Task.objects.create(
                project=project,
                title=title,
                description=description,
                priority=form.priority,
                status=new_card_status(project),
                issue_type=Task.IssueType.TASK,
            )
            TaskHistory.objects.create(
                task=task,
                status=task.status,
                story_points=task.story_points,
                changed_by=actor,
            )
        else:
            ticket = Ticket.objects.create(
                title=title,
                description=description,
                priority=form.priority,
                submitted_by=actor,
                guest_name='' if authenticated else name,
                guest_email=email if email else '',
                is_public=bool(not authenticated and email),
            )
            if ticket.guest_email or authenticated:
                transaction.on_commit(lambda: send_ticket_created_email(ticket))

        return FormSubmission.objects.create(
            form=form,
            submitted_by=user if authenticated else None,
            submitter_name=name,
            submitter_email=email,
            data=cleaned,
            task=task,
            ticket=ticket,
        )
