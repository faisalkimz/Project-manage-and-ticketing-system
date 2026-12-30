from django.conf import settings
from django.db import models


class RepositoryConnection(models.Model):
    """A repository that syncs its issues with the tasks of one project."""

    class Provider(models.TextChoices):
        GITHUB = 'GITHUB', 'GitHub'
        GITLAB = 'GITLAB', 'GitLab'
        BITBUCKET = 'BITBUCKET', 'Bitbucket'

    class SyncStatus(models.TextChoices):
        NEVER = 'NEVER', 'Never synced'
        SUCCESS = 'SUCCESS', 'Success'
        PARTIAL = 'PARTIAL', 'Partial success'
        FAILED = 'FAILED', 'Failed'

    provider = models.CharField(max_length=20, choices=Provider.choices)
    project = models.ForeignKey(
        'projects.Project', on_delete=models.CASCADE, related_name='repository_connections',
    )
    repository = models.CharField(
        max_length=255,
        help_text='GitHub owner/repo, Bitbucket workspace/repo, or a GitLab project path or numeric project id.',
    )
    username = models.CharField(
        max_length=255, blank=True,
        help_text='Bitbucket username or Atlassian account email for app passwords. Leave empty for access tokens.',
    )
    token = models.CharField(max_length=500)
    base_url = models.URLField(
        blank=True, help_text='Optional API base URL, such as a self-hosted GitLab server.',
    )
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True,
        related_name='repository_connections',
    )
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='repository_connections',
    )
    last_synced_at = models.DateTimeField(null=True, blank=True)
    last_sync_status = models.CharField(
        max_length=20, choices=SyncStatus.choices, default=SyncStatus.NEVER,
    )
    last_sync_error = models.TextField(blank=True)
    last_sync_summary = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = ['provider', 'project', 'repository']

    def __str__(self):
        return f'{self.get_provider_display()} {self.repository} -> {self.project.name}'


class ExternalIssueLink(models.Model):
    """The link between one remote issue and one task."""

    connection = models.ForeignKey(
        RepositoryConnection, on_delete=models.CASCADE, related_name='links',
    )
    task = models.OneToOneField(
        'projects.Task', on_delete=models.CASCADE, related_name='external_issue_link',
    )
    external_id = models.CharField(max_length=100)
    external_url = models.URLField(blank=True)
    remote_updated_at = models.DateTimeField(null=True, blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ['connection', 'external_id']
        ordering = ['-last_synced_at']

    def __str__(self):
        return f'{self.connection.repository}#{self.external_id}'


class CalendarConnection(models.Model):
    """A personal Google Calendar or Outlook calendar that receives due tasks."""

    class Provider(models.TextChoices):
        GOOGLE = 'GOOGLE', 'Google Calendar'
        OUTLOOK = 'OUTLOOK', 'Outlook Calendar'

    class SyncStatus(models.TextChoices):
        NEVER = 'NEVER', 'Never synced'
        SUCCESS = 'SUCCESS', 'Success'
        PARTIAL = 'PARTIAL', 'Partial success'
        FAILED = 'FAILED', 'Failed'

    provider = models.CharField(max_length=20, choices=Provider.choices)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name='calendar_connections',
    )
    calendar_id = models.CharField(
        max_length=255, blank=True,
        help_text='Calendar id. Leave empty for the main calendar.',
    )
    access_token = models.TextField()
    refresh_token = models.TextField(blank=True)
    token_expires_at = models.DateTimeField(null=True, blank=True)
    sync_window_days = models.PositiveSmallIntegerField(default=30)
    is_active = models.BooleanField(default=True)
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='calendar_connections',
    )
    last_synced_at = models.DateTimeField(null=True, blank=True)
    last_sync_status = models.CharField(
        max_length=20, choices=SyncStatus.choices, default=SyncStatus.NEVER,
    )
    last_sync_error = models.TextField(blank=True)
    last_sync_summary = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = ['provider', 'user']

    def __str__(self):
        return f'{self.get_provider_display()} for {self.user.username}'


class CalendarEventLink(models.Model):
    """The link between one task and the calendar event created for it."""

    connection = models.ForeignKey(
        CalendarConnection, on_delete=models.CASCADE, related_name='event_links',
    )
    task = models.ForeignKey(
        'projects.Task', on_delete=models.CASCADE, related_name='calendar_event_links',
    )
    external_event_id = models.CharField(max_length=255)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ['connection', 'task']
        ordering = ['-last_synced_at']

    def __str__(self):
        return f'{self.connection} -> {self.external_event_id}'


class ImportJob(models.Model):
    """One completed import from a file."""

    class Provider(models.TextChoices):
        TRELLO = 'TRELLO', 'Trello'
        JIRA = 'JIRA', 'Jira'
        EXCEL = 'EXCEL', 'Excel tasks'
        EXCEL_PROJECTS = 'EXCEL_PROJECTS', 'Excel projects'

    provider = models.CharField(max_length=20, choices=Provider.choices)
    project = models.ForeignKey(
        'projects.Project', on_delete=models.CASCADE, related_name='import_jobs',
        null=True, blank=True,
    )
    file_name = models.CharField(max_length=255, blank=True)
    summary = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True,
        related_name='import_jobs',
    )
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='import_jobs',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.provider} import into {self.project.name}'


class SlackConnection(models.Model):
    """A user's Slack app install, saved with its bot and refresh tokens."""

    class SyncStatus(models.TextChoices):
        NEVER = 'NEVER', 'Never synced'
        SUCCESS = 'SUCCESS', 'Success'
        FAILED = 'FAILED', 'Failed'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name='slack_connection',
    )
    team_id = models.CharField(max_length=64, blank=True)
    team_name = models.CharField(max_length=255, blank=True)
    bot_user_id = models.CharField(max_length=64, blank=True)
    access_token = models.TextField()
    refresh_token = models.TextField(blank=True)
    token_expires_at = models.DateTimeField(null=True, blank=True)
    scopes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='slack_connections',
    )
    last_synced_at = models.DateTimeField(null=True, blank=True)
    last_sync_status = models.CharField(
        max_length=20, choices=SyncStatus.choices, default=SyncStatus.NEVER,
    )
    last_sync_error = models.TextField(blank=True)
    last_sync_summary = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Slack {self.team_name or self.team_id} for {self.user.username}'


class SlackChannel(models.Model):
    """One Slack channel saved from the workspace channel list."""

    connection = models.ForeignKey(
        SlackConnection, on_delete=models.CASCADE, related_name='channels',
    )
    channel_id = models.CharField(max_length=64)
    name = models.CharField(max_length=255)
    is_private = models.BooleanField(default=False)
    is_archived = models.BooleanField(default=False)
    is_member = models.BooleanField(default=False)
    sync_enabled = models.BooleanField(default=False)
    project = models.ForeignKey(
        'projects.Project', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='slack_channels',
    )
    last_message_ts = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        unique_together = ['connection', 'channel_id']

    def __str__(self):
        return f'#{self.name}'


class SlackEvent(models.Model):
    """One Slack message saved by sync or the Events API callback."""

    connection = models.ForeignKey(
        SlackConnection, on_delete=models.CASCADE, related_name='events',
    )
    channel = models.ForeignKey(
        SlackChannel, on_delete=models.CASCADE, related_name='events',
    )
    slack_event_id = models.CharField(max_length=128, blank=True)
    slack_ts = models.CharField(max_length=64)
    thread_ts = models.CharField(max_length=64, blank=True)
    user_id = models.CharField(max_length=64, blank=True)
    user_name = models.CharField(max_length=255, blank=True)
    text = models.TextField()
    task = models.ForeignKey(
        'projects.Task', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='slack_events',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = ['connection', 'channel', 'slack_ts']

    def __str__(self):
        return f'Slack message {self.slack_ts} in #{self.channel.name}'


class TeamsConnection(models.Model):
    """A user's Microsoft Teams account, saved with its access and refresh tokens."""

    class SyncStatus(models.TextChoices):
        NEVER = 'NEVER', 'Never synced'
        SUCCESS = 'SUCCESS', 'Success'
        FAILED = 'FAILED', 'Failed'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name='teams_connection',
    )
    tenant_id = models.CharField(max_length=64, blank=True)
    account_id = models.CharField(max_length=64, blank=True)
    account_name = models.CharField(max_length=255, blank=True)
    access_token = models.TextField()
    refresh_token = models.TextField(blank=True)
    token_expires_at = models.DateTimeField(null=True, blank=True)
    scopes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='teams_connections',
    )
    last_synced_at = models.DateTimeField(null=True, blank=True)
    last_sync_status = models.CharField(
        max_length=20, choices=SyncStatus.choices, default=SyncStatus.NEVER,
    )
    last_sync_error = models.TextField(blank=True)
    last_sync_summary = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Teams {self.account_name or self.tenant_id} for {self.user.username}'


class TeamsChannel(models.Model):
    """One Microsoft Teams channel saved from the joined teams list."""

    connection = models.ForeignKey(
        TeamsConnection, on_delete=models.CASCADE, related_name='channels',
    )
    team_id = models.CharField(max_length=128)
    team_name = models.CharField(max_length=255, blank=True)
    channel_id = models.CharField(max_length=128)
    name = models.CharField(max_length=255)
    is_private = models.BooleanField(default=False)
    is_archived = models.BooleanField(default=False)
    sync_enabled = models.BooleanField(default=False)
    project = models.ForeignKey(
        'projects.Project', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='teams_channels',
    )
    subscription_id = models.CharField(max_length=128, blank=True)
    subscription_expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['team_name', 'name']
        unique_together = ['connection', 'channel_id']

    def __str__(self):
        return f'{self.team_name} / {self.name}'.strip(' /')


class TeamsEvent(models.Model):
    """One Microsoft Teams channel message saved by sync or a notification."""

    connection = models.ForeignKey(
        TeamsConnection, on_delete=models.CASCADE, related_name='events',
    )
    channel = models.ForeignKey(
        TeamsChannel, on_delete=models.CASCADE, related_name='events',
    )
    message_id = models.CharField(max_length=255)
    user_id = models.CharField(max_length=128, blank=True)
    user_name = models.CharField(max_length=255, blank=True)
    text = models.TextField()
    task = models.ForeignKey(
        'projects.Task', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='teams_events',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = ['connection', 'channel', 'message_id']

    def __str__(self):
        return f'Teams message {self.message_id} in {self.channel.name}'


class GoogleDriveConnection(models.Model):
    """A user's Google Drive account, saved with its access and refresh tokens."""

    class SyncStatus(models.TextChoices):
        NEVER = 'NEVER', 'Never synced'
        SUCCESS = 'SUCCESS', 'Success'
        FAILED = 'FAILED', 'Failed'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name='google_drive_connection',
    )
    account_id = models.CharField(max_length=64, blank=True)
    account_email = models.CharField(max_length=255, blank=True)
    access_token = models.TextField()
    refresh_token = models.TextField(blank=True)
    token_expires_at = models.DateTimeField(null=True, blank=True)
    scopes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='google_drive_connections',
    )
    last_synced_at = models.DateTimeField(null=True, blank=True)
    last_sync_status = models.CharField(
        max_length=20, choices=SyncStatus.choices, default=SyncStatus.NEVER,
    )
    last_sync_error = models.TextField(blank=True)
    last_sync_summary = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Google Drive {self.account_email or self.account_id} for {self.user.username}'


class GoogleDriveFolder(models.Model):
    """One Google Drive folder saved from the folder list."""

    connection = models.ForeignKey(
        GoogleDriveConnection, on_delete=models.CASCADE, related_name='folders',
    )
    folder_id = models.CharField(max_length=128)
    name = models.CharField(max_length=255)
    sync_enabled = models.BooleanField(default=False)
    project = models.ForeignKey(
        'projects.Project', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='google_drive_folders',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        unique_together = ['connection', 'folder_id']

    def __str__(self):
        return self.name


class GoogleDriveFile(models.Model):
    """One Google Drive file imported into a project document."""

    connection = models.ForeignKey(
        GoogleDriveConnection, on_delete=models.CASCADE, related_name='files',
    )
    folder = models.ForeignKey(
        GoogleDriveFolder, on_delete=models.CASCADE, related_name='files',
    )
    file_id = models.CharField(max_length=255)
    name = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=120, blank=True)
    modified_at = models.DateTimeField(null=True, blank=True)
    document = models.ForeignKey(
        'knowledge.Document', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='google_drive_files',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        unique_together = ['connection', 'file_id']

    def __str__(self):
        return self.name


class DropboxConnection(models.Model):
    """A user's Dropbox account, saved with its access and refresh tokens."""

    class SyncStatus(models.TextChoices):
        NEVER = 'NEVER', 'Never synced'
        SUCCESS = 'SUCCESS', 'Success'
        FAILED = 'FAILED', 'Failed'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name='dropbox_connection',
    )
    account_id = models.CharField(max_length=64, blank=True)
    account_email = models.CharField(max_length=255, blank=True)
    access_token = models.TextField()
    refresh_token = models.TextField(blank=True)
    token_expires_at = models.DateTimeField(null=True, blank=True)
    scopes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='dropbox_connections',
    )
    last_synced_at = models.DateTimeField(null=True, blank=True)
    last_sync_status = models.CharField(
        max_length=20, choices=SyncStatus.choices, default=SyncStatus.NEVER,
    )
    last_sync_error = models.TextField(blank=True)
    last_sync_summary = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Dropbox {self.account_email or self.account_id} for {self.user.username}'


class DropboxFolder(models.Model):
    """One Dropbox folder saved from the folder list."""

    connection = models.ForeignKey(
        DropboxConnection, on_delete=models.CASCADE, related_name='folders',
    )
    folder_id = models.CharField(max_length=512)
    name = models.CharField(max_length=255)
    sync_enabled = models.BooleanField(default=False)
    project = models.ForeignKey(
        'projects.Project', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='dropbox_folders',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        unique_together = ['connection', 'folder_id']

    def __str__(self):
        return self.name


class DropboxFile(models.Model):
    """One Dropbox file imported into a project document."""

    connection = models.ForeignKey(
        DropboxConnection, on_delete=models.CASCADE, related_name='files',
    )
    folder = models.ForeignKey(
        DropboxFolder, on_delete=models.CASCADE, related_name='files',
    )
    file_id = models.CharField(max_length=255)
    name = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=120, blank=True)
    modified_at = models.DateTimeField(null=True, blank=True)
    document = models.ForeignKey(
        'knowledge.Document', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='dropbox_files',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        unique_together = ['connection', 'file_id']

    def __str__(self):
        return self.name