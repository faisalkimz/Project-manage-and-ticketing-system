from django.http import HttpResponseForbidden

from .security import get_client_ip


class SecurityMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.user.is_authenticated:
            error = self.check_ip_whitelist(request)
            if error:
                return error

        return self.get_response(request)

    def check_ip_whitelist(self, request):
        ip = get_client_ip(request)

        # Check Enterprise Whitelist
        if request.user.enterprise and request.user.enterprise.enforce_ip_whitelist:
            if ip not in request.user.enterprise.ip_whitelist:
                return HttpResponseForbidden("Access Denied: IP not authorized by organization")

        # Check User Whitelist
        if request.user.enforce_ip_whitelist:
            if ip not in request.user.ip_whitelist:
                return HttpResponseForbidden("Access Denied: IP not authorized")
        return None
