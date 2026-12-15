from rest_framework.throttling import SimpleRateThrottle

from users.security import get_client_ip


class PublicFormThrottle(SimpleRateThrottle):
    """Limit public form submissions per client address."""

    scope = 'public_form'

    def get_cache_key(self, request, view):
        return self.cache_format % {
            'scope': self.scope,
            'ident': get_client_ip(request),
        }
