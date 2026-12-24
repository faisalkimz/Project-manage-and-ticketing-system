"""Send queued web push notifications."""
from django.core.management.base import BaseCommand

from notifications.web_push import deliver_due


class Command(BaseCommand):
    help = 'Send queued web push notifications to active browser subscriptions.'

    def handle(self, *args, **options):
        sent, failed = deliver_due()
        self.stdout.write(self.style.SUCCESS(
            f'Sent {sent} push notification(s), {failed} failed.'
        ))
