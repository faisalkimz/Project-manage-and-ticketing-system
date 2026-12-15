"""Fire DUE_DATE_APPROACHING workflow rules for items that are due soon.

The task list changes without anyone saving a task when a due date comes
close, so this rule type needs a scan. Run it from ``run_scheduler`` or from
your own timer. One item is alerted at most once per ``--repeat-hours``, so a
timer that runs every 15 minutes does not spam the same person.
"""
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import F, Q
from django.utils import timezone

# Fields that hold a deadline, in order of preference for the target model.
DUE_FIELDS = ('due_date', 'sla_due_date')
# A closed item has no deadline left to warn about.
CLOSED_STATUSES = ('DONE', 'RESOLVED', 'CLOSED')


class Command(BaseCommand):
    help = 'Run DUE_DATE_APPROACHING rules for tasks and tickets that are due soon.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--days', type=int, default=1,
            help='Look-ahead window in days when a rule sets none.',
        )
        parser.add_argument(
            '--repeat-hours', type=int, default=24,
            help='Do not alert the same item again inside this many hours.',
        )

    @staticmethod
    def _due_field(model):
        """The deadline field of the target model, or None."""
        if model is None:
            return None
        names = {field.name for field in model._meta.get_fields()}
        for name in DUE_FIELDS:
            if name in names:
                return name
        return None

    @staticmethod
    def _recently_alerted(rule, item, repeat_hours):
        """True if this rule already fired for this item inside the window."""
        from automation.models import WorkflowExecution

        since = timezone.now() - timedelta(hours=repeat_hours)
        return WorkflowExecution.objects.filter(
            rule=rule,
            target_content_type=rule.target_content_type,
            target_object_id=item.pk,
            executed_at__gte=since,
        ).exists()

    def handle(self, *args, **options):
        from automation.models import WorkflowRule
        from automation.utils import execute_workflow_rule, object_enterprise_id

        now = timezone.now()
        fired = 0

        rules = WorkflowRule.objects.filter(
            is_active=True, trigger_type='DUE_DATE_APPROACHING',
        )
        for rule in rules:
            company_id = rule.created_by.enterprise_id if rule.created_by else None
            if rule.target_content_type is None:
                continue
            model = rule.target_content_type.model_class()
            if model is None:
                continue
            field = self._due_field(model)
            if field is None:
                self.stderr.write(
                    f'Rule {rule.id} has no deadline field. Skipped.'
                )
                continue

            days = rule.trigger_conditions.get('days_before', options['days'])
            try:
                days = int(days)
            except (TypeError, ValueError):
                days = options['days']

            qs = model.objects.filter(
                **{f'{field}__gte': now, f'{field}__lte': now + timedelta(days=days)}
            ).exclude(status__in=CLOSED_STATUSES)
            if getattr(model, '__name__', '') == 'Task':
                qs = qs.exclude(
                    Q(project__custom_statuses__category='DONE', project__custom_statuses__name=F('status'))
                )
            items = qs

            for item in items:
                # A rule only alerts on items of its own company.
                if object_enterprise_id(item) != company_id:
                    continue
                if self._recently_alerted(rule, item, options['repeat_hours']):
                    continue
                execute_workflow_rule(rule, item)
                fired += 1

        self.stdout.write(f'Fired {fired} due-date rule(s).')
