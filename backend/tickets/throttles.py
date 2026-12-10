from rest_framework.throttling import SimpleRateThrottle


class PublicSubmitThrottle(SimpleRateThrottle):
    """Limit the public ticket form per client IP address."""

    scope = 'public_submit'

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            # No client address: do not put every caller in one bucket.
            return None
        return self.cache_format % {'scope': self.scope, 'ident': ident}
