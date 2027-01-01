"""Run SCHEDULED workflow rules for real.

A scheduled rule has no triggering save, so it needs an item of its target
type to check conditions and permissions against. This module picks the newest
item the viewer can see, checks the rule's cron expression against the current
minute, and calls the normal ``execute_workflow_rule`` path so actions, rate
limits, permission checks and execution logs all match event-driven rules.
"""
from django.db.models import Q
from django.db.models.fields.related import ForeignKey
from django.utils import timezone


def _cron_values(field, minimum, maximum):
    """Return the set of numbers a cron field allows, or None if invalid."""
    values = set()
    for raw in str(field).split(','):
        part = raw.strip()
        if not part:
            continue
        step = 1
        has_step = '/' in part
        if has_step:
            part, step_raw = part.split('/', 1)
            try:
                step = int(step_raw)
            except ValueError:
                return None
            if step < 1:
                return None
        if part in ('*', '?'):
            start, end = minimum, maximum
        elif '-' in part:
            low, high = part.split('-', 1)
            try:
                start, end = int(low), int(high)
            except ValueError:
                return None
        else:
            try:
                start = int(part)
            except ValueError:
                return None
            end = maximum if has_step else start
        if start < minimum or end > maximum or start > end:
            return None
        values.update(range(start, end + 1, step))
    return values or None


def cron_matches(expression, moment):
    """True when a five-field cron expression matches this minute."""
    fields = str(expression or '').split()
    if len(fields) != 5:
        return False
    minute, hour, day_of_month, month, day_of_week = fields
    minutes = _cron_values(minute, 0, 59)
    hours = _cron_values(hour, 0, 23)
    days = _cron_values(day_of_month, 1, 31)
    months = _cron_values(month, 1, 12)
    weekdays = _cron_values(day_of_week, 0, 7)
    if None in (minutes, hours, days, months, weekdays):
        return False
    if moment.minute not in minutes or moment.hour not in hours:
        return False
    if moment.month not in months:
        return False
    # Cron uses 0 and 7 for Sunday; Python weekday() is 0 for Monday.
    weekday = (moment.weekday() + 1) % 7
    weekday_ok = weekday in weekdays or (weekday == 0 and 7 in weekdays)
    day_restricted = day_of_month.strip() not in ('*', '?')
    weekday_restricted = day_of_week.strip() not in ('*', '?')
    if day_restricted and weekday_restricted:
        return moment.day in days or weekday_ok
    return moment.day in days and weekday_ok


def _model_fields(model):
    names = set()
    for field in model._meta.get_fields():
        if isinstance(field, ForeignKey):
            names.add(field.name)
            names.add(f'{field.name}_id')
        else:
            names.add(field.name)
    return names


def latest_visible_target(user, content_type):
    """Newest item of the rule's target type that this user can see."""
    if user is None or content_type is None:
        return None
    from activity.access import visible_ids_for_model

    model = content_type.model_class()
    if model is None:
        return None
    ids = visible_ids_for_model(user, content_type.model)
    if ids is not None:
        queryset = model.objects.filter(pk__in=ids)
    else:
        fields = _model_fields(model)
        if 'enterprise' in fields:
            queryset = model.objects.filter(
                enterprise_id=getattr(user, 'enterprise_id', None),
            )
        elif 'user' in fields:
            queryset = model.objects.filter(user=user)
        elif 'created_by' in fields:
            queryset = model.objects.filter(created_by=user)
        else:
            return None
    if 'is_archived' in _model_fields(model):
        queryset = queryset.exclude(is_archived=True)
    return queryset.order_by('-pk').first()


def run_rule(rule, target, triggered_by=None):
    """Run one rule on a target through the shared execution path."""
    from .utils import execute_workflow_rule

    return execute_workflow_rule(rule, target, triggered_by=triggered_by)


def run_scheduled_rules(rules=None, viewer=None, triggered_by=None,
                        respect_schedule=True, now=None):
    """Run scheduled rules and return rule/execution pairs.

    With ``rules`` given, only those rules run. When ``respect_schedule`` is
    true (the scheduler path), a rule runs only if its cron matches the
    current minute. A rule with no usable item or cron is recorded as SKIPPED
    so the log shows why nothing happened.
    """
    from .models import WorkflowRule, WorkflowExecution

    moment = now or timezone.localtime(timezone.now())
    if rules is None:
        rules = (
            WorkflowRule.objects.filter(is_active=True)
            .filter(Q(is_scheduled=True) | Q(trigger_type='SCHEDULED'))
            .select_related('target_content_type', 'created_by')
            .order_by('id')
        )

    results = []
    for rule in rules:
        if respect_schedule and not cron_matches(rule.schedule_cron, moment):
            continue
        target_owner = viewer or rule.created_by
        target = latest_visible_target(target_owner, rule.target_content_type)
        if target is None:
            execution = WorkflowExecution.objects.create(
                rule=rule,
                triggered_by_user=triggered_by,
                target_content_type=rule.target_content_type,
                target_object_id=0,
                status=WorkflowExecution.Status.SKIPPED,
                execution_log=(
                    'No item of the target type is available to run this rule on.'
                ),
            )
        else:
            execution = run_rule(rule, target, triggered_by=triggered_by)
        results.append({'rule': rule, 'execution': execution})
    return results
