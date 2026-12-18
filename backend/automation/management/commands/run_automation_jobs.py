from django.core.management.base import BaseCommand

from automation.queue import process_pending_jobs


class Command(BaseCommand):
    help = 'Run queued automation rule events. Safe to call from the scheduler.'

    def handle(self, *args, **options):
        summary = process_pending_jobs()
        self.stdout.write(
            f"Automation jobs: {summary['processed']} done, "
            f"{summary['skipped']} skipped, {summary['failed']} failed."
        )
