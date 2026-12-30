"""Web Push delivery with VAPID keys.

The browser subscribes through a service worker and sends its endpoint and
keys to the API. Requests queue a PushNotification row. The scheduler runs
``send_queued_push`` to deliver pending rows with ``pywebpush``.
"""
import json
import logging
from urllib.parse import urlparse

from django.conf import settings
from django.utils import timezone
from pywebpush import WebPushException, webpush

from .models import PushNotification, UserDeviceToken
from .native_push import (
    active_devices, native_push_config_status, send_device_push,
)

logger = logging.getLogger(__name__)

# Status codes from the push service that mean the subscription is gone.
EXPIRED_STATUS_CODES = {404, 410}


def push_config_status():
    public_key = getattr(settings, 'VAPID_PUBLIC_KEY', '')
    private_key = getattr(settings, 'VAPID_PRIVATE_KEY', '')
    enabled = bool(public_key and private_key)
    return {
        'enabled': enabled,
        'public_key': public_key if enabled else '',
        'message': '' if enabled else (
            'Web push is not configured on this server. '
            'Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.'
        ),
    }


def active_subscriptions(user):
    return UserDeviceToken.objects.filter(
        user=user,
        platform=UserDeviceToken.Platform.WEB,
        is_active=True,
    ).exclude(p256dh='', auth='')


def has_push_targets(user):
    """True when the user has an active browser or mobile push target."""
    return active_subscriptions(user).exists() or active_devices(user).exists()


def validate_subscription(data):
    """Return (endpoint, p256dh, auth) or raise ValueError."""
    if not isinstance(data, dict):
        raise ValueError('Subscription data must be an object.')
    endpoint = str(data.get('endpoint') or '').strip()
    keys = data.get('keys') or {}
    if not isinstance(keys, dict):
        raise ValueError('Subscription keys must be an object.')
    p256dh = str(keys.get('p256dh') or '').strip()
    auth = str(keys.get('auth') or '').strip()
    if not endpoint or not p256dh or not auth:
        raise ValueError('Subscription needs endpoint, keys.p256dh and keys.auth.')
    parsed = urlparse(endpoint)
    if parsed.scheme != 'https' or not parsed.netloc:
        raise ValueError('Subscription endpoint must be an https URL.')
    if len(endpoint) > 2000 or len(p256dh) > 255 or len(auth) > 255:
        raise ValueError('Subscription data is too long.')
    return endpoint, p256dh, auth


def save_subscription(user, data):
    endpoint, p256dh, auth = validate_subscription(data)
    subscription, _ = UserDeviceToken.objects.update_or_create(
        token=endpoint,
        defaults={
            'user': user,
            'platform': UserDeviceToken.Platform.WEB,
            'p256dh': p256dh,
            'auth': auth,
            'is_active': True,
        },
    )
    return subscription


def remove_subscription(user, endpoint):
    endpoint = str(endpoint or '').strip()
    if not endpoint:
        return 0
    deleted, _ = UserDeviceToken.objects.filter(
        user=user, token=endpoint, platform=UserDeviceToken.Platform.WEB,
    ).delete()
    return deleted


def _subscription_info(subscription):
    return {
        'endpoint': subscription.token,
        'keys': {'p256dh': subscription.p256dh, 'auth': subscription.auth},
    }


def _payload(notification):
    frontend = getattr(settings, 'FRONTEND_URL', '').rstrip('/')
    return json.dumps({
        'title': notification.title,
        'body': notification.body,
        'url': f'{frontend}/notifications',
        'data': notification.data or {},
    })


def send_push(subscription, notification):
    """Send one notification to one browser subscription."""
    try:
        webpush(
            subscription_info=_subscription_info(subscription),
            data=_payload(notification),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={'sub': settings.VAPID_SUBJECT},
            timeout=10,
        )
    except WebPushException as exc:
        status_code = getattr(exc.response, 'status_code', None)
        if status_code in EXPIRED_STATUS_CODES:
            # The browser dropped this subscription. Stop sending to it.
            subscription.is_active = False
            subscription.save(update_fields=['is_active'])
        logger.warning('Push to subscription %s failed: %s', subscription.pk, exc)
        return False
    except Exception as exc:
        logger.warning('Push to subscription %s failed: %s', subscription.pk, exc)
        return False
    subscription.save(update_fields=['last_used'])
    return True


def deliver_notification(notification):
    """Send one notification to every active browser and mobile device.

    Return the counts of (sent, failed) device deliveries.
    """
    sent = failed = 0
    for subscription in active_subscriptions(notification.recipient):
        if send_push(subscription, notification):
            sent += 1
        else:
            failed += 1
    if native_push_config_status()['enabled']:
        for device in active_devices(notification.recipient):
            if send_device_push(device, notification):
                sent += 1
            else:
                failed += 1
    if sent:
        notification.status = PushNotification.Status.SENT
        notification.sent_at = timezone.now()
    else:
        notification.status = PushNotification.Status.FAILED
    notification.save(update_fields=['status', 'sent_at'])
    return sent, failed


def send_test_push(user):
    """Create and send a test notification to the caller's browsers."""
    notification = PushNotification.objects.create(
        recipient=user,
        title='Kimz PMS test notification',
        body='Push notifications are active on this device.',
        data={'url': '/notifications'},
    )
    sent, failed = deliver_notification(notification)
    return {'sent': sent, 'failed': failed, 'status': notification.status}


def deliver_due(limit=50):
    """Send pending push notifications. Return (sent, failed) row counts."""
    if not push_config_status()['enabled'] and not native_push_config_status()['enabled']:
        return 0, 0
    due = list(
        PushNotification.objects.filter(
            status=PushNotification.Status.PENDING,
        ).select_related('recipient').order_by('created_at')[:limit]
    )
    sent = failed = 0
    for notification in due:
        if not notification.recipient.push_notifications:
            notification.status = PushNotification.Status.FAILED
            notification.save(update_fields=['status'])
            failed += 1
            continue
        sent_devices, _ = deliver_notification(notification)
        if sent_devices:
            sent += 1
        else:
            failed += 1
    return sent, failed
