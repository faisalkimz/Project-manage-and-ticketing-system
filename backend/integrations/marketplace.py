"""Build the app directory from real connections and server settings.

The directory only lists features that exist in this code base. Each app shows
its real state: connected (the caller's company has an active connection), not
connected, ready to use (no credentials needed), or needs server setup.
"""
from django.conf import settings

from .models import (
    CalendarConnection, DropboxConnection, GoogleDriveConnection,
    RepositoryConnection, SlackConnection, TeamsConnection,
)


def _repo_connected(provider, company):
    qs = RepositoryConnection.objects.filter(provider=provider, is_active=True)
    if company is not None:
        return qs.filter(enterprise=company).exists()
    return qs.filter(enterprise__isnull=True).exists()


def _company_connected(model, company):
    if company is not None:
        return model.objects.filter(enterprise=company, is_active=True).exists()
    return model.objects.filter(enterprise__isnull=True, is_active=True).exists()


def build_marketplace(user):
    company = user.enterprise
    apps = []

    def add(slug, name, category, summary, capabilities, status, connect_path, setup=''):
        apps.append({
            'slug': slug,
            'name': name,
            'category': category,
            'summary': summary,
            'capabilities': capabilities,
            'status': status,
            'connect_path': connect_path,
            'setup': setup,
        })

    for slug, name, provider, summary in (
        ('github', 'GitHub', 'GITHUB',
         'Sync repository issues into project tasks. Issue titles, labels, due dates and done state move both ways.'),
        ('gitlab', 'GitLab', 'GITLAB',
         'Sync project issues into project tasks, including self-hosted GitLab servers.'),
        ('bitbucket', 'Bitbucket Cloud', 'BITBUCKET',
         'Sync pull requests into project tasks. Merged, declined and superseded pull requests mark the task done.'),
    ):
        add(
            slug, name, 'Code', summary,
            ['Issue or pull request sync', 'One project per repository', 'Saved connection status and errors'],
            'connected' if _repo_connected(provider, company) else 'not_connected',
            '/integrations?tab=sync',
            'Connect workspace/repo and an access token in Code Sync & Import.',
        )

    add(
        'jira', 'Jira', 'Code',
        'Import issues from a Jira CSV export into project tasks. Import only; there is no live two-way sync.',
        ['CSV import', 'Status and assignee mapping'],
        'available', '/integrations?tab=sync',
    )

    add(
        'slack', 'Slack', 'Messages',
        'Connect a Slack app, sync channel messages into linked project tasks and send alerts through incoming webhooks.',
        ['Channel and message sync', 'Events API callback', 'Incoming webhook alerts'],
        'connected' if _company_connected(SlackConnection, company) else 'not_connected',
        '/integrations?tab=apps',
        'Connect the Slack app in Integrations, App Tokens.',
    )
    add(
        'microsoft-teams', 'Microsoft Teams', 'Messages',
        'Connect Microsoft Teams, sync channel messages into tasks and send notification cards through an incoming webhook.',
        ['Channel and message sync', 'Change-notification renewals', 'Incoming webhook cards'],
        'connected' if _company_connected(TeamsConnection, company) else 'not_connected',
        '/integrations?tab=apps',
        'Connect Microsoft Teams in Integrations, App Tokens.',
    )
    add(
        'google-drive', 'Google Drive', 'Files',
        'Import files from Drive folders into project documents and keep new versions when a file changes.',
        ['Folder picker', 'Document import and versions', '10 MB file limit'],
        'connected' if GoogleDriveConnection.objects.filter(
            user=user, is_active=True,
        ).exists() else 'not_connected',
        '/integrations?tab=apps',
        'Connect your Google account in Integrations, App Tokens.',
    )
    add(
        'dropbox', 'Dropbox', 'Files',
        'Import files from Dropbox folders into project documents, including Dropbox Paper files as Markdown.',
        ['Folder picker', 'Document import and versions', 'Paper export as Markdown'],
        'connected' if DropboxConnection.objects.filter(
            user=user, is_active=True,
        ).exists() else 'not_connected',
        '/integrations?tab=apps',
        'Connect your Dropbox account in Integrations, App Tokens.',
    )
    for slug, name, provider in (
        ('google-calendar', 'Google Calendar', 'GOOGLE'),
        ('outlook-calendar', 'Outlook Calendar', 'OUTLOOK'),
    ):
        add(
            slug, name, 'Calendar',
            'Send tasks with due dates to your calendar so planned work shows next to meetings.',
            ['Task due dates as calendar events', 'Manual sync with status and errors'],
            'connected' if CalendarConnection.objects.filter(
                user=user, provider=provider, is_active=True,
            ).exists() else 'not_connected',
            '/integrations?tab=apps',
            'Connect your calendar in Integrations, App Tokens.',
        )

    add(
        'email', 'Email delivery', 'Email',
        'Send invites, password resets, ticket alerts, scheduled reports and daily digests through the mail queue.',
        ['Queued mail with retries', 'Daily digest per user', 'Scheduled report delivery'],
        'connected' if getattr(settings, 'EMAIL_CONFIGURED', False) else 'needs_setup',
        '/settings',
        'Set EMAIL_BACKEND, EMAIL_HOST, EMAIL_HOST_USER, EMAIL_HOST_PASSWORD and DEFAULT_FROM_EMAIL in backend/.env.',
    )
    add(
        'web-push', 'Browser push', 'Push',
        'Send queued browser push notifications while the app is installed as a web app.',
        ['VAPID web push', 'Per-user push setting', 'Dead subscription cleanup'],
        'connected' if (settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY) else 'needs_setup',
        '/settings',
        'Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in backend/.env.',
    )
    add(
        'rest-api', 'REST API and API tokens', 'Developer',
        'Use the documented REST API with personal API tokens or JWT login, plus outbound webhooks on task events.',
        ['API tokens (kmz_ keys)', 'Swagger docs at /api/docs/', 'Outbound webhooks with retries'],
        'available', '/integrations?tab=api',
    )

    counts = {}
    for app in apps:
        counts[app['status']] = counts.get(app['status'], 0) + 1
    return {'apps': apps, 'counts': counts}
