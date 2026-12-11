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
import hashlib
import re

from django.contrib.contenttypes.models import ContentType
from django.db import IntegrityError, transaction

from activity.models import Comment

from .emails import send_ticket_created_email
from .models import InboundEmail, Ticket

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


def message_key(from_email, message_id):
    """Stable, fixed-length key for one sender's Message-ID, or ''.

    The sender is part of the key. Two people (or a forged header) with the
    same Message-ID are separate messages, not one retry.
    """
    text = (message_id or '').strip()
    if not text:
        return ''
    address = (from_email or '').strip().lower()
    raw = f'{address}\n{text}'
    return hashlib.sha256(raw.encode('utf-8', 'surrogateescape')).hexdigest()


@transaction.atomic
def handle_inbound_email(from_email, subject, body, message_id=''):
    """Create a reply or a ticket.

    Return ``(ticket, action, accepted)``. ``accepted`` is False when this
    Message-ID was already processed: the caller gets the first result and the
    database keeps one comment or ticket, however often the provider retries.

    A race between two identical requests is settled by the unique key: the
    loser rolls back its comment or ticket and reads the winner's row instead.
    """
    address = (from_email or '').strip().lower()
    key = message_key(address, message_id)

    if key:
        previous = InboundEmail.objects.select_related('ticket').filter(
            message_key=key,
        ).first()
        if previous is not None:
            return previous.ticket, previous.action, False

    try:
        # The savepoint lets a losing race roll back its own work and still
        # read the winning row in the same request.
        with transaction.atomic():
            ticket = find_reply_ticket(address, subject)
            if ticket is not None:
                add_reply(ticket, address, body)
                action = 'replied'
            else:
                ticket = Ticket.objects.create(
                    title=clean_subject(subject)[:255],
                    description=(body or '').strip() or '(No body)',
                    category='OTHER',
                    priority='MEDIUM',
                    is_public=True,
                    guest_email=address,
                    submitted_by=None,
                )
                action = 'created'

            if key:
                InboundEmail.objects.create(
                    message_key=key, ticket=ticket, action=action,
                )

            if action == 'created':
                # A reply must not answer itself, so only a new ticket gets
                # the confirmation. Wait for the commit: a rollback must not
                # leave a mail about a ticket that does not exist.
                transaction.on_commit(lambda: send_ticket_created_email(ticket))
    except IntegrityError:
        previous = InboundEmail.objects.select_related('ticket').filter(
            message_key=key,
        ).first()
        if previous is None:
            raise
        return previous.ticket, previous.action, False

    return ticket, action, True
