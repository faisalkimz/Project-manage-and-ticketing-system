"""Client-IP resolution shared by the login, token auth and session paths.

``X-Forwarded-For`` is attacker-controlled unless the request really arrived
through a proxy we operate, so only addresses/CIDRs listed in
``TRUSTED_PROXY_IPS`` may supply it. The default empty list ignores the header
and ``REMOTE_ADDR`` is authoritative.
"""
import ipaddress

from django.conf import settings

# Stand-in for an address we cannot parse. It is never loopback, so it cannot
# pick up the loopback exemption the allowlist checks grant local access.
UNKNOWN_IP = '0.0.0.0'


def _parse(address):
    try:
        return ipaddress.ip_address((address or '').strip())
    except ValueError:
        return None


def _trusted_networks():
    networks = []
    for entry in getattr(settings, 'TRUSTED_PROXY_IPS', []):
        try:
            networks.append(ipaddress.ip_network(str(entry).strip(), strict=False))
        except ValueError:
            continue
    return networks


def get_client_ip(request):
    """Return the address the request really came from.

    The direct peer is authoritative unless it is a trusted proxy; then
    ``X-Forwarded-For`` is walked right to left and the first hop that is not
    itself a trusted proxy wins. An unparseable address anywhere fails closed.
    """
    remote = _parse(request.META.get('REMOTE_ADDR'))
    if remote is None:
        return UNKNOWN_IP

    networks = _trusted_networks()
    if not any(remote in network for network in networks):
        return str(remote)

    hops = request.META.get('HTTP_X_FORWARDED_FOR', '').split(',')
    for hop in reversed([hop.strip() for hop in hops if hop.strip()]):
        candidate = _parse(hop)
        if candidate is None:
            return UNKNOWN_IP
        if not any(candidate in network for network in networks):
            return str(candidate)
    return str(remote)


LOOPBACK_IPS = frozenset({'127.0.0.1', '::1', 'localhost'})


def ip_allowlist_allows(user, ip):
    """Whether the user's own and their company's IP allowlists admit ``ip``.

    The password login, social login and token authentication paths all call
    this, so every way into the API applies one rule: a user-level list exempts
    loopback for local access, a company-level list is mandatory everywhere.
    """
    if (
        user.enforce_ip_whitelist
        and user.ip_whitelist
        and ip not in user.ip_whitelist
        and ip not in LOOPBACK_IPS
    ):
        return False
    enterprise = user.enterprise
    if enterprise and enterprise.enforce_ip_whitelist and ip not in enterprise.ip_whitelist:
        return False
    return True
