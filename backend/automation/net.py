"""Outbound URL policy for caller-supplied webhook targets.

Webhook test calls and Slack dispatches make the server issue HTTP requests to
a URL the client chose. Without a check, that is a server-side request forgery
primitive: an authenticated user could probe loopback services, cloud metadata
endpoints (169.254.169.254) or RFC1918 hosts that are not reachable from the
public internet. Every caller-supplied URL is screened here first.

There are two entry points because registration and delivery need different
amounts of work:

* `validate_outbound_url` decides everything that needs no network access
  (scheme, hostname blocklist, literal IPs). Saving a webhook must not depend on
  DNS, so a slow or not-yet-live host can still be registered.
* `validate_delivery_url` adds DNS and rejects a name that resolves to *any*
  non-public address. Every outbound request runs this immediately beforehand.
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
    """Reject anything that is not a routable public unicast address.

    `is_global` already covers loopback, RFC1918, link-local, reserved and
    unspecified space plus carrier-grade NAT (100.64.0.0/10). Multicast counts
    as "global" in `ipaddress`, so it is called out separately.
    """
    return not ip.is_global or ip.is_multicast


def _screen(url):
    """Run the offline checks; return (clean_url, parts, hostname, literal_ip)."""
    if not url or not isinstance(url, str):
        raise ValidationError('A webhook URL is required.')

    url = url.strip()
    if len(url) > MAX_URL_LENGTH:
        raise ValidationError('The webhook URL is too long.')

    parts = urlsplit(url)
    scheme = (parts.scheme or '').lower()
    if scheme not in ALLOWED_SCHEMES:
        raise ValidationError('The webhook URL must use http or https.')

    try:
        hostname = (parts.hostname or '').lower().rstrip('.')
        parts.port  # noqa: B018 - raises ValueError on a malformed port
    except ValueError:
        raise ValidationError('The webhook URL is not valid.')

    if not hostname:
        raise ValidationError('The webhook URL must include a host.')
    if hostname in BLOCKED_HOSTNAMES or hostname.endswith(BLOCKED_HOST_SUFFIXES):
        raise ValidationError('The webhook URL must point to a public host.')

    try:
        literal_ip = ipaddress.ip_address(hostname)
    except ValueError:
        literal_ip = None
    if literal_ip is not None and _is_blocked_address(literal_ip):
        raise ValidationError('The webhook URL must point to a public address.')

    return url, parts, hostname, literal_ip


def validate_outbound_url(url):
    """Registration-time check: no DNS is consulted. Returns the cleaned URL."""
    return _screen(url)[0]


def validate_delivery_url(url):
    """Delivery-time check: the offline checks plus every address the host resolves to."""
    url, parts, hostname, literal_ip = _screen(url)
    if literal_ip is not None:
        return url

    port = parts.port or (443 if parts.scheme.lower() == 'https' else 80)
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
