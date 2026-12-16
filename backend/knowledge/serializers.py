from rest_framework import serializers
from .models import Document, WikiPage, WikiPageVersion, Folder, SavedView
from django.contrib.auth import get_user_model
from core_api.media import media_url
from core_api.upload_types import validate_uploaded_file

User = get_user_model()

class DocumentSerializer(serializers.ModelSerializer):
    uploaded_by_details = serializers.SerializerMethodField()
    file_url = serializers.SerializerMethodField()
    file = serializers.FileField(required=False, allow_null=True, validators=[validate_uploaded_file])
    
    class Meta:
        model = Document
        fields = '__all__'
        read_only_fields = ['uploaded_by', 'file_size', 'file_type', 'created_at', 'updated_at']
    
    def get_uploaded_by_details(self, obj):
        if obj.uploaded_by:
            return {
                'id': obj.uploaded_by.id,
                'username': obj.uploaded_by.username,
                'email': obj.uploaded_by.email
            }
        return None
    
    def get_file_url(self, obj):
        if obj.file:
            request = self.context.get('request')
            return media_url(
                obj.file.name, getattr(request, 'user', None), request
            )
        return None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        data['file'] = media_url(
            instance.file.name if instance.file else None,
            getattr(request, 'user', None),
            request,
        )
        return data

class WikiPageSerializer(serializers.ModelSerializer):
    created_by_details = serializers.SerializerMethodField()
    last_edited_by_details = serializers.SerializerMethodField()
    child_pages_count = serializers.SerializerMethodField()
    
    class Meta:
        model = WikiPage
        fields = '__all__'
        read_only_fields = ['created_by', 'last_edited_by', 'created_at', 'updated_at', 'view_count', 'slug']
    
    def get_created_by_details(self, obj):
        if obj.created_by:
            return {'id': obj.created_by.id, 'username': obj.created_by.username}
        return None
    
    def get_last_edited_by_details(self, obj):
        if obj.last_edited_by:
            return {'id': obj.last_edited_by.id, 'username': obj.last_edited_by.username}
        return None
    
    def get_child_pages_count(self, obj):
        return obj.child_pages.count()

class WikiPageVersionSerializer(serializers.ModelSerializer):
    edited_by_details = serializers.SerializerMethodField()
    
    class Meta:
        model = WikiPageVersion
        fields = '__all__'
        read_only_fields = ['edited_by', 'created_at']
    
    def get_edited_by_details(self, obj):
        if obj.edited_by:
            return {'id': obj.edited_by.id, 'username': obj.edited_by.username}
        return None

class FolderSerializer(serializers.ModelSerializer):
    created_by_details = serializers.SerializerMethodField()
    subfolder_count = serializers.SerializerMethodField()
    document_count = serializers.SerializerMethodField()
    parent_name = serializers.CharField(
        source='parent_folder.name', read_only=True, default=None,
    )
    path = serializers.SerializerMethodField()
    
    class Meta:
        model = Folder
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at']
    
    def get_created_by_details(self, obj):
        if obj.created_by:
            return {'id': obj.created_by.id, 'username': obj.created_by.username}
        return None
    
    def get_subfolder_count(self, obj):
        return obj.subfolders.count()
    
    def get_document_count(self, obj):
        return obj.documents.count()

    def get_path(self, obj):
        names = []
        node = obj
        seen = set()
        while node is not None and node.pk not in seen:
            seen.add(node.pk)
            names.append(node.name)
            node = node.parent_folder
        return ' / '.join(reversed(names))

    def validate(self, attrs):
        instance = self.instance
        project = attrs.get('project', instance.project if instance else None)
        parent = attrs.get(
            'parent_folder', instance.parent_folder if instance else None,
        )
        name = (attrs.get('name', instance.name if instance else '') or '').strip()
        if not name:
            raise serializers.ValidationError({'name': 'Folder name is required.'})
        if parent is not None:
            if instance is not None and parent.pk == instance.pk:
                raise serializers.ValidationError({
                    'parent_folder': 'A folder cannot be its own parent.',
                })
            parent_project_id = parent.project_id
            project_id = project.id if project is not None else None
            if parent_project_id != project_id:
                raise serializers.ValidationError({
                    'parent_folder':
                        'A subfolder must be in the same project as its parent folder.',
                })
            if instance is not None:
                node = parent
                seen = set()
                while node is not None and node.pk not in seen:
                    if node.pk == instance.pk:
                        raise serializers.ValidationError({
                            'parent_folder':
                                'A folder cannot be moved under one of its own subfolders.',
                        })
                    seen.add(node.pk)
                    node = node.parent_folder
        if instance is not None and project is not None and project.pk != instance.project_id:
            if instance.subfolders.exists():
                raise serializers.ValidationError({
                    'project': 'Move or remove the subfolders first.',
                })
        siblings = Folder.objects.filter(
            project=project, parent_folder=parent, name__iexact=name,
        )
        if instance is not None:
            siblings = siblings.exclude(pk=instance.pk)
        if siblings.exists():
            raise serializers.ValidationError({
                'name': 'A folder with this name already exists here.',
            })
        return attrs

class SavedViewSerializer(serializers.ModelSerializer):
    class Meta:
        model = SavedView
        fields = '__all__'
        read_only_fields = ['user', 'created_at', 'updated_at']
