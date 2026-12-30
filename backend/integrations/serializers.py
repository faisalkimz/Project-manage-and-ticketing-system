from rest_framework import serializers

from projects.access import can_access_project

from .models import (
    CalendarConnection, DropboxConnection, DropboxFolder, ExternalIssueLink,
    GoogleDriveConnection, GoogleDriveFolder, ImportJob,
    RepositoryConnection, SlackChannel, SlackConnection, TeamsChannel,
    TeamsConnection,
)


def _check_project_access(serializer, project):
    if project is None:
        return project
    request = serializer.context.get('request')
    user = getattr(request, 'user', None)
    if user is None:
        raise serializers.ValidationError('Project not found.')
    if not can_access_project(user, project):
        raise serializers.ValidationError('You do not have access to that project.')
    if (
        not user.is_superuser and user.enterprise_id
        and project.created_by.enterprise_id not in (None, user.enterprise_id)
        and project.enterprise_id != user.enterprise_id
    ):
        raise serializers.ValidationError('You do not have access to that project.')
    return project


class RepositoryConnectionSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    token = serializers.CharField(write_only=True, required=False, allow_blank=False)
    has_token = serializers.SerializerMethodField()

    class Meta:
        model = RepositoryConnection
        fields = [
            'id', 'provider', 'project', 'project_name', 'repository',
            'username', 'base_url', 'token', 'has_token', 'is_active',
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'created_at', 'updated_at',
        ]

    def get_has_token(self, obj):
        return bool(obj.token)

    def validate(self, attrs):
        if self.instance is None and not attrs.get('token'):
            raise serializers.ValidationError({'token': 'A token is required to connect a repository.'})
        repository = (attrs.get('repository') or getattr(self.instance, 'repository', '') or '').strip()
        if not repository:
            raise serializers.ValidationError({'repository': 'Enter owner/repo or a project path.'})
        provider = attrs.get('provider') or getattr(self.instance, 'provider', '')
        if provider == RepositoryConnection.Provider.BITBUCKET and repository.count('/') != 1:
            raise serializers.ValidationError(
                {'repository': 'Enter the Bitbucket repository as workspace/repo.'}
            )
        attrs['repository'] = repository
        if attrs.get('username'):
            attrs['username'] = attrs['username'].strip()
        if attrs.get('base_url'):
            attrs['base_url'] = attrs['base_url'].strip().rstrip('/')
        return attrs


class CalendarConnectionSerializer(serializers.ModelSerializer):
    access_token = serializers.CharField(write_only=True, required=False, allow_blank=False)
    refresh_token = serializers.CharField(
        write_only=True, required=False, allow_blank=True, allow_null=True,
    )
    has_token = serializers.SerializerMethodField()
    has_refresh_token = serializers.SerializerMethodField()

    class Meta:
        model = CalendarConnection
        fields = [
            'id', 'provider', 'calendar_id', 'sync_window_days',
            'access_token', 'refresh_token', 'token_expires_at',
            'has_token', 'has_refresh_token', 'is_active',
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'created_at', 'updated_at',
        ]

    def get_has_token(self, obj):
        return bool(obj.access_token)

    def get_has_refresh_token(self, obj):
        return bool(obj.refresh_token)

    def validate_sync_window_days(self, value):
        if value < 1 or value > 365:
            raise serializers.ValidationError('Choose between 1 and 365 days.')
        return value

    def validate(self, attrs):
        provider = attrs.get('provider') or getattr(self.instance, 'provider', None)
        if self.instance is None and not attrs.get('access_token'):
            raise serializers.ValidationError(
                {'access_token': 'An access token is required to connect a calendar.'}
            )
        user = self.context['request'].user
        clash = CalendarConnection.objects.filter(user=user, provider=provider)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if provider and clash.exists():
            raise serializers.ValidationError(
                {'provider': 'You already connected this calendar. Update that connection instead.'}
            )
        attrs['calendar_id'] = (attrs.get('calendar_id') or '').strip()
        return attrs


class ExternalIssueLinkSerializer(serializers.ModelSerializer):
    task_key = serializers.CharField(source='task.key', read_only=True)
    task_title = serializers.CharField(source='task.title', read_only=True)

    class Meta:
        model = ExternalIssueLink
        fields = [
            'id', 'connection', 'task', 'task_key', 'task_title',
            'external_id', 'external_url', 'remote_updated_at', 'last_synced_at',
        ]


class ImportJobSerializer(serializers.ModelSerializer):
    project_name = serializers.SerializerMethodField()
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)

    class Meta:
        model = ImportJob
        fields = [
            'id', 'provider', 'project', 'project_name', 'file_name',
            'summary', 'created_by_username', 'created_at',
        ]
        read_only_fields = ['file_name', 'summary', 'created_at']

    def get_project_name(self, obj):
        if obj.project_id:
            return obj.project.name
        names = obj.summary.get('project_names') or []
        if not names:
            return 'Imported projects'
        more = obj.summary.get('projects_imported', len(names)) - len(names)
        label = ', '.join(names)
        return f'{label} +{more} more' if more > 0 else label


class SlackConnectionSerializer(serializers.ModelSerializer):
    has_token = serializers.SerializerMethodField()
    has_refresh_token = serializers.SerializerMethodField()
    channel_count = serializers.SerializerMethodField()
    enabled_channel_count = serializers.SerializerMethodField()

    class Meta:
        model = SlackConnection
        fields = [
            'id', 'team_id', 'team_name', 'bot_user_id', 'scopes', 'is_active',
            'has_token', 'has_refresh_token', 'token_expires_at',
            'channel_count', 'enabled_channel_count',
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'team_id', 'team_name', 'bot_user_id', 'scopes', 'has_token',
            'has_refresh_token', 'token_expires_at', 'last_synced_at',
            'last_sync_status', 'last_sync_error', 'last_sync_summary',
            'created_at', 'updated_at',
        ]

    def get_has_token(self, obj):
        return bool(obj.access_token)

    def get_has_refresh_token(self, obj):
        return bool(obj.refresh_token)

    def get_channel_count(self, obj):
        return obj.channels.count()

    def get_enabled_channel_count(self, obj):
        return obj.channels.filter(sync_enabled=True).count()


class SlackChannelSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    connection_team = serializers.CharField(source='connection.team_name', read_only=True)

    class Meta:
        model = SlackChannel
        fields = [
            'id', 'connection', 'connection_team', 'channel_id', 'name',
            'is_private', 'is_archived', 'is_member', 'sync_enabled',
            'project', 'project_name', 'last_message_ts', 'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'connection', 'channel_id', 'name', 'is_private', 'is_archived',
            'is_member', 'last_message_ts', 'created_at', 'updated_at',
        ]

    def validate_project(self, project):
        return _check_project_access(self, project)


class TeamsConnectionSerializer(serializers.ModelSerializer):
    has_token = serializers.SerializerMethodField()
    has_refresh_token = serializers.SerializerMethodField()
    channel_count = serializers.SerializerMethodField()
    enabled_channel_count = serializers.SerializerMethodField()

    class Meta:
        model = TeamsConnection
        fields = [
            'id', 'tenant_id', 'account_id', 'account_name', 'scopes',
            'is_active', 'has_token', 'has_refresh_token', 'token_expires_at',
            'channel_count', 'enabled_channel_count',
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'tenant_id', 'account_id', 'account_name', 'scopes', 'has_token',
            'has_refresh_token', 'token_expires_at', 'last_synced_at',
            'last_sync_status', 'last_sync_error', 'last_sync_summary',
            'created_at', 'updated_at',
        ]

    def get_has_token(self, obj):
        return bool(obj.access_token)

    def get_has_refresh_token(self, obj):
        return bool(obj.refresh_token)

    def get_channel_count(self, obj):
        return obj.channels.count()

    def get_enabled_channel_count(self, obj):
        return obj.channels.filter(sync_enabled=True).count()


class TeamsChannelSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    connection_account = serializers.CharField(source='connection.account_name', read_only=True)

    class Meta:
        model = TeamsChannel
        fields = [
            'id', 'connection', 'connection_account', 'team_id', 'team_name',
            'channel_id', 'name', 'is_private', 'is_archived', 'sync_enabled',
            'project', 'project_name', 'subscription_id',
            'subscription_expires_at', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'connection', 'team_id', 'team_name', 'channel_id', 'name',
            'is_private', 'is_archived', 'subscription_id',
            'subscription_expires_at', 'created_at', 'updated_at',
        ]

    def validate_project(self, project):
        return _check_project_access(self, project)


class GoogleDriveConnectionSerializer(serializers.ModelSerializer):
    has_token = serializers.SerializerMethodField()
    has_refresh_token = serializers.SerializerMethodField()
    folder_count = serializers.SerializerMethodField()
    enabled_folder_count = serializers.SerializerMethodField()

    class Meta:
        model = GoogleDriveConnection
        fields = [
            'id', 'account_id', 'account_email', 'scopes', 'is_active',
            'has_token', 'has_refresh_token', 'token_expires_at',
            'folder_count', 'enabled_folder_count',
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'account_id', 'account_email', 'scopes', 'has_token',
            'has_refresh_token', 'token_expires_at', 'last_synced_at',
            'last_sync_status', 'last_sync_error', 'last_sync_summary',
            'created_at', 'updated_at',
        ]

    def get_has_token(self, obj):
        return bool(obj.access_token)

    def get_has_refresh_token(self, obj):
        return bool(obj.refresh_token)

    def get_folder_count(self, obj):
        return obj.folders.count()

    def get_enabled_folder_count(self, obj):
        return obj.folders.filter(sync_enabled=True).count()


class GoogleDriveFolderSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    connection_account = serializers.CharField(
        source='connection.account_email', read_only=True,
    )
    document_count = serializers.SerializerMethodField()

    class Meta:
        model = GoogleDriveFolder
        fields = [
            'id', 'connection', 'connection_account', 'folder_id', 'name',
            'sync_enabled', 'project', 'project_name', 'document_count',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'connection', 'folder_id', 'name', 'document_count',
            'created_at', 'updated_at',
        ]

    def get_document_count(self, obj):
        return obj.files.filter(document__isnull=False).count()

    def validate_project(self, project):
        return _check_project_access(self, project)


class DropboxConnectionSerializer(serializers.ModelSerializer):
    has_token = serializers.SerializerMethodField()
    has_refresh_token = serializers.SerializerMethodField()
    folder_count = serializers.SerializerMethodField()
    enabled_folder_count = serializers.SerializerMethodField()

    class Meta:
        model = DropboxConnection
        fields = [
            'id', 'account_id', 'account_email', 'scopes', 'is_active',
            'has_token', 'has_refresh_token', 'token_expires_at',
            'folder_count', 'enabled_folder_count',
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'account_id', 'account_email', 'scopes', 'has_token',
            'has_refresh_token', 'token_expires_at', 'last_synced_at',
            'last_sync_status', 'last_sync_error', 'last_sync_summary',
            'created_at', 'updated_at',
        ]

    def get_has_token(self, obj):
        return bool(obj.access_token)

    def get_has_refresh_token(self, obj):
        return bool(obj.refresh_token)

    def get_folder_count(self, obj):
        return obj.folders.count()

    def get_enabled_folder_count(self, obj):
        return obj.folders.filter(sync_enabled=True).count()


class DropboxFolderSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    connection_account = serializers.CharField(
        source='connection.account_email', read_only=True,
    )
    document_count = serializers.SerializerMethodField()

    class Meta:
        model = DropboxFolder
        fields = [
            'id', 'connection', 'connection_account', 'folder_id', 'name',
            'sync_enabled', 'project', 'project_name', 'document_count',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'connection', 'folder_id', 'name', 'document_count',
            'created_at', 'updated_at',
        ]

    def get_document_count(self, obj):
        return obj.files.filter(document__isnull=False).count()

    def validate_project(self, project):
        return _check_project_access(self, project)
