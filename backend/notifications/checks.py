"""Django system checks for email delivery configuration."""

from django.conf import settings
from django.core.checks import Warning, register


@register()
def email_delivery_check(app_configs, **kwargs):
    issues = []
    if not getattr(settings, 'DEBUG', False):
        if getattr(settings, 'EMAIL_USES_CONSOLE', False):
            issues.append(
                'EMAIL_BACKEND is the console backend in production (DEBUG=False); '
                'invites and password resets will never reach inboxes. '
                'Set EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend and '
                'EMAIL_HOST/EMAIL_HOST_USER/EMAIL_HOST_PASSWORD.'
            )
        elif getattr(settings, 'EMAIL_BACKEND', '') == 'django.core.mail.backends.smtp.EmailBackend' and not getattr(settings, 'EMAIL_SMTP_CONFIGURED', False):
            issues.append(
                'SMTP backend selected but EMAIL_HOST_USER/EMAIL_HOST_PASSWORD are empty; '
                'authentication will fail and emails will not be delivered.'
            )
    if getattr(settings, 'DEFAULT_FROM_EMAIL', '') == 'noreply@kimz-pms.local' and not getattr(settings, 'DEBUG', False):
        issues.append(
            'DEFAULT_FROM_EMAIL is still the placeholder "noreply@kimz-pms.local"; '
            'set it to a real sender address for your domain.'
        )
    return [Warning(msg, id='notifications.W001') for msg in issues]