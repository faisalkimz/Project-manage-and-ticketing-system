"""Native mobile push delivery for Android and iOS.

The Android and iOS apps register their device token with the API through the
@capacitor/push-notifications plugin. Pending PushNotification rows go to
Android through Firebase Cloud Messaging (HTTP v1) and to iOS through APNs.
"""
import base64
import json
import logging
import time

import requests
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from django.conf import settings
from django.core.cache import cache

from .apns import apns_config, send_apns_push
from .models import UserDeviceToken

FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
FCM_TOKEN_URL = 'https://oauth2.googleapis.com/token'
FCM_SEND_URL = 'https://fcm.googleapis.com/v1/projects/{project_id}/messages:send'
REQUEST_TIMEOUT = 15
TOKEN_CACHE_KEY = 'notifications.native_push.token'
MOBILE_PLATFORMS = (UserDeviceToken.Platform.ANDROID, UserDeviceToken.Platform.IOS)

logger = logging.getLogger(__name__)


class NativePushError(Exception):
    """The FCM service account could not be used, or Google refused it."""


def service_account():
    """Return the FCM service account dict, or None when it is not configured."""
    raw = getattr(settings, 'FCM_SERVICE_ACCOUNT_JSON', '').strip()
    if not raw:
        return None
    try:
        data = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None
    if not (data.get('client_email') and data.get('private_key') and data.get('project_id')):
        return None
    return data


def native_push_config_status():
    android = service_account() is not None
    ios = apns_config() is not None
    return {
        'enabled': android or ios,
        'android': {
            'enabled': android,
            'message': '' if android else (
                'Android push is not configured on this server. '
                'Set FCM_SERVICE_ACCOUNT_JSON.'
            ),
        },
        'ios': {
            'enabled': ios,
            'message': '' if ios else (
                'iOS push is not configured on this server. '
                'Set APNS_AUTH_KEY, APNS_KEY_ID and APNS_TEAM_ID.'
            ),
        },
        'message': '' if (android or ios) else (
            'Native push is not configured on this server. Set '
            'FCM_SERVICE_ACCOUNT_JSON for Android and APNS_AUTH_KEY, '
            'APNS_KEY_ID and APNS_TEAM_ID for iOS.'
        ),
    }


def platform_push_status(platform):
    """Return the push setup state for one mobile platform."""
    status_data = native_push_config_status()
    return status_data['ios' if platform == UserDeviceToken.Platform.IOS else 'android']


def active_devices(user):
    return UserDeviceToken.objects.filter(
        user=user, platform__in=MOBILE_PLATFORMS, is_active=True,
    )


def validate_device(data):
    """Return (token, platform) or raise ValueError."""
    if not isinstance(data, dict):
        raise ValueError('Device data must be an object.')
    token = str(data.get('token') or '').strip()
    platform = str(data.get('platform') or '').strip().upper()
    if platform not in MOBILE_PLATFORMS:
        raise ValueError('Platform must be ANDROID or IOS.')
    if not token or len(token) > 2000:
        raise ValueError('Device token is missing or too long.')
    if platform == UserDeviceToken.Platform.IOS:
        token = token.upper()
        if len(token) != 64 or any(char not in '0123456789ABCDEF' for char in token):
            raise ValueError('iOS device token must be 64 hex characters.')
    return token, platform


def save_device_token(user, data):
    token, platform = validate_device(data)
    device, _ = UserDeviceToken.objects.update_or_create(
        token=token,
        defaults={
            'user': user,
            'platform': platform,
            'p256dh': '',
            'auth': '',
            'is_active': True,
        },
    )
    return device


def remove_device_token(user, token):
    token = str(token or '').strip()
    if not token:
        return 0
    deleted, _ = UserDeviceToken.objects.filter(
        user=user, token=token, platform__in=MOBILE_PLATFORMS,
    ).delete()
    return deleted


def _b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def _signed_assertion(account, now):
    header = {'alg': 'RS256', 'typ': 'JWT'}
    claims = {
        'iss': account['client_email'],
        'scope': FCM_SCOPE,
        'aud': account.get('token_uri') or FCM_TOKEN_URL,
        'iat': now,
        'exp': now + 3600,
    }
    signing_input = '.'.join([
        _b64(json.dumps(header, separators=(',', ':')).encode('utf-8')),
        _b64(json.dumps(claims, separators=(',', ':')).encode('utf-8')),
    ])
    try:
        key = serialization.load_pem_private_key(
            account['private_key'].encode('utf-8'), password=None,
        )
        signature = key.sign(signing_input.encode('ascii'), padding.PKCS1v15(), hashes.SHA256())
    except (ValueError, TypeError) as exc:
        raise NativePushError(f'The FCM service account key is not valid: {exc}')
    return f'{signing_input}.{_b64(signature)}'


def _access_token(account):
    """Swap the service account JWT for a short-lived Google access token."""
    cache_key = f'{TOKEN_CACHE_KEY}.{account["client_email"]}'
    cached = cache.get(cache_key)
    if cached:
        return cached
    now = int(time.time())
    token_url = account.get('token_uri') or FCM_TOKEN_URL
    try:
        response = requests.post(token_url, data={
            'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            'assertion': _signed_assertion(account, now),
        }, timeout=REQUEST_TIMEOUT)
    except requests.RequestException as exc:
        raise NativePushError(f'Could not reach Google sign-in: {exc}')
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not response.ok or not isinstance(body, dict) or not body.get('access_token'):
        error = body.get('error_description') or body.get('error') if isinstance(body, dict) else ''
        raise NativePushError(
            f'Google refused the FCM service account: {error or f"HTTP {response.status_code}"}'
        )
    try:
        expires_in = int(body.get('expires_in') or 3600)
    except (TypeError, ValueError):
        expires_in = 3600
    cache.set(cache_key, body['access_token'], timeout=max(60, expires_in - 120))
    return body['access_token']


def _message(device, notification):
    frontend = getattr(settings, 'FRONTEND_URL', '').rstrip('/')
    data = {
        str(key): str(value)
        for key, value in (notification.data or {}).items()
        if value is not None
    }
    data['url'] = f'{frontend}/notifications'
    return {
        'message': {
            'token': device.token,
            'notification': {
                'title': notification.title,
                'body': notification.body,
            },
            'data': data,
            'android': {
                'priority': 'HIGH',
                'notification': {'sound': 'default'},
            },
        },
    }


def _error_code(response):
    try:
        body = response.json()
    except ValueError:
        return ''
    error = body.get('error') if isinstance(body, dict) else None
    if not isinstance(error, dict):
        return ''
    for detail in error.get('details') or []:
        if isinstance(detail, dict) and detail.get('errorCode'):
            return str(detail['errorCode'])
    return str(error.get('status') or '')


def send_device_push(device, notification):
    """Send one notification to one mobile device. Returns True on success."""
    if device.platform == UserDeviceToken.Platform.IOS:
        return send_apns_push(device, notification)
    account = service_account()
    if account is None:
        return False
    try:
        access_token = _access_token(account)
        response = requests.post(
            FCM_SEND_URL.format(project_id=account['project_id']),
            headers={
                'Authorization': f'Bearer {access_token}',
                'Content-Type': 'application/json',
            },
            json=_message(device, notification),
            timeout=REQUEST_TIMEOUT,
        )
    except (NativePushError, requests.RequestException) as exc:
        logger.warning('Push to device %s failed: %s', device.pk, exc)
        return False
    if not response.ok:
        if response.status_code == 404 or _error_code(response) == 'UNREGISTERED':
            # The app was removed or the token was refreshed. Stop sending.
            device.is_active = False
            device.save(update_fields=['is_active'])
        logger.warning(
            'FCM refused push to device %s: HTTP %s %s',
            device.pk, response.status_code, _error_code(response),
        )
        return False
    device.save(update_fields=['last_used'])
    return True
