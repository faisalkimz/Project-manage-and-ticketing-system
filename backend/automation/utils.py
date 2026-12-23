from datetime import timedelta
import logging

from django.conf import settings
from django.utils import timezone
from .models import WorkflowExecution, WebhookLog
from .net import delivery_target
import json
import threading

logger = logging.getLogger('automation')


def _limit(name, default):
    try:
        return max(1, int(getattr(settings, name, default)))
    except (TypeError, ValueError):
        return default


def _company_within_hourly_limit(company_id):
    """False when the company used its whole allowance for the last hour."""
    limit = _limit('AUTOMATION_COMPANY_HOURLY_LIMIT', 2000)
    since = timezone.now() - timedelta(hours=1)
    recent = WorkflowExecution.objects.filter(
        executed_at__gte=since,
        rule__created_by__enterprise_id=company_id,
    ).exclude(status=WorkflowExecution.Status.SKIPPED).count()
    return recent < limit


# Set while a rule action runs on this thread. A save inside an action must not
# start another round of rules, or one rule could keep triggering itself.
_guard = threading.local()


def _action_depth():
    return getattr(_guard, 'depth', 0)


def is_executing_actions():
    """True while a workflow action is running on this thread."""
    return _action_depth() > 0


def is_success_status(status_code):
    """Only a 2xx is a delivered webhook.

    Redirects are deliberately not success: we refuse to follow the Location
    header, so a 3xx means the payload never reached the configured endpoint.
    """
    return 200 <= status_code < 300

def object_enterprise_id(obj):
    """The company that owns ``obj``, or None for data with no company.

    A Task takes the company of its project (team first, then project owner).
    A Ticket takes the company of its queue, then the reporter, then the
    assignee. This is the same rule the ticket and project access code uses.
    """
    if obj is None:
        return None
    direct = getattr(obj, 'enterprise_id', None)
    if direct:
        return direct

    project = obj if obj.__class__.__name__ == 'Project' else getattr(obj, 'project', None)
    if project is not None:
        team = getattr(project, 'team', None)
        if team is not None and team.enterprise_id:
            return team.enterprise_id
        return getattr(getattr(project, 'created_by', None), 'enterprise_id', None)

    queue = getattr(obj, 'queue', None)
    if queue is not None and queue.enterprise_id:
        return queue.enterprise_id
    for attr in ('submitted_by', 'assigned_to', 'uploaded_by', 'user'):
        person = getattr(obj, attr, None)
        if person is not None and person.enterprise_id:
            return person.enterprise_id
    return None


def rule_owner_enterprise_id(rule):
    """The company that owns a rule, taken from the user who created it."""
    return getattr(getattr(rule, 'created_by', None), 'enterprise_id', None)


def evaluate_rules_for_object(obj, trigger_type: str, triggered_by=None):
    """
    Evaluate all active WorkflowRules for the given object and trigger.

    Only the rules of the object's own company run. A rule from one company
    never matches another company's task or ticket.
    """
    from .models import WorkflowRule
    from django.contrib.contenttypes.models import ContentType
    
    ct = ContentType.objects.get_for_model(obj)
    company_id = object_enterprise_id(obj)
    rules = WorkflowRule.objects.filter(
        is_active=True,
        trigger_type=trigger_type,
        target_content_type=ct,
        created_by__enterprise_id=company_id,
    )
    
    executions = []
    for rule in rules:
        try:
            exec_res = execute_workflow_rule(rule, obj, triggered_by=triggered_by)
            executions.append(exec_res)
        except Exception as e:
            logger.exception('Error evaluating rule %s: %s', rule.id, e)
            
    return executions


def rule_owner_can_act(rule, target_object):
    """True when the rule creator still has rights on the target item.

    Automation must not become a way around project roles. A rule made by a
    project viewer, by someone outside the project, or by a person from
    another company is skipped. A company admin or manager keeps the rights
    their role gives them.
    """
    from users.utils import user_role_in

    owner = getattr(rule, 'created_by', None)
    if owner is None or not getattr(owner, 'is_active', True):
        return False
    if getattr(owner, 'is_superuser', False):
        return True

    owner_company = getattr(owner, 'enterprise_id', None)
    if owner_company != object_enterprise_id(target_object):
        return False

    class_name = target_object.__class__.__name__
    if class_name == 'Task':
        from projects.access import can_access_project, can_write_project_tasks

        project = getattr(target_object, 'project', None)
        return (
            can_access_project(owner, project)
            and can_write_project_tasks(owner, project)
        )
    if class_name == 'Project':
        from projects.access import WRITER_ROLES, project_role

        return project_role(owner, target_object) in WRITER_ROLES
    if class_name == 'Ticket':
        if owner.id in (
            getattr(target_object, 'submitted_by_id', None),
            getattr(target_object, 'assigned_to_id', None),
        ):
            return True
        return user_role_in(owner, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))
    if class_name in ('TimeEntry', 'Timesheet'):
        if getattr(target_object, 'user_id', None) == owner.id:
            return True
        return user_role_in(owner, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))

    # Items without project roles (documents and similar): the uploader keeps
    # access, and company managers keep their management rights.
    uploader_id = getattr(target_object, 'uploaded_by_id', None)
    if uploader_id is not None:
        return uploader_id == owner.id or user_role_in(
            owner, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'),
        )
    return user_role_in(owner, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))


def _run_action_with_retries(action_type, action_config, target_object):
    """Run one action and retry only unexpected exceptions.

    A returned ``success: False`` is a validation or setup error, so it runs
    once and is not retried. Retries have no sleep, so the scheduler is not
    blocked. Webhook actions already retry inside ``send_webhook``, so they
    also run once here. Returns ``(result, attempts)``.
    """
    max_attempts = _limit('AUTOMATION_ACTION_MAX_ATTEMPTS', 3)
    if action_type == 'trigger_webhook':
        max_attempts = 1
    for attempt in range(1, max_attempts + 1):
        try:
            return execute_action(action_type, action_config, target_object), attempt
        except Exception as exc:
            logger.exception(
                'Automation action %s failed on attempt %s', action_type, attempt,
            )
            if attempt == max_attempts:
                return {'success': False, 'error': str(exc)}, attempt
            logger.warning(
                'Automation action %s failed on attempt %s: %s. Retrying.',
                action_type, attempt, str(exc).rstrip('.'),
            )
    return {'success': False, 'error': 'Action did not run.'}, max_attempts


def execute_workflow_rule(rule, target_object, triggered_by=None):
    """
    Execute a workflow rule on a target object
    
    Args:
        rule: WorkflowRule instance
        target_object: The object that triggered the rule
        triggered_by: User who triggered the action (optional)
    
    Returns:
        WorkflowExecution instance
    """
    execution_log = []
    actions_executed = []
    status = 'SUCCESS'
    target_id = target_object.id if hasattr(target_object, 'id') else 0

    # Volume limit: a rule with too many actions is not run at all.
    actions_limit = _limit('AUTOMATION_RULE_ACTIONS_LIMIT', 10)
    if len(rule.actions or []) > actions_limit:
        return WorkflowExecution.objects.create(
            rule=rule,
            triggered_by_user=triggered_by,
            target_content_type=rule.target_content_type,
            target_object_id=target_id,
            status=WorkflowExecution.Status.FAILED,
            execution_log=(
                f'Rule has {len(rule.actions)} actions; the limit is {actions_limit}.'
            ),
        )

    # Rate limit: one rule runs a limited number of times per hour.
    rule_limit = _limit('AUTOMATION_RULE_HOURLY_LIMIT', 100)
    since = timezone.now() - timedelta(hours=1)
    recent_runs = WorkflowExecution.objects.filter(
        rule=rule, executed_at__gte=since,
    ).exclude(status=WorkflowExecution.Status.SKIPPED).count()
    if recent_runs >= rule_limit:
        return WorkflowExecution.objects.create(
            rule=rule,
            triggered_by_user=triggered_by,
            target_content_type=rule.target_content_type,
            target_object_id=target_id,
            status=WorkflowExecution.Status.SKIPPED,
            execution_log='Hourly execution limit reached. The rule did not run.',
        )

    # Permission check: the rule creator must still hold rights on the item.
    if not rule_owner_can_act(rule, target_object):
        return WorkflowExecution.objects.create(
            rule=rule,
            triggered_by_user=triggered_by,
            target_content_type=rule.target_content_type,
            target_object_id=target_id,
            status=WorkflowExecution.Status.SKIPPED,
            execution_log=(
                'The rule creator does not have permission on this item, or is '
                'not active. The rule did not run.'
            ),
        )

    # Rate limit: the whole company has an allowance per hour.
    company_id = object_enterprise_id(target_object)
    if not _company_within_hourly_limit(company_id):
        logger.warning(
            'Automation hourly limit reached for company %s', company_id,
        )
        return WorkflowExecution.objects.create(
            rule=rule,
            triggered_by_user=triggered_by,
            target_content_type=rule.target_content_type,
            target_object_id=target_id,
            status=WorkflowExecution.Status.SKIPPED,
            execution_log='Company hourly execution limit reached. The rule did not run.',
        )
    
    try:
        # Evaluate conditions
        if not evaluate_conditions(rule.trigger_conditions, target_object):
            execution_log.append("Conditions not met, skipping execution")
            status = 'PARTIAL'
        else:
            # Execute each action. The depth guard stops a save made by one of
            # the actions from triggering the rules again.
            succeeded = 0
            failed = 0
            _guard.depth = _action_depth() + 1
            try:
                for action_config in rule.actions or []:
                    action_type = action_config.get('type')
                    action_result, attempts = _run_action_with_retries(
                        action_type, action_config, target_object,
                    )
                    actions_executed.append({
                        'type': action_type,
                        'config': action_config,
                        'result': action_result,
                        'attempts': attempts,
                    })
                    if action_result.get('success'):
                        succeeded += 1
                        suffix = f' after {attempts} attempts' if attempts > 1 else ''
                        execution_log.append(
                            f"Executed action: {action_type}{suffix}"
                        )
                    else:
                        failed += 1
                        error = action_result.get('error') or 'Unknown error'
                        suffix = f' after {attempts} attempts' if attempts > 1 else ''
                        execution_log.append(
                            f"Action failed: {action_type}{suffix}: {error}"
                        )
            finally:
                _guard.depth = _action_depth() - 1
            if failed:
                status = 'FAILED' if succeeded == 0 else 'PARTIAL'
        
        # Update rule stats
        rule.execution_count += 1
        rule.last_executed = timezone.now()
        rule.save()
        
    except Exception as e:
        status = 'FAILED'
        execution_log.append(f"Execution failed: {str(e)}")
    
    # Create execution record
    execution = WorkflowExecution.objects.create(
        rule=rule,
        triggered_by_user=triggered_by,
        target_content_type=rule.target_content_type,
        target_object_id=target_object.id if hasattr(target_object, 'id') else 0,
        status=status,
        actions_executed=actions_executed,
        execution_log='\n'.join(execution_log)
    )
    
    return execution

_MISSING = object()

CONDITION_OPERATORS = (
    'eq', 'ne', 'neq', 'in', 'not_in', 'contains', 'icontains',
    'startswith', 'endswith', 'isnull', 'gt', 'gte', 'lt', 'lte',
)


def _resolve_field(obj, path):
    current = obj
    for part in str(path).split('.'):
        if current is None:
            return None
        if isinstance(current, dict):
            if part not in current:
                return _MISSING
            current = current.get(part)
        else:
            if not hasattr(current, part):
                return _MISSING
            current = getattr(current, part)
    return current


def _coerce(actual, expected):
    """Turn a JSON string into the type of the model field when possible."""
    from datetime import date, datetime
    from decimal import Decimal, InvalidOperation

    if isinstance(expected, str) and actual is not None:
        if isinstance(actual, (datetime, date)):
            raw = expected.replace('Z', '+00:00')
            try:
                if isinstance(actual, datetime):
                    return datetime.fromisoformat(raw)
                return date.fromisoformat(expected[:10])
            except ValueError:
                return expected
        if isinstance(actual, bool):
            if expected.lower() in ('true', '1', 'yes'):
                return True
            if expected.lower() in ('false', '0', 'no'):
                return False
        if isinstance(actual, int):
            try:
                return int(expected)
            except ValueError:
                return expected
        if isinstance(actual, float):
            try:
                return float(expected)
            except ValueError:
                return expected
        if isinstance(actual, Decimal):
            try:
                return Decimal(expected)
            except InvalidOperation:
                return expected
    return expected


def _value_list(expected):
    if isinstance(expected, (list, tuple, set)):
        return list(expected)
    if isinstance(expected, str):
        return [part.strip() for part in expected.split(',') if part.strip()]
    return [expected]


def evaluate_condition_value(actual, operator, expected):
    """Compare one field value against one expected value."""
    operator = (operator or 'eq').lower()
    if operator in ('eq', 'equals', '=='):
        if isinstance(expected, str):
            expected = _coerce(actual, expected)
        return actual == expected
    if operator in ('ne', 'neq', '!='):
        if isinstance(expected, str):
            expected = _coerce(actual, expected)
        return actual != expected
    if operator in ('in', 'not_in'):
        values = [_coerce(actual, item) if isinstance(item, str) else item
                  for item in _value_list(expected)]
        found = actual in values
        return found if operator == 'in' else not found
    if operator in ('contains', 'icontains', 'startswith', 'endswith'):
        if actual is None:
            return False
        text = str(actual)
        target = '' if expected is None else str(expected)
        if operator == 'icontains':
            return target.lower() in text.lower()
        if operator == 'contains':
            return target in text
        if operator == 'startswith':
            return text.startswith(target)
        return text.endswith(target)
    if operator == 'isnull':
        if isinstance(expected, str):
            expected = expected.strip().lower() not in ('', 'false', '0', 'no')
        return (actual is None) if expected else (actual is not None)
    if operator in ('gt', 'gte', 'lt', 'lte'):
        if isinstance(expected, str):
            expected = _coerce(actual, expected)
        try:
            if operator == 'gt':
                return actual > expected
            if operator == 'gte':
                return actual >= expected
            if operator == 'lt':
                return actual < expected
            return actual <= expected
        except TypeError:
            return False
    return False


def _evaluate_single(condition, target_object):
    if not isinstance(condition, dict):
        return True
    if 'all' in condition:
        return all(_evaluate_single(item, target_object) for item in (condition['all'] or []))
    if 'any' in condition:
        return any(_evaluate_single(item, target_object) for item in (condition['any'] or []))
    if 'not' in condition:
        return not _evaluate_single(condition['not'], target_object)
    if 'field' in condition:
        field = condition.get('field')
        operator = condition.get('operator') or condition.get('op') or 'eq'
        actual = _resolve_field(target_object, field)
        if actual is _MISSING:
            return True
        return evaluate_condition_value(actual, operator, condition.get('value'))

    for key, expected in condition.items():
        if key in ('all', 'any', 'not'):
            continue
        field = key
        operator = 'eq'
        parts = key.rsplit('__', 1)
        if len(parts) == 2 and parts[1].lower() in CONDITION_OPERATORS:
            field, operator = parts[0], parts[1]
        actual = _resolve_field(target_object, field)
        # Legacy behaviour: a key that is not a model field (such as the
        # due-date command's ``days_before``) is not a field condition.
        if actual is _MISSING:
            continue
        if isinstance(expected, dict):
            nested_op = expected.get('operator') or expected.get('op')
            if nested_op:
                if not evaluate_condition_value(actual, nested_op, expected.get('value')):
                    return False
                continue
            for nested_operator, nested_value in expected.items():
                if not evaluate_condition_value(actual, nested_operator, nested_value):
                    return False
            continue
        if not evaluate_condition_value(actual, operator, expected):
            return False
    return True


def evaluate_conditions(conditions, target_object):
    """Evaluate a condition dictionary or list against an object.

    Supports the old flat equality map, operator suffixes such as
    ``priority__in`` and ``story_points__gte``, nested ``all`` / ``any`` /
    ``not`` groups, and ``{"field": ..., "operator": ..., "value": ...}`` items.
    """
    if not conditions:
        return True
    if isinstance(conditions, (list, tuple)):
        return all(_evaluate_single(item, target_object) for item in conditions)
    if not isinstance(conditions, dict):
        return True
    return _evaluate_single(conditions, target_object)


def _allowed_action_users(target_object):
    """Users an action may notify or assign, inside the object's company."""
    from django.contrib.auth import get_user_model

    User = get_user_model()
    company_id = object_enterprise_id(target_object)
    users = User.objects.filter(is_active=True)
    if company_id is not None:
        return users.filter(enterprise_id=company_id)
    return users.filter(enterprise_id__isnull=True)


def _validate_choice(target_object, field_name, value):
    """Return (ok, message) when a field value fits the model choices."""
    try:
        field = target_object._meta.get_field(field_name)
    except Exception:
        return True, ''
    choices = [choice[0] for choice in (getattr(field, 'choices', None) or [])]
    if choices and value not in choices:
        return False, f'Invalid {field_name}: {value}'
    return True, ''


def execute_action(action_type, action_config, target_object):
    """Execute one workflow action on a target object."""
    from datetime import datetime, time, timedelta
    from django.contrib.contenttypes.models import ContentType
    from django.utils import timezone
    from django.utils.dateparse import parse_date, parse_datetime
    from collaboration.models import Notification

    aliases = {
        'notify': 'send_notification',
        'assign': 'assign_to',
        'auto_assign': 'assign_to',
    }
    action_type = aliases.get(action_type, action_type)
    company_id = object_enterprise_id(target_object)

    if action_type == 'update_status':
        new_status = action_config.get('status') or action_config.get('value')
        if not hasattr(target_object, 'status') or not new_status:
            return {'success': False, 'error': 'Status is not supported for this item.'}
        if target_object.__class__.__name__ == 'Task':
            from projects.models import resolve_task_status

            stored = resolve_task_status(target_object.project, new_status)
            if not stored:
                return {'success': False, 'error': f'Invalid status: {new_status}'}
            new_status = stored
        else:
            ok, message = _validate_choice(target_object, 'status', new_status)
            if not ok:
                return {'success': False, 'error': message}
        target_object.status = new_status
        target_object.save()
        return {'success': True, 'new_status': new_status}

    if action_type == 'set_priority':
        priority = action_config.get('priority') or action_config.get('value')
        if not hasattr(target_object, 'priority') or not priority:
            return {'success': False, 'error': 'Priority is not supported for this item.'}
        ok, message = _validate_choice(target_object, 'priority', priority)
        if not ok:
            return {'success': False, 'error': message}
        target_object.priority = priority
        target_object.save()
        return {'success': True, 'priority': priority}

    if action_type == 'set_due_date':
        if hasattr(target_object, 'due_date'):
            field_name = 'due_date'
        elif hasattr(target_object, 'sla_due_date'):
            field_name = 'sla_due_date'
        else:
            return {'success': False, 'error': 'Due date is not supported for this item.'}
        new_value = None
        raw = action_config.get('due_date') or action_config.get('value')
        if raw:
            parsed = parse_datetime(raw) if isinstance(raw, str) else None
            if parsed is None and isinstance(raw, str):
                day = parse_date(raw)
                if day is not None:
                    parsed = datetime.combine(day, time(9, 0))
            if parsed is None:
                return {'success': False, 'error': f'Invalid due date: {raw}'}
            if timezone.is_naive(parsed):
                parsed = timezone.make_aware(parsed)
            new_value = parsed
        elif action_config.get('due_in_days') is not None:
            try:
                days = float(action_config['due_in_days'])
            except (TypeError, ValueError):
                return {'success': False, 'error': 'due_in_days must be a number.'}
            new_value = timezone.now() + timedelta(days=days)
        elif action_config.get('due_in_hours') is not None:
            try:
                hours = float(action_config['due_in_hours'])
            except (TypeError, ValueError):
                return {'success': False, 'error': 'due_in_hours must be a number.'}
            new_value = timezone.now() + timedelta(hours=hours)
        if new_value is None:
            return {'success': False, 'error': 'Set due_date, due_in_days or due_in_hours.'}
        setattr(target_object, field_name, new_value)
        target_object.save()
        return {'success': True, field_name: new_value.isoformat()}

    if action_type == 'assign_to':
        user_id = action_config.get('user_id') or action_config.get('assignee_id')
        if not hasattr(target_object, 'assigned_to') or not user_id:
            return {'success': False, 'error': 'Assignment is not supported for this item.'}
        user = _allowed_action_users(target_object).filter(pk=user_id).first()
        if user is None:
            return {'success': False, 'error': 'User not found in this company.'}
        target_object.assigned_to = user
        target_object.save()
        return {'success': True, 'assigned_to': user.username}

    if action_type == 'add_label':
        if not hasattr(target_object, 'tags'):
            return {'success': False, 'error': 'Labels are not supported for this item.'}
        from django.db.models import Q
        from projects.models import Tag

        tag_id = action_config.get('tag_id')
        tag_name = str(action_config.get('tag_name') or '').strip()
        tag = None
        if tag_id:
            tag = Tag.objects.filter(pk=tag_id).first()
            if tag is None:
                return {'success': False, 'error': 'Label not found.'}
            tag_company = getattr(tag, 'enterprise_id', None)
            if tag_company is not None and tag_company != company_id:
                return {'success': False, 'error': 'Label is not in this company.'}
        elif tag_name:
            tag = Tag.objects.filter(
                Q(enterprise_id=company_id) | Q(enterprise_id__isnull=True),
                name__iexact=tag_name,
            ).first()
            if tag is None:
                tag = Tag.objects.create(name=tag_name[:50], enterprise_id=company_id)
        else:
            return {'success': False, 'error': 'Set tag_id or tag_name.'}
        target_object.tags.add(tag)
        return {'success': True, 'label_id': tag.id, 'label_name': tag.name}

    if action_type == 'update_project':
        from projects.models import Project

        project = (
            target_object if isinstance(target_object, Project)
            else getattr(target_object, 'project', None)
        )
        if project is None:
            return {'success': False, 'error': 'No project to update.'}
        if object_enterprise_id(project) != company_id:
            return {'success': False, 'error': 'Project is not in this company.'}
        updates = action_config.get('fields')
        if not isinstance(updates, dict) or not updates:
            return {'success': False, 'error': 'No project fields to update.'}
        applied = {}
        for field_name in ('name', 'description', 'status', 'health_status', 'end_date'):
            if field_name not in updates:
                continue
            raw = updates.get(field_name)
            if field_name == 'name':
                value = str(raw or '').strip()[:255]
                if not value:
                    return {'success': False, 'error': 'Project name cannot be empty.'}
            elif field_name == 'description':
                value = str(raw or '')
            elif field_name == 'end_date':
                if raw in (None, ''):
                    value = None
                else:
                    value = parse_date(str(raw))
                    if value is None:
                        return {'success': False, 'error': f'Invalid end_date: {raw}'}
            else:
                value = str(raw or '').strip()
                ok, message = _validate_choice(project, field_name, value)
                if not ok:
                    return {'success': False, 'error': message}
            applied[field_name] = value
        if not applied:
            return {'success': False, 'error': 'No project fields to update.'}
        for field_name, value in applied.items():
            setattr(project, field_name, value)
        project.save()
        return {
            'success': True,
            'project_id': project.id,
            'updated_fields': sorted(applied),
        }

    if action_type == 'send_notification':
        user_ids = action_config.get('user_ids')
        if user_ids is None:
            single = action_config.get('user_id')
            user_ids = [single] if single else []
        message = action_config.get('message', 'You have a new notification')
        verb = action_config.get('verb', 'requires your attention')
        content_type = ContentType.objects.get_for_model(target_object)
        recipients = list(
            _allowed_action_users(target_object).filter(pk__in=user_ids)
        )
        for user in recipients:
            Notification.objects.create(
                user=user,
                verb=verb,
                description=message,
                content_type=content_type,
                object_id=target_object.id,
            )
        return {'success': True, 'notifications_sent': len(recipients)}

    if action_type == 'create_task':
        from projects.models import (
            Project, Task, new_card_status, resolve_task_status,
        )

        project = getattr(target_object, 'project', None)
        project_id = action_config.get('project_id')
        if project_id:
            project = Project.objects.filter(pk=project_id).first()
            if project is None:
                return {'success': False, 'error': 'Project not found.'}
        if project is None:
            return {'success': False, 'error': 'No project for the new task.'}
        team = getattr(project, 'team', None)
        project_company = (
            team.enterprise_id if team is not None and team.enterprise_id
            else getattr(getattr(project, 'created_by', None), 'enterprise_id', None)
        )
        if project_company != company_id:
            return {'success': False, 'error': 'Project is not in this company.'}
        title = (action_config.get('title') or f'Follow-up: {target_object}')[:255]
        priority = action_config.get('priority') or Task.Priority.MEDIUM
        issue_type = action_config.get('issue_type') or Task.IssueType.TASK
        if priority not in Task.Priority.values:
            return {'success': False, 'error': f'Invalid priority: {priority}'}
        if issue_type not in Task.IssueType.values:
            return {'success': False, 'error': f'Invalid issue type: {issue_type}'}
        assigned = None
        assignee_id = (
            action_config.get('assigned_to_id') or action_config.get('user_id')
        )
        if assignee_id:
            assigned = _allowed_action_users(target_object).filter(
                pk=assignee_id
            ).first()
            if assigned is None:
                return {'success': False, 'error': 'User not found in this company.'}
        due_date = None
        raw_due = action_config.get('due_date')
        if raw_due:
            parsed = parse_datetime(raw_due) if isinstance(raw_due, str) else None
            if parsed is None and isinstance(raw_due, str):
                day = parse_date(raw_due)
                if day is not None:
                    parsed = datetime.combine(day, time(9, 0))
            if parsed is None:
                return {'success': False, 'error': f'Invalid due date: {raw_due}'}
            if timezone.is_naive(parsed):
                parsed = timezone.make_aware(parsed)
            due_date = parsed
        elif action_config.get('due_in_days') is not None:
            try:
                due_date = timezone.now() + timedelta(
                    days=float(action_config['due_in_days'])
                )
            except (TypeError, ValueError):
                return {'success': False, 'error': 'due_in_days must be a number.'}
        requested_status = action_config.get('status')
        status_name = (
            resolve_task_status(project, requested_status)
            if requested_status else new_card_status(project)
        )
        if not status_name:
            return {'success': False, 'error': f'Invalid status: {requested_status}'}
        task = Task.objects.create(
            project=project,
            title=title,
            description=action_config.get('description', ''),
            priority=priority,
            issue_type=issue_type,
            status=status_name,
            assigned_to=assigned,
            due_date=due_date,
        )
        return {'success': True, 'task_id': task.id, 'task_key': task.key}

    if action_type == 'trigger_webhook':
        webhook_id = action_config.get('webhook_id')
        if webhook_id:
            from .models import Webhook

            webhook = Webhook.objects.filter(id=webhook_id).first()
            if webhook is None:
                return {'success': False, 'error': 'Webhook not found'}
            owner_company = getattr(
                getattr(webhook, 'created_by', None), 'enterprise_id', None
            )
            if owner_company != company_id:
                return {'success': False, 'error': 'Webhook is not in this company.'}
            payload = {
                'event': 'workflow_triggered',
                'object_id': target_object.id if hasattr(target_object, 'id') else None,
                'timestamp': timezone.now().isoformat(),
            }
            response = send_webhook(webhook, payload)
            if response is None or not is_success_status(response.status_code):
                status_code = getattr(response, 'status_code', None)
                return {
                    'success': False,
                    'error': f'Webhook delivery failed (status {status_code}).',
                }
            return {'success': True, 'webhook_triggered': True}

    return {'success': False, 'error': f'Unknown action type: {action_type}'}

def send_webhook(webhook, payload):
    """
    Send a webhook HTTP request
    
    Args:
        webhook: Webhook instance
        payload: Data to send
    
    Returns:
        requests.Response object

    Raises:
        ValidationError: the stored URL points at a non-public address. Every
        delivery path (workflow `trigger_webhook` actions, Celery dispatch and
        the manual test action) goes through here, so this is the single gate
        that keeps automated deliveries from reaching internal infrastructure.
        Redirects are not followed, so a 3xx cannot be used to reach a second
        (possibly internal) destination, and the request connects to the exact
        address that passed the check, so a changed DNS answer cannot land it
        on internal infrastructure either.
    """
    target = delivery_target(webhook.url)

    headers = webhook.headers.copy()
    headers['Content-Type'] = 'application/json'
    
    if webhook.secret_token:
        headers['X-Webhook-Secret'] = webhook.secret_token
    
    max_attempts = webhook.max_retries + 1
    
    for attempt in range(1, max_attempts + 1):
        try:
            # Never follow redirects: a public endpoint could point us at
            # 169.254.169.254 or another internal target, which would defeat
            # the URL check above.
            response = target.post(
                json=payload,
                headers=headers,
                timeout=30
            )

            if 300 <= response.status_code < 400:
                # A redirect is a failed delivery, and retrying it would just
                # repeat the same answer, so it is logged once and not retried.
                WebhookLog.objects.create(
                    webhook=webhook,
                    status='FAILED',
                    status_code=response.status_code,
                    request_payload=payload,
                    response_body=response.text[:1000],
                    error_message='Redirect not followed (possible SSRF target).',
                    attempt_number=attempt
                )
                webhook.failure_count += 1
                webhook.save()
                return response

            # Log the delivery
            log_status = 'SUCCESS' if is_success_status(response.status_code) else 'FAILED'
            WebhookLog.objects.create(
                webhook=webhook,
                status=log_status,
                status_code=response.status_code,
                request_payload=payload,
                response_body=response.text[:1000],
                attempt_number=attempt
            )
            
            # Update webhook stats
            if is_success_status(response.status_code):
                webhook.success_count += 1
                webhook.last_triggered = timezone.now()
                webhook.save()
                return response
            else:
                if attempt < max_attempts:
                    # Retry
                    import time
                    time.sleep(webhook.retry_delay_seconds)
                    continue
                else:
                    webhook.failure_count += 1
                    webhook.save()
                    return response
                    
        except Exception as e:
            error_msg = str(e)
            WebhookLog.objects.create(
                webhook=webhook,
                status='FAILED',
                request_payload=payload,
                attempt_number=attempt,
                error_message=error_msg
            )
            
            if attempt < max_attempts:
                import time
                time.sleep(webhook.retry_delay_seconds)
                continue
            else:
                webhook.failure_count += 1
                webhook.save()
                raise
    
    return None
