"""JWT authentication that applies the same IP allowlists as the login paths.

SecurityMiddleware only sees session-authenticated requests because it runs
before DRF's authentication, so bearer-token calls need their own check.
"""
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication

from .security import get_client_ip, ip_allowlist_allows


class IPAllowlistJWTAuthentication(JWTAuthentication):
    """Refuse a valid token presented from an address the user may not use."""

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        user, _ = result
        if not ip_allowlist_allows(user, get_client_ip(request)):
            raise PermissionDenied('Access denied from this IP address.')
        return result
