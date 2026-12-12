"""Queue for outgoing ticket mail.

A request writes one row and returns at once. The worker command sends the due
rows. A failed send waits before the next try, and after a few failures the row
is marked FAILED instead of retrying forever.
"""
import logging
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone

from .models import OutboundEmail

logger = logging.getLogger(__name__)

# Minutes to wait after failure 1, 2, 3 and 4.
RETRY_MINUTES = [1, 5, 15, 60]
MAX_ATTEMPTS = len(RETRY_MINUTES) + 1


def enqueue(to, subject, body, alert=None):
    """Write one pending row. Return None when there is no address."""
    if not to:
        return None
    return OutboundEmail.objects.create(
        recipient=to, subject=subject[:255], body=body, alert=alert,
    )


def deliver_due(limit=50):
    """Send the due rows. Return the number of (sent, failed) rows."""
    now = timezone.now()
    due = list(
        OutboundEmail.objects.filter(
            status=OutboundEmail.Status.PENDING,
            next_attempt_at__lte=now,
        ).order_by('next_attempt_at')[:limit]
    )

    sent = failed = 0
    for message in due:
        try:
            send_mail(
                subject=message.subject,
                message=message.body,
                from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@kimz-pms.local'),
                recipient_list=[message.recipient],
            )
        except Exception as exc:
            message.attempts += 1
            message.last_error = str(exc)[:2000]
            if message.attempts >= MAX_ATTEMPTS:
                message.status = OutboundEmail.Status.FAILED
                _mark_alert_failed(message)
            else:
                message.next_attempt_at = now + timedelta(
                    minutes=RETRY_MINUTES[message.attempts - 1],
                )
            message.save(update_fields=[
                'attempts', 'last_error', 'status', 'next_attempt_at',
            ])
            logger.exception(
                'Mail to %s failed on attempt %s', message.recipient, message.attempts,
            )
            failed += 1
        else:
            message.status = OutboundEmail.Status.SENT
            message.sent_at = now
            message.attempts += 1
            message.save(update_fields=['status', 'sent_at', 'attempts'])
            if message.alert:  # keep the alert in step with its mail
                message.alert.status = message.alert.Status.SENT
                message.alert.sent_at = now
                message.alert.save(update_fields=['status', 'sent_at'])
            sent += 1
    return sent, failed


def _mark_alert_failed(message):
    """Mark the alert behind a row that will not be retried."""
    if message.alert:
        message.alert.status = message.alert.Status.FAILED
        message.alert.error_message = message.last_error
        message.alert.save(update_fields=['status', 'error_message'])
