"""Shared deadline scan for DUE_DATE_APPROACHING and OVERDUE rules."""
from datetime import timedelta

from django.db.models import F, Q
from django.utils import timezone

DUE_FIELDS = ('due_date', 'sla_due_date')
CLOSED_STATUSES = ('DONE', 'RESOLVED', 'CLOSED')


def _due_field(model):
    if model is None:
        return None
    names = {field.name for field in model._meta.get_fields()}
    for name in DUE_FIELDS:
        if name in names:
            return name
    return None


def _recently_alerted(rule, item, repeat_hours):
    from .models import WorkflowExecution

    since = timezone.now() - timedelta(hours=repeat_hours)
    return WorkflowExecution.objects.filter(
        rule=rule,
        target_content_type=rule.target_content_type,
        target_object_id=item.pk,
        executed_at__gte=since,
    ).exists()


def scan_deadline_rules(trigger_type, overdue, repeat_hours, default_days=None,
                        stdout=None, stderr=None):
    """Run matching rules for items inside the window or past their deadline."""
    from .models import WorkflowRule
    from .utils import execute_workflow_rule, object_enterprise_id

    now = timezone.now()
    fired = 0
    rules = WorkflowRule.objects.filter(is_active=True, trigger_type=trigger_type)
    for rule in rules:
        company_id = rule.created_by.enterprise_id if rule.created_by else None
        if rule.target_content_type is None:
            continue
        model = rule.target_content_type.model_class()
        if model is None:
            continue
        field = _due_field(model)
        if field is None:
            if stderr is not None:
                stderr.write(f'Rule {rule.id} has no deadline field. Skipped.')
            continue

        if overdue:
            qs = model.objects.filter(**{f'{field}__lt': now})
        else:
            days = rule.trigger_conditions.get('days_before', default_days)
            try:
                days = int(days)
            except (TypeError, ValueError):
                days = default_days
            qs = model.objects.filter(
                **{f'{field}__gte': now, f'{field}__lte': now + timedelta(days=days)}
            )
        qs = qs.exclude(status__in=CLOSED_STATUSES)
        if getattr(model, '__name__', '') == 'Task':
            qs = qs.exclude(
                Q(project__custom_statuses__category='DONE', project__custom_statuses__name=F('status'))
            )

        for item in qs:
            if object_enterprise_id(item) != company_id:
                continue
            if _recently_alerted(rule, item, repeat_hours):
                continue
            execute_workflow_rule(rule, item)
            fired += 1

    if stdout is not None:
        label = 'overdue' if overdue else 'due-date'
        stdout.write(f'Fired {fired} {label} rule(s).')
    return fired
