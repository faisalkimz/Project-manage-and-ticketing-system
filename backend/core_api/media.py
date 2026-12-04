"""Permission-checked serving for uploaded files.

``MEDIA_ROOT`` used to be mounted with ``django.conf.urls.static``, so anyone
holding (or guessing) an attachment or document URL could download it without
signing in. Every request for an uploaded file is now resolved back to the row
that owns it and checked with the same visibility rule the list endpoints use.

File links are opened by the browser directly (a plain ``<a href>``), which
cannot send the JWT header, so serializers hand out a URL carrying a
short-lived signed token identifying the viewer. The permission check still
runs on every request against the live database, so losing access to the
target object also loses access to its file.
"""
import mimetypes
import os
from urllib.parse import quote

from django.conf import settings
from django.core import signing
from django.http import FileResponse, Http404, JsonResponse
from django.utils._os import safe_join

SIGNING_SALT = 'protected-media'
TOKEN_MAX_AGE = 60 * 60 * 8  # eight hours

# Uploads that are not tied to a private object: avatars and company branding.
PUBLIC_PREFIXES = ('company_logos/', 'profile_images/', 'profiles/')


def media_url(name, user=None, request=None):
    """Absolute/media URL for a stored file, carrying a signed viewer token."""
    if not name:
        return None
    url = f'{settings.MEDIA_URL}{quote(name)}'
    if user is not None and getattr(user, 'is_authenticated', False):
        token = signing.dumps({'path': name, 'user': user.pk}, salt=SIGNING_SALT)
        url = f'{url}?t={token}'
    if request is not None:
        return request.build_absolute_uri(url)
    return url


def _token_viewer(request, path):
    """The user a signed file URL was issued to, if the token still matches."""
    raw = request.GET.get('t')
    if not raw:
        return None
    try:
        payload = signing.loads(raw, salt=SIGNING_SALT, max_age=TOKEN_MAX_AGE)
    except signing.BadSignature:
        return None
    if payload.get('path') != path:
        return None

    from django.contrib.auth import get_user_model

    user = get_user_model().objects.filter(
        pk=payload.get('user'), is_active=True
    ).first()
    return user


def _authenticated_user(request):
    """JWT or session user, for requests made by the app itself."""
    from rest_framework_simplejwt.authentication import JWTAuthentication

    try:
        result = JWTAuthentication().authenticate(request)
        if result:
            return result[0]
    except Exception:
        pass
    user = getattr(request, 'user', None)
    if user is not None and user.is_authenticated:
        return user
    return None


def _can_view(user, path):
    """Whether this user may download the file at ``path`` (relative to MEDIA_ROOT)."""
    from django.db.models import Q

    from activity.access import visible_content_filter
    from activity.models import Attachment
    from collaboration.models import ChatMessage, DirectMessage
    from knowledge.models import Document

    if path.startswith('attachments/'):
        return Attachment.objects.filter(file=path).filter(
            visible_content_filter(user)
        ).exists()
    if path.startswith('documents/'):
        return Document.objects.filter(file=path).filter(
            Q(is_public=True) | Q(uploaded_by=user) | Q(allowed_users=user)
        ).distinct().exists()
    if path.startswith('chat_files/'):
        return ChatMessage.objects.filter(file=path).filter(
            visible_content_filter(user)
        ).exists()
    if path.startswith('dm_files/'):
        return DirectMessage.objects.filter(file=path).filter(
            Q(sender=user) | Q(recipient=user)
        ).exists()
    if path.startswith('compliance_reports/'):
        from audit.models import ComplianceReport

        return user.is_superuser or ComplianceReport.objects.filter(
            file_path=path, generated_by=user
        ).exists()
    return False


def _serve(path):
    full_path = safe_join(str(settings.MEDIA_ROOT), path)
    if not os.path.isfile(full_path):
        raise Http404('File not found.')
    content_type = mimetypes.guess_type(full_path)[0] or 'application/octet-stream'
    # FileResponse closes the handle once the response has been sent.
    return FileResponse(open(full_path, 'rb'), content_type=content_type)


def protected_media(request, path):
    """Serve /media/<path> only to viewers allowed to see the owning object."""
    if path.startswith(PUBLIC_PREFIXES):
        return _serve(path)

    user = _authenticated_user(request) or _token_viewer(request, path)
    if user is None:
        return JsonResponse({'detail': 'Authentication required.'}, status=401)
    if not _can_view(user, path):
        # Same response as a missing file: do not confirm that it exists.
        raise Http404('File not found.')
    return _serve(path)
