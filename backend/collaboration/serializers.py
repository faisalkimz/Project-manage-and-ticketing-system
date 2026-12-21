from rest_framework import serializers
from .models import (
    Notification, Announcement, ChatMessage, DirectMessage,
    MeetingNote, CheckInSchedule, CheckIn,
)
from django.contrib.contenttypes.models import ContentType
from users.serializers import UserSerializer
from core_api.media import media_url
from core_api.upload_types import validate_uploaded_file

class NotificationSerializer(serializers.ModelSerializer):
    actor_details = UserSerializer(source='actor', read_only=True)
    
    class Meta:
        model = Notification
        fields = ['id', 'user', 'actor', 'actor_details', 'verb', 'content_type', 'object_id', 'description', 'is_read', 'created_at']
        read_only_fields = ['user', 'actor']

class AnnouncementSerializer(serializers.ModelSerializer):
    author_details = UserSerializer(source='author', read_only=True)
    
    class Meta:
        model = Announcement
        fields = [
            'id', 'project', 'author', 'author_details', 'title', 'content',
            'is_pinned', 'created_at', 'deleted_at', 'deleted_by',
        ]
        read_only_fields = ['author', 'deleted_at', 'deleted_by']

class ChatMessageSerializer(serializers.ModelSerializer):
    sender_details = UserSerializer(source='sender', read_only=True)
    file = serializers.FileField(required=False, allow_null=True, validators=[validate_uploaded_file])
    
    def to_internal_value(self, data):
        # Create a mutable copy if it's a QueryDict
        if hasattr(data, 'dict'):
            data = data.dict()
        else:
            data = data.copy() if isinstance(data, dict) else data

        if 'content_type' in data and isinstance(data['content_type'], str):
            try:
                # ContentType model names are stored as lowercase
                model_name = data['content_type'].lower()
                ct = ContentType.objects.get(model=model_name)
                data['content_type'] = ct.id
            except ContentType.DoesNotExist:
                pass
        return super().to_internal_value(data)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        data['file'] = media_url(
            instance.file.name if instance.file else None,
            getattr(request, 'user', None),
            request,
        )
        return data

    class Meta:
        model = ChatMessage
        fields = ['id', 'sender', 'sender_details', 'content_type', 'object_id', 'text', 'file', 'created_at']
        read_only_fields = ['sender']


class MeetingNoteSerializer(serializers.ModelSerializer):
    created_by_details = UserSerializer(source='created_by', read_only=True)
    attendees_details = UserSerializer(source='attendees', many=True, read_only=True)
    project_name = serializers.CharField(source='project.name', read_only=True)
    can_edit = serializers.SerializerMethodField()

    class Meta:
        model = MeetingNote
        fields = '__all__'
        read_only_fields = [
            'created_by', 'created_at', 'updated_at', 'deleted_at', 'deleted_by',
        ]

    def get_can_edit(self, obj):
        from projects.access import can_write_project_tasks

        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user is None or not user.is_authenticated:
            return False
        return (
            user.is_superuser
            or can_write_project_tasks(user, obj.project)
        )


class CheckInScheduleSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    created_by_details = UserSerializer(source='created_by', read_only=True)
    pending_count = serializers.SerializerMethodField()
    can_manage = serializers.SerializerMethodField()

    class Meta:
        model = CheckInSchedule
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'last_run_at']

    def get_pending_count(self, obj):
        return obj.check_ins.filter(status=CheckIn.Status.PENDING).count()

    def get_can_manage(self, obj):
        from projects.access import can_write_project_tasks

        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user is None or not user.is_authenticated:
            return False
        return user.is_superuser or can_write_project_tasks(user, obj.project)


class CheckInSerializer(serializers.ModelSerializer):
    user_details = UserSerializer(source='user', read_only=True)
    project_name = serializers.CharField(source='project.name', read_only=True)
    schedule_title = serializers.SerializerMethodField()
    can_respond = serializers.SerializerMethodField()

    class Meta:
        model = CheckIn
        fields = '__all__'
        read_only_fields = [
            'schedule', 'project', 'user', 'question', 'due_date', 'status',
            'response', 'blockers', 'responded_at', 'created_at',
        ]

    def get_schedule_title(self, obj):
        return obj.schedule.title if obj.schedule_id else None

    def get_can_respond(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        return bool(
            user is not None
            and user.is_authenticated
            and obj.user_id == user.id
            and obj.status == CheckIn.Status.PENDING
        )


class DirectMessageSerializer(serializers.ModelSerializer):
    sender_details = UserSerializer(source='sender', read_only=True)
    recipient_details = UserSerializer(source='recipient', read_only=True)
    file = serializers.FileField(required=False, allow_null=True, validators=[validate_uploaded_file])

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        data['file'] = media_url(
            instance.file.name if instance.file else None,
            getattr(request, 'user', None),
            request,
        )
        return data

    class Meta:
        model = DirectMessage
        fields = ['id', 'sender', 'sender_details', 'recipient', 'recipient_details', 'text', 'file', 'is_read', 'created_at']
        read_only_fields = ['sender', 'is_read']
