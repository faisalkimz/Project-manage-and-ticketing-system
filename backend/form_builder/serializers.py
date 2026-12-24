from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from core_api.media import media_url
from projects.access import can_access_project, can_write_project_tasks
from projects.models import Project
from users.directory import can_reach_user
from users.models import User
from .access import can_decide_form_submission
from .models import Form, FormSubmission
from .services import FIELD_TYPES

PRIORITIES = ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')


class FormSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    assignee_username = serializers.SerializerMethodField()
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    submission_count = serializers.SerializerMethodField()

    class Meta:
        model = Form
        fields = [
            'id', 'name', 'description', 'target_type', 'project', 'project_name',
            'assignee', 'assignee_username',
            'priority', 'categories', 'requires_approval', 'fields', 'is_active',
            'public_token', 'created_by', 'created_by_username', 'submission_count',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'public_token', 'created_by', 'created_at', 'updated_at',
            'submission_count', 'assignee_username',
        ]

    def get_submission_count(self, obj):
        return obj.submissions.count()

    def get_assignee_username(self, obj):
        return obj.assignee.username if obj.assignee else ''

    def _resolve_assignee(self, raw, auth_user):
        """Return an active user from the caller's company, or None."""
        if raw in (None, ''):
            return None
        if isinstance(raw, User):
            user = raw
            if not user.is_active:
                raise ValueError('Choose an active assignee.')
        else:
            try:
                user = User.objects.filter(pk=int(raw), is_active=True).first()
            except (TypeError, ValueError):
                user = None
            if user is None:
                raise ValueError('Choose a valid assignee.')
        if auth_user is not None and not can_reach_user(auth_user, user):
            raise ValueError('Choose a person from your company.')
        return user

    def validate_name(self, value):
        value = (value or '').strip()
        if not value:
            raise serializers.ValidationError('Enter a name for the form.')
        return value

    def validate_fields(self, value):
        if not isinstance(value, list) or not value:
            raise serializers.ValidationError('Add at least one field to the form.')

        cleaned = []
        seen = set()
        for index, raw in enumerate(value):
            if not isinstance(raw, dict):
                raise serializers.ValidationError('Each field must be an object.')

            label = str(raw.get('label') or '').strip()
            if not label:
                raise serializers.ValidationError(f'Field {index + 1}: enter a label.')
            if len(label) > 200:
                raise serializers.ValidationError(f'Field {index + 1}: the label is too long.')

            ftype = raw.get('type') or 'text'
            if ftype not in FIELD_TYPES:
                raise serializers.ValidationError(f'Field "{label}": unsupported type.')

            if index == 0 and ftype == 'file':
                raise serializers.ValidationError(
                    'The first field is used as the title and cannot be a file upload.'
                )

            fid = str(raw.get('id') or f'field_{index + 1}').strip()[:40] or f'field_{index + 1}'
            if fid in seen:
                fid = f'field_{index + 1}'
                while fid in seen:
                    fid = f'{fid}_x'
            previous_ids = set(seen)

            show_if = raw.get('show_if')
            condition = None
            if show_if not in (None, '', {}):
                if not isinstance(show_if, dict):
                    raise serializers.ValidationError(
                        f'Field "{label}": the condition must be an object.'
                    )
                controller = str(show_if.get('field') or '').strip()
                operator = str(show_if.get('operator') or 'eq').strip().lower()
                if operator not in ('eq', 'ne', 'in', 'not_in', 'is_answered'):
                    raise serializers.ValidationError(
                        f'Field "{label}": unsupported condition operator.'
                    )
                if not controller or controller not in previous_ids:
                    raise serializers.ValidationError(
                        f'Field "{label}": choose an earlier field for its condition.'
                    )
                condition = {'field': controller, 'operator': operator}
                if operator != 'is_answered':
                    value = show_if.get('value')
                    if operator in ('in', 'not_in'):
                        if isinstance(value, str):
                            values = [part.strip() for part in value.split(',') if part.strip()]
                        elif isinstance(value, (list, tuple)):
                            values = [str(part).strip() for part in value if str(part).strip()]
                        else:
                            values = []
                        if not values:
                            raise serializers.ValidationError(
                                f'Field "{label}": add at least one condition value.'
                            )
                        condition['value'] = values
                    else:
                        if value is None or str(value).strip() == '':
                            raise serializers.ValidationError(
                                f'Field "{label}": add a condition value.'
                            )
                        if isinstance(value, bool):
                            condition['value'] = 'true' if value else 'false'
                        else:
                            condition['value'] = str(value).strip()
            seen.add(fid)

            item = {
                'id': fid,
                'label': label,
                'type': ftype,
                'required': bool(raw.get('required', False)),
            }
            if ftype == 'select':
                options = [str(o).strip() for o in raw.get('options') or [] if str(o).strip()]
                if not options:
                    raise serializers.ValidationError(
                        f'Field "{label}" needs at least one option.'
                    )
                item['options'] = options
            if condition is not None:
                item['show_if'] = condition
            cleaned.append(item)

        if not cleaned[0]['required']:
            raise serializers.ValidationError(
                'The first field is used as the task or ticket title and must be required.'
            )
        return cleaned

    def _clean_categories(self, raw, default_target, default_priority, auth_user):
        if not raw:
            return []
        if not isinstance(raw, list):
            raise serializers.ValidationError(
                {'categories': 'Send request categories as a list.'}
            )
        if len(raw) > 25:
            raise serializers.ValidationError(
                {'categories': 'Add no more than 25 request categories.'}
            )

        cleaned = []
        seen_labels = set()
        seen_ids = set()
        for index, item in enumerate(raw):
            if not isinstance(item, dict):
                raise serializers.ValidationError(
                    {'categories': f'Category {index + 1}: send an object.'}
                )
            label = str(item.get('label') or '').strip()
            if not label:
                raise serializers.ValidationError(
                    {'categories': f'Category {index + 1}: enter a label.'}
                )
            if len(label) > 120:
                raise serializers.ValidationError(
                    {'categories': f'Category "{label}": the label is too long.'}
                )
            if label.lower() in seen_labels:
                raise serializers.ValidationError(
                    {'categories': f'Category "{label}": use a different label.'}
                )

            target = item.get('target_type') or default_target
            if target not in Form.TargetType.values:
                raise serializers.ValidationError(
                    {'categories': f'Category "{label}": choose Task or Ticket.'}
                )
            priority = item.get('priority') or default_priority
            if priority not in PRIORITIES:
                raise serializers.ValidationError(
                    {'categories': f'Category "{label}": choose a valid priority.'}
                )

            project = None
            if target == Form.TargetType.TASK:
                if not item.get('project'):
                    raise serializers.ValidationError(
                        {'categories': f'Category "{label}": choose a project for tasks.'}
                    )
                project = Project.objects.filter(pk=item.get('project')).first()
                if project is None:
                    raise serializers.ValidationError(
                        {'categories': f'Category "{label}": choose a valid project.'}
                    )
                if auth_user is not None:
                    if not can_access_project(auth_user, project):
                        raise PermissionDenied('You do not have access to that project.')
                    if not can_write_project_tasks(auth_user, project):
                        raise serializers.ValidationError(
                            {'categories': f'Category "{label}": you only have read access to that project.'}
                        )

            assignee = None
            if item.get('assignee') not in (None, ''):
                try:
                    assignee = self._resolve_assignee(item.get('assignee'), auth_user)
                except ValueError as error:
                    raise serializers.ValidationError(
                        {'categories': f'Category "{label}": {error}'}
                    )

            cid = str(item.get('id') or f'category_{index + 1}').strip()[:40]
            cid = cid or f'category_{index + 1}'
            if cid in seen_ids:
                cid = f'category_{index + 1}'
                while cid in seen_ids:
                    cid = f'{cid}_x'
            seen_labels.add(label.lower())
            seen_ids.add(cid)
            cleaned.append({
                'id': cid,
                'label': label,
                'target_type': target,
                'project': project.id if project else None,
                'priority': priority,
                'assignee': assignee.id if assignee else None,
            })
        return cleaned

    def validate(self, attrs):
        instance = self.instance
        target = attrs.get(
            'target_type',
            getattr(instance, 'target_type', Form.TargetType.TICKET),
        )
        project = attrs.get('project', getattr(instance, 'project', None))
        auth_user = getattr(self.context.get('request'), 'user', None)

        priority = attrs.get(
            'priority', getattr(instance, 'priority', 'MEDIUM'),
        )
        if priority not in PRIORITIES:
            raise serializers.ValidationError(
                {'priority': 'Choose Low, Medium, High or Critical.'}
            )

        if target == Form.TargetType.TASK:
            if project is None:
                raise serializers.ValidationError(
                    {'project': 'Choose a project for the tasks this form creates.'}
                )
            if auth_user is not None:
                if not can_access_project(auth_user, project):
                    raise PermissionDenied('You do not have access to that project.')
                if not can_write_project_tasks(auth_user, project):
                    raise serializers.ValidationError(
                        {'project': 'You only have read access to this project.'}
                    )
        else:
            attrs['project'] = None

        if 'assignee' in attrs:
            try:
                attrs['assignee'] = self._resolve_assignee(attrs['assignee'], auth_user)
            except ValueError as error:
                raise serializers.ValidationError({'assignee': str(error)})

        raw_categories = attrs.get(
            'categories', getattr(instance, 'categories', []),
        )
        attrs['categories'] = self._clean_categories(
            raw_categories, target, priority, auth_user,
        )
        return attrs


class FormSubmissionSerializer(serializers.ModelSerializer):
    form_name = serializers.CharField(source='form.name', read_only=True)
    form_requires_approval = serializers.BooleanField(
        source='form.requires_approval', read_only=True,
    )
    task_title = serializers.CharField(source='task.title', read_only=True)
    ticket_number = serializers.CharField(source='ticket.ticket_number', read_only=True)
    submitted_by_username = serializers.CharField(
        source='submitted_by.username', read_only=True,
    )
    decided_by_username = serializers.CharField(
        source='decided_by.username', read_only=True,
    )
    can_decide = serializers.SerializerMethodField()
    uploads = serializers.SerializerMethodField()

    class Meta:
        model = FormSubmission
        fields = [
            'id', 'form', 'form_name', 'form_requires_approval',
            'submitted_by', 'submitted_by_username', 'submitter_name',
            'submitter_email', 'data', 'category', 'task', 'task_title', 'ticket',
            'ticket_number', 'status', 'decided_by', 'decided_by_username',
            'decided_at', 'decision_note', 'can_decide', 'uploads', 'created_at',
        ]
        read_only_fields = fields

    def get_can_decide(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        return bool(user and can_decide_form_submission(user, obj))

    def get_uploads(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        return [
            {
                'id': upload.id,
                'field_id': upload.field_id,
                'original_name': upload.original_name,
                'file_size': upload.file_size,
                'content_type': upload.content_type,
                'file_url': media_url(
                    upload.file.name if upload.file else None, user, request,
                ),
            }
            for upload in obj.uploads.all()
        ]
