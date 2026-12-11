"""Turn an inbound email into a new ticket, or a comment on an existing one.

A support inbox forwards raw mail to the inbound-email webhook. A message is
treated as a reply when:

* its subject carries our ticket number, ``[TKT-20261211-1234]``, and the
  sender is the person who opened the ticket, or
* its subject starts with ``Re:`` and the sender has exactly one open ticket.

Anything else becomes a new ticket, so a stranger can never post into another
person's thread. Matching on the sender is the safety rule: the ticket number
is public in the subject line, the email address is not.
"""
import re

from django.contrib.contenttypes.models import ContentType

from activity.models import Comment

from .models import Ticket

TICKET_TAG = re.compile(r'\b(TKT-\d{8}-\d{4})\b', re.IGNORECASE)
REPLY_PREFIX = re.compile(r'^\s*((re|fwd|fw)\s*:\s*)+', re.IGNORECASE)

OPEN_STATUSES = (Ticket.Status.OPEN, Ticket.Status.IN_PROGRESS, Ticket.Status.ON_HOLD)


def clean_subject(subject):
    """Remove Re:/Fwd: prefixes so a reply does not become a ticket title."""
    text = (subject or '').strip()
    cleaned = REPLY_PREFIX.sub('', text).strip()
    return cleaned or text or 'Inbound Email Ticket'


def sender_owns_ticket(ticket, from_email):
    """True when the message comes from the address that opened the ticket."""
    address = (from_email or '').strip().lower()
    if not address:
        return False
    if (ticket.guest_email or '').strip().lower() == address:
        return True
    owner = ticket.submitted_by
    return bool(owner and (owner.email or '').strip().lower() == address)


def find_reply_ticket(from_email, subject):
    """Return the ticket this message answers, or None."""
    match = TICKET_TAG.search(subject or '')
    if match:
        ticket = Ticket.objects.select_related('submitted_by').filter(
            ticket_number=match.group(1).upper(),
        ).first()
        if ticket is not None and sender_owns_ticket(ticket, from_email):
            return ticket
        return None

    if not (subject or '').strip().lower().startswith('re:'):
        return None

    # Two open tickets from one address make the guess unsafe, so start a new
    # ticket instead of attaching the message to the wrong thread.
    open_tickets = list(
        Ticket.objects.filter(
            guest_email__iexact=from_email.strip(), status__in=OPEN_STATUSES,
        ).order_by('-updated_at')[:2]
    )
    return open_tickets[0] if len(open_tickets) == 1 else None


def add_reply(ticket, from_email, body):
    """Store the email body as a public comment on the ticket."""
    Comment.objects.create(
        user=None,
        author_email=from_email.strip().lower(),
        text=(body or '').strip() or '(No body)',
        content_type=ContentType.objects.get_for_model(Ticket),
        object_id=ticket.id,
        is_internal=False,
    )
    # A customer reply moves the thread to the top of the inbox.
    ticket.save(update_fields=['updated_at'])


def handle_inbound_email(from_email, subject, body):
    """Create a reply or a ticket. Return ``(ticket, 'replied'|'created')``."""
    address = (from_email or '').strip().lower()

    ticket = find_reply_ticket(address, subject)
    if ticket is not None:
        add_reply(ticket, address, body)
        return ticket, 'replied'

    ticket = Ticket.objects.create(
        title=clean_subject(subject)[:255],
        description=(body or '').strip() or '(No body)',
        category='OTHER',
        priority='MEDIUM',
        is_public=True,
        guest_email=address,
        submitted_by=None,
    )
    return ticket, 'created'
