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
* `delivery_target` adds DNS and rejects a name that resolves to *any*
  non-public address. Every outbound request runs this immediately beforehand,
  and then connects to an address that check approved rather than resolving
  the name again: otherwise a second answer could point the delivery at a
  private host between the check and the connect (DNS rebinding).
"""
import ipaddress
import socket
from collections import namedtuple
from urllib.parse import urlsplit

import requests
from requests.adapters import HTTPAdapter
from rest_framework.exceptions import ValidationError
from urllib3.exceptions import ConnectTimeoutError, MaxRetryError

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


class _PinnedAddressAdapter(HTTPAdapter):
    """Open the connection to one approved address while keeping the URL's name.

    The request keeps its original URL, `Host` header and TLS identity, so
    name-based routing and certificate validation still work; only the socket
    destination is pinned, which is what stops a changed DNS answer from
    steering the request somewhere the check never approved.
    """

    def __init__(self, hostname, address, **kwargs):
        self._hostname = hostname
        self._address = address
        super().__init__(**kwargs)

    def get_connection_with_tls_context(self, request, verify, proxies=None, cert=None):
        parts = urlsplit(request.url)
        scheme = (parts.scheme or 'http').lower()
        port = parts.port or (443 if scheme == 'https' else 80)
        pool_kwargs = {}
        if scheme == 'https':
            # SNI and certificate checks still use the hostname, not the address.
            pool_kwargs = {'server_hostname': self._hostname, 'assert_hostname': self._hostname}
        return self.poolmanager.connection_from_host(
            self._address, port=port, scheme=scheme, pool_kwargs=pool_kwargs
        )


def _could_not_connect(error):
    """True when the socket was never opened, so a retry cannot send the payload twice.

    requests reports a refused or timed-out connect and a connection that died
    after the request was written as the same `ConnectionError`, so the cause
    has to be inspected before an attempt is repeated against another address.
    """
    if isinstance(error, requests.ConnectTimeout):
        return True
    cause = error.args[0] if error.args else None
    return isinstance(cause, MaxRetryError) and isinstance(cause.reason, ConnectTimeoutError)


class DeliveryTarget(namedtuple('DeliveryTarget', 'url hostname addresses')):
    """A URL that passed the delivery check, and the addresses it was cleared for."""

    __slots__ = ()

    @property
    def host_header(self):
        """The `Host` the endpoint expects, which is the name and not an address."""
        parts = urlsplit(self.url)
        host = f'[{self.hostname}]' if ':' in self.hostname else self.hostname
        default_port = 443 if (parts.scheme or '').lower() == 'https' else 80
        return host if parts.port in (None, default_port) else f'{host}:{parts.port}'

    def post(self, **kwargs):
        """POST to the URL over an approved address, never following a redirect.

        Every address was cleared by the check, so one that cannot be reached is
        skipped for the next, as the platform resolver would have been free to
        do. Only a failure to open the connection moves on, so an attempt that
        may already have carried the payload is never made a second time.
        """
        headers = dict(kwargs.pop('headers', None) or {})
        if not any(name.lower() == 'host' for name in headers):
            # Otherwise the standard library would advertise the pinned address.
            headers['Host'] = self.host_header

        for attempt, address in enumerate(self.addresses, start=1):
            try:
                return self._post_to(address, headers, **kwargs)
            except requests.ConnectionError as error:
                if attempt == len(self.addresses) or not _could_not_connect(error):
                    raise

    def _post_to(self, address, headers, **kwargs):
        scheme = (urlsplit(self.url).scheme or 'http').lower()
        session = requests.Session()
        # A proxy taken from the environment would resolve the name itself,
        # which is exactly the request the pin exists to prevent.
        session.trust_env = False
        session.mount(f'{scheme}://', _PinnedAddressAdapter(self.hostname, address))
        try:
            return session.post(self.url, headers=headers, allow_redirects=False, **kwargs)
        finally:
            session.close()


def delivery_target(url):
    """Delivery-time check: the offline checks plus every address the host resolves to.

    Returns the URL with the one address the request must connect to, so the
    caller pins it instead of resolving the name a second time.
    """
    url, parts, hostname, literal_ip = _screen(url)
    if literal_ip is not None:
        return DeliveryTarget(url, hostname, (str(literal_ip),))

    port = parts.port or (443 if parts.scheme.lower() == 'https' else 80)
    try:
        infos = socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP)
    except OSError:
        raise ValidationError('The webhook host could not be resolved.')

    addresses = sorted({info[4][0].split('%')[0] for info in infos if info[4]})
    if not addresses:
        raise ValidationError('The webhook host could not be resolved.')
    for address in addresses:
        try:
            resolved = ipaddress.ip_address(address)
        except ValueError:
            raise ValidationError('The webhook host could not be resolved.')
        if _is_blocked_address(resolved):
            raise ValidationError('The webhook URL must point to a public address.')

    return DeliveryTarget(url, hostname, tuple(addresses))
