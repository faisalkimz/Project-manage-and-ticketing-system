"""Fire DUE_DATE_APPROACHING workflow rules for items that are due soon.

The task list changes without anyone saving a task when a due date comes
close, so this rule type needs a scan. Run it from ``run_scheduler`` or from
your own timer. One item is alerted at most once per ``--repeat-hours``, so a
timer that runs every 15 minutes does not spam the same person.
"""
from django.core.management.base import BaseCommand

from automation.deadline_scan import scan_deadline_rules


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

    def handle(self, *args, **options):
        scan_deadline_rules(
            'DUE_DATE_APPROACHING',
            overdue=False,
            repeat_hours=options['repeat_hours'],
            default_days=options['days'],
            stdout=self.stdout,
            stderr=self.stderr,
        )
