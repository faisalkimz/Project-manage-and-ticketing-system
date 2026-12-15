from rest_framework import serializers
from django.contrib.contenttypes.models import ContentType
from .models import Comment, Attachment, AuditLog, RecentItem
from users.serializers import UserSerializer
from core_api.media import media_url
from core_api.upload_types import validate_uploaded_file

class CommentSerializer(serializers.ModelSerializer):
    user_details = UserSerializer(source='user', read_only=True)
    content_type_name = serializers.CharField(write_only=True, required=False)
    
    class Meta:
        model = Comment
        fields = ['id', 'user', 'user_details', 'author_email', 'text', 'parent', 'is_internal', 'content_type', 'content_type_name', 'object_id', 'created_at', 'updated_at']
        read_only_fields = ['user']
        extra_kwargs = {'content_type': {'required': False}}
    
    def create(self, validated_data):
        content_type_name = validated_data.pop('content_type_name', None)
        if content_type_name:
            content_type = ContentType.objects.get(model=content_type_name)
            validated_data['content_type'] = content_type
        return super().create(validated_data)

class AttachmentSerializer(serializers.ModelSerializer):
    uploaded_by_details = UserSerializer(source='uploaded_by', read_only=True)
    content_type_name = serializers.CharField(write_only=True, required=False)
    file = serializers.FileField(validators=[validate_uploaded_file])
    
    class Meta:
        model = Attachment
        fields = ['id', 'file', 'uploaded_by', 'uploaded_by_details', 'content_type', 'content_type_name', 'object_id', 'uploaded_at']
        read_only_fields = ['uploaded_by']
        extra_kwargs = {'content_type': {'required': False}}
    
    def create(self, validated_data):
        content_type_name = validated_data.pop('content_type_name', None)
        if content_type_name:
            content_type = ContentType.objects.get(model=content_type_name)
            validated_data['content_type'] = content_type
        return super().create(validated_data)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        data['file'] = media_url(
            instance.file.name if instance.file else None, user, request
        )
        return data

class RecentItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = RecentItem
        fields = ['id', 'item_type', 'object_id', 'title', 'url', 'viewed_at']
        read_only_fields = ['title', 'url', 'viewed_at']


class AuditLogSerializer(serializers.ModelSerializer):
    user_details = UserSerializer(source='user', read_only=True)
    content_type_model = serializers.CharField(source='content_type.model', read_only=True)
    
    class Meta:
        model = AuditLog
        fields = ['id', 'user', 'user_details', 'action', 'content_type', 'content_type_model', 'object_id', 'details', 'timestamp']
