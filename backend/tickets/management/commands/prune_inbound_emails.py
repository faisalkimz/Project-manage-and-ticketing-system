"""Delete old InboundEmail rows.

The table only stops a mail provider from posting the same message twice. A
retry older than the retention window is not a real retry, so the row can go.
"""
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from tickets.models import InboundEmail

RETENTION_DAYS = 90


class Command(BaseCommand):
    help = f'Delete InboundEmail rows older than {RETENTION_DAYS} days.'

    def handle(self, *args, **options):
        cutoff = timezone.now() - timedelta(days=RETENTION_DAYS)
        deleted, _ = InboundEmail.objects.filter(created_at__lt=cutoff).delete()
        self.stdout.write(self.style.SUCCESS(
            f'Deleted {deleted} inbound email row(s) older than {RETENTION_DAYS} days.'
        ))
