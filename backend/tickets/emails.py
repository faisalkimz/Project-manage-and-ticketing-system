"""Email the person who opened a ticket.

The requester may be a guest with no account, so the message is built here
instead of going through ``EmailAlert``, which needs a user. The subject
carries the ticket number, so a reply lands on the right ticket in the inbound
webhook. The mail is queued, not sent in the request: a slow or dead mail
server must not block the reply, and the worker retries a failure.
"""
from notifications.mail_queue import enqueue


def requester_address(ticket):
    """The address that should receive the message, or ''."""
    if ticket.guest_email:
        return ticket.guest_email.strip()
    owner = ticket.submitted_by
    return (owner.email or '').strip() if owner else ''


def send_ticket_created_email(ticket):
    """Tell the requester the ticket exists. Return True when it was queued."""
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
    enqueue(to=address, subject=subject, body=body)
    return True


def send_ticket_reply_email(ticket, author_name, text):
    """Queue an agent's public reply for the requester, tagged for the thread."""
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
    enqueue(to=address, subject=subject, body=body)
    return True
