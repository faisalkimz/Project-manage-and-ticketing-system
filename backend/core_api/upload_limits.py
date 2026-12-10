"""Refuse a request body that is larger than the upload limit.

Django reads a request body into memory or a temp file and has no limit of its
own, so one account could fill the disk with a single upload. The check uses
``CONTENT_LENGTH``, which is also the number of body bytes the WSGI server
reads, so a client cannot send more than it declares.

Set ``MAX_UPLOAD_BYTES`` in the settings (or the environment) to change the
limit. The default is 25 MB.
"""
from django.conf import settings
from django.http import JsonResponse

DEFAULT_MAX_UPLOAD_BYTES = 25 * 1024 * 1024
BODY_METHODS = ('POST', 'PUT', 'PATCH')


def max_upload_bytes():
    return int(getattr(settings, 'MAX_UPLOAD_BYTES', DEFAULT_MAX_UPLOAD_BYTES))


class UploadSizeLimitMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method in BODY_METHODS:
            try:
                length = int(request.META.get('CONTENT_LENGTH') or 0)
            except (TypeError, ValueError):
                length = 0
            limit = max_upload_bytes()
            if length > limit:
                limit_mb = max(1, limit // (1024 * 1024))
                return JsonResponse(
                    {'detail': f'Upload is too large. The limit is {limit_mb} MB.'},
                    status=413,
                )
        return self.get_response(request)
