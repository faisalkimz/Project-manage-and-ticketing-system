"""Email the person who opened a ticket.

The requester may be a guest with no account, so this sends directly instead of
going through ``EmailAlert``, which needs a user. The subject carries the ticket
number, so a reply lands on the right ticket in the inbound webhook.
"""
import logging

from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


def requester_address(ticket):
    """The address that should receive the confirmation, or ''."""
    if ticket.guest_email:
        return ticket.guest_email.strip()
    owner = ticket.submitted_by
    return (owner.email or '').strip() if owner else ''


def _send(subject, body, address):
    try:
        send_mail(
            subject=subject,
            message=body,
            from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@kimz-pms.local'),
            recipient_list=[address],
            fail_silently=True,
        )
    except Exception:
        # A mail outage must not fail the request that changed the ticket.
        logger.exception('Could not send ticket mail to %s', address)
        return False
    return True


def send_ticket_created_email(ticket):
    """Tell the requester the ticket exists. Return True when mail was sent."""
    address = requester_address(ticket)
    if not address:
        return False

    subject = f'[{ticket.ticket_number}] We received your ticket: {ticket.title}'[:255]
    body = (
        f'Hello,\n\n'
        f'We received your ticket {ticket.ticket_number}.\n\n'
        f'{ticket.title}\n\n'
        f'{ticket.description}\n\n'
        f'Reply to this email to add more information. Please keep '
        f'{ticket.ticket_number} in the subject so your message joins this ticket.\n'
    )
    return _send(subject, body, address)


def send_ticket_reply_email(ticket, author_name, text):
    """Send an agent's public reply to the requester, tagged for the thread."""
    address = requester_address(ticket)
    if not address:
        return False

    subject = f'[{ticket.ticket_number}] Re: {ticket.title}'[:255]
    body = (
        f'{author_name} replied to your ticket {ticket.ticket_number}:\n\n'
        f'{text}\n\n'
        f'Reply to this email to answer. Please keep {ticket.ticket_number} '
        f'in the subject so your message joins this ticket.\n'
    )
    return _send(subject, body, address)
