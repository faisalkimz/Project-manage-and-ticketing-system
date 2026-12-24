import os
from datetime import date

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from core_api.upload_types import check_uploaded_file
from projects.access import can_write_project_tasks
from projects.models import Project, Task, TaskHistory, new_card_status
from tickets.emails import send_ticket_created_email
from tickets.models import Ticket
from users.directory import people_you_can_reach

from .models import Form, FormSubmission, FormUpload

FIELD_TYPES = (
    'text', 'textarea', 'select', 'number', 'date', 'email', 'checkbox', 'file',
)
MAX_UPLOAD_BYTES = 50 * 1024 * 1024


def _condition_text(value):
    if isinstance(value, bool):
        return 'true' if value else 'false'
    if value is None:
        return ''
    return str(value).strip()


def is_field_visible(field, data, files=None):
    """True when a field's optional show_if condition matches the answers."""
    rule = field.get('show_if')
    if not isinstance(rule, dict):
        return True
    controller = rule.get('field')
    if not controller:
        return True
    files = files or {}
    if controller in files and files.get(controller) is not None:
        actual = files.get(controller).name
    else:
        actual = data.get(controller)
    operator = (rule.get('operator') or 'eq').lower()

    if operator == 'is_answered':
        if isinstance(actual, str):
            return actual.strip() != ''
        return actual is not None and actual is not False

    actual_text = _condition_text(actual).lower()
    expected = rule.get('value')
    if operator in ('in', 'not_in'):
        if isinstance(expected, (list, tuple)):
            values = expected
        else:
            values = str(expected or '').split(',')
        allowed = {
            _condition_text(item).lower()
            for item in values
            if _condition_text(item) != ''
        }
        found = actual_text in allowed
        return found if operator == 'in' else not found
    expected_text = _condition_text(expected).lower()
    if operator == 'ne':
        return actual_text != expected_text
    return actual_text == expected_text


def clean_answers(form, data, files=None):
    """Check answers against the form fields and return (cleaned, uploads).

    Hidden conditional fields are skipped. Raises ValidationError with a list
    of clear messages under ``data``.
    """
    if not isinstance(data, dict):
        raise ValidationError({'data': ['Send the answers as an object.']})

    files = files or {}
    errors = []
    cleaned = {}
    uploads = {}
    for field in form.fields or []:
        if not is_field_visible(field, data, files):
            continue
        fid = field.get('id')
        ftype = field.get('type', 'text')
        label = field.get('label') or fid
        raw = data.get(fid)

        if ftype == 'file':
            upload = files.get(fid)
            if upload is None:
                if field.get('required'):
                    errors.append(f'"{label}" is required.')
                else:
                    cleaned[fid] = ''
                continue
            if getattr(upload, 'size', 0) > MAX_UPLOAD_BYTES:
                errors.append(f'"{label}" must be 50 MB or smaller.')
                continue
            try:
                check_uploaded_file(upload)
            except Exception as exc:
                detail = getattr(exc, 'detail', None)
                if isinstance(detail, (list, tuple)):
                    message = detail[0] if detail else str(exc)
                elif detail:
                    message = detail
                else:
                    message = str(exc)
                errors.append(f'"{label}": {message}')
                continue
            uploads[fid] = upload
            cleaned[fid] = (getattr(upload, 'name', '') or 'file')[:255]
            continue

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
    return cleaned, uploads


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


def find_form_category(form, category_id=None, label=None):
    """Find one routing category on a form by its id or saved label."""
    for category in form.categories or []:
        if not isinstance(category, dict):
            continue
        if category_id is not None and str(category.get('id')) == str(category_id):
            return category
        if label and category.get('label') == label:
            return category
    return None


def build_route(form, category=None):
    """Return the routing snapshot for a category or the form default route."""
    chosen = category or {}
    target_type = chosen.get('target_type') or form.target_type
    project_id = None
    if target_type == Form.TargetType.TASK:
        project_id = chosen.get('project') or form.project_id
    return {
        'target_type': target_type,
        'priority': chosen.get('priority') or form.priority,
        'project': project_id,
        'assignee': chosen.get('assignee') or form.assignee_id,
    }


def create_deliverable(form, cleaned, user=None, route=None):
    """Create the task or ticket a form submission asks for."""
    authenticated = bool(getattr(user, 'is_authenticated', False))
    actor = user if authenticated else form.created_by
    name, email = submitter_details(form, cleaned)
    title, description = build_content(form, cleaned)
    route = route or build_route(form)
    target_type = route.get('target_type') or form.target_type
    priority = route.get('priority') or form.priority
    assignee = None
    if route.get('assignee'):
        assignee = people_you_can_reach(form.created_by).filter(
            pk=route['assignee'], is_active=True,
        ).first()

    if target_type == Form.TargetType.TASK:
        project = None
        if route.get('project'):
            project = Project.objects.filter(pk=route.get('project')).first()
        else:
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
            priority=priority,
            status=new_card_status(project),
            issue_type=Task.IssueType.TASK,
            assigned_to=assignee,
        )
        TaskHistory.objects.create(
            task=task,
            status=task.status,
            story_points=task.story_points,
            changed_by=actor,
        )
        return task

    ticket = Ticket.objects.create(
        title=title,
        description=description,
        priority=priority,
        submitted_by=actor,
        assigned_to=assignee,
        guest_name='' if authenticated else name,
        guest_email=email if email else '',
        is_public=bool(not authenticated and email),
    )
    if ticket.guest_email or authenticated:
        transaction.on_commit(lambda: send_ticket_created_email(ticket))
    return ticket


def deliver_submission(submission, user=None):
    """Create and link the task or ticket for an approved submission."""
    route = submission.route or None
    if not route:
        category = (
            find_form_category(submission.form, label=submission.category)
            if submission.category else None
        )
        route = build_route(submission.form, category)
    delivered = create_deliverable(
        submission.form, submission.data, user, route=route,
    )
    if isinstance(delivered, Task):
        submission.task = delivered
    else:
        submission.ticket = delivered
    submission.save(update_fields=['task', 'ticket'])
    from automation.queue import fire_automation_trigger

    fire_automation_trigger(delivered, 'FORM_SUBMITTED')
    return delivered


def create_submission(form, cleaned, user=None, uploads=None, category=None):
    """Create the submission, and its task or ticket unless it needs approval."""
    authenticated = bool(getattr(user, 'is_authenticated', False))
    name, email = submitter_details(form, cleaned)
    needs_approval = bool(form.requires_approval)
    category_label = (category or {}).get('label') or ''
    route = build_route(form, category)

    with transaction.atomic():
        submission = FormSubmission.objects.create(
            form=form,
            submitted_by=user if authenticated else None,
            submitter_name=name,
            submitter_email=email,
            data=cleaned,
            category=category_label[:120],
            route=route,
            status=(
                FormSubmission.Status.PENDING if needs_approval
                else FormSubmission.Status.APPROVED
            ),
        )
        for field_id, file_obj in (uploads or {}).items():
            original_name = os.path.basename(
                getattr(file_obj, 'name', '') or 'file'
            )[:255]
            FormUpload.objects.create(
                form=form,
                submission=submission,
                field_id=field_id,
                file=file_obj,
                original_name=original_name,
                file_size=getattr(file_obj, 'size', 0) or 0,
                content_type=(getattr(file_obj, 'content_type', '') or '')[:100],
            )
        if not needs_approval:
            deliver_submission(submission, user)
        return submission
