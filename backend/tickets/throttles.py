from rest_framework.throttling import SimpleRateThrottle

from users.security import get_client_ip


class PublicSubmitThrottle(SimpleRateThrottle):
    """Limit the public ticket form per client address."""

    scope = 'public_submit'

    def get_cache_key(self, request, view):
        # get_client_ip honours TRUSTED_PROXY_IPS, so X-Forwarded-For only counts
        # when the request really came through one of our proxies.
        return self.cache_format % {
            'scope': self.scope,
            'ident': get_client_ip(request),
        }
