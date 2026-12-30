"""iOS push delivery through Apple Push Notification service (APNs).

The iOS app registers its APNs device token with the API through the
@capacitor/push-notifications plugin. Pending PushNotification rows are sent
to each active iOS device over HTTP/2 with a token-based auth key (.p8).
"""
import base64
import json
import logging
import time

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

REQUEST_TIMEOUT = 15
PRODUCTION_URL = 'https://api.push.apple.com'
SANDBOX_URL = 'https://api.sandbox.push.apple.com'
TOKEN_CACHE_KEY = 'notifications.apns.token'
# APNs tokens are valid for one hour. Apple rejects refreshes under 20 minutes.
TOKEN_CACHE_SECONDS = 3000
DEAD_TOKEN_REASONS = {'BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic'}

logger = logging.getLogger(__name__)


class ApnsPushError(Exception):
    """The APNs auth key could not be used, or Apple refused the request."""


def apns_config():
    """Return the APNs settings dict, or None when they are not configured."""
    auth_key = getattr(settings, 'APNS_AUTH_KEY', '').strip().replace('\\n', '\n')
    key_id = getattr(settings, 'APNS_KEY_ID', '').strip()
    team_id = getattr(settings, 'APNS_TEAM_ID', '').strip()
    if not (auth_key and key_id and team_id):
        return None
    return {
        'auth_key': auth_key,
        'key_id': key_id,
        'team_id': team_id,
        'topic': getattr(settings, 'APNS_TOPIC', '').strip() or 'com.mbabali.app',
        'use_sandbox': bool(getattr(settings, 'APNS_USE_SANDBOX', True)),
    }


def apns_config_status():
    enabled = apns_config() is not None
    return {
        'enabled': enabled,
        'message': '' if enabled else (
            'iOS push is not configured on this server. '
            'Set APNS_AUTH_KEY, APNS_KEY_ID and APNS_TEAM_ID.'
        ),
    }


def _b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def _provider_token(config, now):
    """Build or reuse the ES256 provider token that signs APNs requests."""
    cache_key = f'{TOKEN_CACHE_KEY}.{config["key_id"]}'
    cached = cache.get(cache_key)
    if cached:
        return cached
    header = {'alg': 'ES256', 'kid': config['key_id']}
    claims = {'iss': config['team_id'], 'iat': now}
    signing_input = '.'.join([
        _b64(json.dumps(header, separators=(',', ':')).encode('utf-8')),
        _b64(json.dumps(claims, separators=(',', ':')).encode('utf-8')),
    ])
    try:
        key = serialization.load_pem_private_key(
            config['auth_key'].encode('utf-8'), password=None,
        )
        if not isinstance(key, ec.EllipticCurvePrivateKey):
            raise ValueError('The key is not an EC private key.')
        signature = key.sign(signing_input.encode('ascii'), ec.ECDSA(hashes.SHA256()))
    except (ValueError, TypeError) as exc:
        raise ApnsPushError(f'The APNs auth key is not valid: {exc}')
    token = f'{signing_input}.{_b64(signature)}'
    cache.set(cache_key, token, timeout=TOKEN_CACHE_SECONDS)
    return token


def _payload(notification):
    frontend = getattr(settings, 'FRONTEND_URL', '').rstrip('/')
    payload = {
        str(key): str(value)
        for key, value in (notification.data or {}).items()
        if value is not None
    }
    payload['url'] = f'{frontend}/notifications'
    payload['aps'] = {
        'alert': {'title': notification.title, 'body': notification.body},
        'sound': 'default',
        'badge': 1,
    }
    return payload


def _post(url, headers, payload):
    """Send one HTTP/2 request to APNs. Tests replace this function."""
    with httpx.Client(http2=True, timeout=REQUEST_TIMEOUT) as client:
        return client.post(url, headers=headers, json=payload)


def _reason(response):
    try:
        body = response.json()
    except ValueError:
        return ''
    if not isinstance(body, dict):
        return ''
    return str(body.get('reason') or '')


def send_apns_push(device, notification):
    """Send one notification to one iOS device. Returns True on success."""
    config = apns_config()
    if config is None:
        return False
    try:
        provider_token = _provider_token(config, int(time.time()))
        base = SANDBOX_URL if config['use_sandbox'] else PRODUCTION_URL
        response = _post(
            f'{base}/3/device/{device.token}',
            {
                'authorization': f'bearer {provider_token}',
                'apns-topic': config['topic'],
                'apns-push-type': 'alert',
                'apns-priority': '10',
            },
            _payload(notification),
        )
    except (ApnsPushError, httpx.HTTPError) as exc:
        logger.warning('Push to iOS device %s failed: %s', device.pk, exc)
        return False
    if not response.is_success:
        reason = _reason(response)
        if response.status_code == 410 or reason in DEAD_TOKEN_REASONS:
            # The app was removed or the token is no longer valid. Stop sending.
            device.is_active = False
            device.save(update_fields=['is_active'])
        logger.warning(
            'APNs refused push to device %s: HTTP %s %s',
            device.pk, response.status_code, reason,
        )
        return False
    device.last_used = timezone.now()
    device.save(update_fields=['last_used'])
    return True
