"""Fire OVERDUE workflow rules for items whose deadline has passed.

Run it from ``run_scheduler`` or from your own timer. One item is alerted at
most once per ``--repeat-hours``, so a timer that runs every 15 minutes does
not spam the same person.
"""
from django.core.management.base import BaseCommand

from automation.deadline_scan import scan_deadline_rules


class Command(BaseCommand):
    help = 'Run OVERDUE rules for tasks and tickets whose deadline has passed.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--repeat-hours', type=int, default=24,
            help='Do not alert the same item again inside this many hours.',
        )

    def handle(self, *args, **options):
        scan_deadline_rules(
            'OVERDUE',
            overdue=True,
            repeat_hours=options['repeat_hours'],
            stdout=self.stdout,
            stderr=self.stderr,
        )
