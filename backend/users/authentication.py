"""JWT and personal API key authentication.

Both paths apply the same IP allowlists as the login paths. SecurityMiddleware
only sees session-authenticated requests because it runs before DRF's
authentication, so bearer-token and API-key calls need their own check.
"""
from django.utils import timezone
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication

from .models import ApiToken
from .security import get_client_ip, ip_allowlist_allows


class PersonalTokenAuthentication(BaseAuthentication):
    """Accept a personal API key in X-API-Key or ``Authorization: Api-Key``."""

    keyword = 'api-key'

    def _raw_key(self, request):
        raw = request.META.get('HTTP_X_API_KEY')
        if raw:
            return raw.strip()
        header = request.META.get('HTTP_AUTHORIZATION', '')
        parts = header.split()
        if len(parts) == 2 and parts[0].lower() == self.keyword:
            return parts[1].strip()
        return ''

    def authenticate(self, request):
        raw = self._raw_key(request)
        if not raw:
            return None
        token = ApiToken.objects.select_related('user').filter(
            key_hash=ApiToken.hash_key(raw),
        ).first()
        if token is None or not token.user.is_active:
            raise AuthenticationFailed('Invalid API key.')
        user = token.user
        if not ip_allowlist_allows(user, get_client_ip(request)):
            raise PermissionDenied('Access denied from this IP address.')
        ApiToken.objects.filter(pk=token.pk).update(last_used_at=timezone.now())
        return (user, token)

    def authenticate_header(self, request):
        return 'Api-Key'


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
