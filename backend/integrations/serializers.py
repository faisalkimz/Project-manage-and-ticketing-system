from rest_framework import serializers

from .models import ExternalIssueLink, ImportJob, RepositoryConnection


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
    project_name = serializers.CharField(source='project.name', read_only=True)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)

    class Meta:
        model = ImportJob
        fields = [
            'id', 'provider', 'project', 'project_name', 'file_name',
            'summary', 'created_by_username', 'created_at',
        ]
        read_only_fields = ['file_name', 'summary', 'created_at']
