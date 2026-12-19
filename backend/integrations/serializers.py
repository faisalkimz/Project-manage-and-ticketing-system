from rest_framework import serializers

from .models import (
    CalendarConnection, ExternalIssueLink, ImportJob, RepositoryConnection,
)


class RepositoryConnectionSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    token = serializers.CharField(write_only=True, required=False, allow_blank=False)
    has_token = serializers.SerializerMethodField()

    class Meta:
        model = RepositoryConnection
        fields = [
            'id', 'provider', 'project', 'project_name', 'repository',
            'base_url', 'token', 'has_token', 'is_active',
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
        attrs['repository'] = repository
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
