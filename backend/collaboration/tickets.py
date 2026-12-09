"""Short-lived sign-in tickets for the browser event stream.

``EventSource`` cannot send an ``Authorization`` header, so the stream used to
carry the access token in its query string, where proxy logs and browser
history keep it. A ticket is instead signed, expires in 60 seconds and opens
nothing but the stream.
"""
from django.contrib.auth import get_user_model
from django.core import signing

STREAM_TICKET_SALT = 'collaboration.stream-ticket'
STREAM_TICKET_MAX_AGE = 60


def issue_stream_ticket(user):
    """Signed, short-lived ticket for ``user``'s own event stream."""
    return signing.dumps({'user': user.pk, 'scope': 'sse'}, salt=STREAM_TICKET_SALT)


def user_from_stream_ticket(ticket):
    """The active user a valid, unexpired ticket was issued to, else ``None``."""
    try:
        payload = signing.loads(
            ticket, salt=STREAM_TICKET_SALT, max_age=STREAM_TICKET_MAX_AGE,
        )
    except signing.BadSignature:
        return None
    if payload.get('scope') != 'sse':
        return None
    return get_user_model().objects.filter(
        pk=payload.get('user'), is_active=True,
    ).first()
