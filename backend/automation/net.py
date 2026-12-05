"""Outbound URL policy for caller-supplied webhook targets.

Webhook test calls and Slack dispatches make the server issue HTTP requests to
a URL the client chose. Without a check, that is a server-side request forgery
primitive: an authenticated user could probe loopback services, cloud metadata
endpoints (169.254.169.254) or RFC1918 hosts that are not reachable from the
public internet. Every caller-supplied URL is screened here first.
"""
import ipaddress
import socket
from urllib.parse import urlsplit

from rest_framework.exceptions import ValidationError

ALLOWED_SCHEMES = ('http', 'https')
BLOCKED_HOSTNAMES = {
    'localhost',
    'localhost.localdomain',
    'metadata',
    'metadata.google.internal',
    'metadata.goog',
}
BLOCKED_HOST_SUFFIXES = ('.localhost', '.local', '.internal', '.localdomain', '.home.arpa')
MAX_URL_LENGTH = 2048


def _is_blocked_address(ip):
    """Reject everything that is not a normal public unicast address."""
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_outbound_url(url, resolve_hostname=True):
    """Return a cleaned URL, or raise ValidationError (HTTP 400) if it is unsafe.

    Checked here: scheme, hostname and, when given, literal IP addresses.
    With `resolve_hostname` (the delivery path) the name is also resolved and
    *every* returned address is checked, so a name pointing at 127.0.0.1 or a
    private range cannot slip through. Registration skips resolution so a slow
    or not-yet-live host does not block saving the webhook.
    """
    if not url or not isinstance(url, str):
        raise ValidationError('A webhook URL is required.')

    url = url.strip()
    if len(url) > MAX_URL_LENGTH:
        raise ValidationError('The webhook URL is too long.')

    parts = urlsplit(url)
    scheme = (parts.scheme or '').lower()
    if scheme not in ALLOWED_SCHEMES:
        raise ValidationError('The webhook URL must use http or https.')

    hostname = (parts.hostname or '').lower().rstrip('.')
    if not hostname:
        raise ValidationError('The webhook URL must include a host.')
    if hostname in BLOCKED_HOSTNAMES or hostname.endswith(BLOCKED_HOST_SUFFIXES):
        raise ValidationError('The webhook URL must point to a public host.')

    try:
        literal_ip = ipaddress.ip_address(hostname)
    except ValueError:
        literal_ip = None
    if literal_ip is not None:
        if _is_blocked_address(literal_ip):
            raise ValidationError('The webhook URL must point to a public address.')
        return url

    if not resolve_hostname:
        return url

    port = parts.port or (443 if scheme == 'https' else 80)
    try:
        infos = socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP)
    except OSError:
        raise ValidationError('The webhook host could not be resolved.')

    addresses = {info[4][0].split('%')[0] for info in infos if info[4]}
    if not addresses:
        raise ValidationError('The webhook host could not be resolved.')
    for address in addresses:
        try:
            resolved = ipaddress.ip_address(address)
        except ValueError:
            raise ValidationError('The webhook host could not be resolved.')
        if _is_blocked_address(resolved):
            raise ValidationError('The webhook URL must point to a public address.')

    return url
