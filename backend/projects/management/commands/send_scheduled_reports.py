from django.core.management.base import BaseCommand

from projects.report_delivery import deliver_due_scheduled_reports


class Command(BaseCommand):
    help = 'Send due scheduled report emails and update last_run_at.'

    def handle(self, *args, **options):
        results = deliver_due_scheduled_reports()
        processed = [row for row in results if row.get('processed')]
        skipped = [row for row in results if not row.get('processed')]
        self.stdout.write(
            f'Processed {len(processed)} scheduled report(s); skipped {len(skipped)}.'
        )
        for row in results:
            if row.get('processed'):
                self.stdout.write(
                    f"  {row['report_name']}: queued {row['queued']}, "
                    f"sent {row['sent']}, failed {row['failed']}"
                )
            else:
                self.stdout.write(
                    f"  {row['report_name']}: skipped ({row.get('reason')})"
                )
