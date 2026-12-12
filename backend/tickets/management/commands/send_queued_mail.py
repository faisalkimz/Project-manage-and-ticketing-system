"""Send the queued ticket mail and retry the rows that failed."""
from django.core.management.base import BaseCommand

from notifications.mail_queue import deliver_due


class Command(BaseCommand):
    help = 'Send queued mail and retry the ones that failed.'

    def handle(self, *args, **options):
        sent, failed = deliver_due()
        self.stdout.write(self.style.SUCCESS(
            f'Sent {sent} mail(s), {failed} failed.'
        ))
