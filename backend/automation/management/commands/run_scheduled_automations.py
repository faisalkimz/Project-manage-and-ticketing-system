"""Run SCHEDULED workflow rules whose cron matches the current minute.

Run it from ``run_scheduler``. A rule with no matching item or an invalid
cron expression is skipped, and the reason is written in the execution log.
"""
from django.core.management.base import BaseCommand

from automation.scheduled_scan import run_scheduled_rules


class Command(BaseCommand):
    help = 'Run active scheduled workflow rules whose cron matches now.'

    def handle(self, *args, **options):
        results = run_scheduled_rules()
        failed = sum(
            1 for item in results
            if item['execution'].status == 'FAILED'
        )
        self.stdout.write(
            f"Ran {len(results)} scheduled rule(s). {failed} failed."
        )
