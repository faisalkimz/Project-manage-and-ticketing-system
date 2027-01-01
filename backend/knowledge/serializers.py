from django.contrib.contenttypes.models import ContentType
from rest_framework import serializers
from .models import (
    Document, DocumentTemplate, WikiPage, WikiPageVersion, Folder, SavedView,
    DocumentApproval,
)
from users.serializers import UserSerializer
from django.contrib.auth import get_user_model
from core_api.media import media_url
from core_api.upload_types import validate_uploaded_file

User = get_user_model()

class DocumentSerializer(serializers.ModelSerializer):
    uploaded_by_details = serializers.SerializerMethodField()
    file_url = serializers.SerializerMethodField()
    content_type_name = serializers.CharField(
        write_only=True, required=False, allow_blank=True,
    )
    linked_type = serializers.SerializerMethodField()
    linked_id = serializers.SerializerMethodField()
    linked_title = serializers.SerializerMethodField()
    linked_key = serializers.SerializerMethodField()
    linked_url = serializers.SerializerMethodField()
    linked_project_id = serializers.SerializerMethodField()
    linked_project_name = serializers.SerializerMethodField()
    is_latest = serializers.SerializerMethodField()
    can_manage = serializers.SerializerMethodField()
    file = serializers.FileField(required=False, allow_null=True, validators=[validate_uploaded_file])
    
    class Meta:
        model = Document
        fields = '__all__'
        read_only_fields = [
            'uploaded_by', 'file_size', 'file_type', 'created_at', 'updated_at',
            'deleted_at', 'deleted_by',
        ]

    def validate(self, attrs):
        if 'content_type_name' in attrs:
            name = (attrs.pop('content_type_name') or '').strip().lower()
            if not name:
                attrs['content_type'] = None
            else:
                content_type = ContentType.objects.filter(model=name).first()
                if content_type is None:
                    raise serializers.ValidationError({
                        'content_type_name': 'Unknown link target type.',
                    })
                attrs['content_type'] = content_type
        return attrs

    def _linked_target(self, obj):
        if not obj.content_type_id or not obj.object_id:
            return None
        try:
            return obj.attached_to
        except Exception:
            return None

    def get_uploaded_by_details(self, obj):
        if obj.uploaded_by:
            return {
                'id': obj.uploaded_by.id,
                'username': obj.uploaded_by.username,
                'email': obj.uploaded_by.email
            }
        return None

    def get_is_latest(self, obj):
        return not obj.versions.exists()

    def get_can_manage(self, obj):
        """Same rule as upload, rename and delete: uploader or company admin."""
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user is None or not getattr(user, 'is_authenticated', False):
            return False
        if user.is_superuser or obj.uploaded_by_id == user.id:
            return True
        from users.permissions import is_admin

        return bool(
            is_admin(user)
            and user.enterprise_id is not None
            and obj.uploaded_by is not None
            and obj.uploaded_by.enterprise_id == user.enterprise_id
        )

    def get_linked_type(self, obj):
        if self._linked_target(obj) is None:
            return None
        return getattr(obj.content_type, 'model', None)

    def get_linked_id(self, obj):
        if self._linked_target(obj) is None:
            return None
        return obj.object_id

    def get_linked_title(self, obj):
        target = self._linked_target(obj)
        if target is None:
            return None
        model = getattr(obj.content_type, 'model', None)
        if model == 'project':
            return target.name
        if model == 'task':
            return target.title
        return str(target)

    def get_linked_key(self, obj):
        target = self._linked_target(obj)
        if target is None:
            return None
        model = getattr(obj.content_type, 'model', None)
        if model in ('project', 'task'):
            return getattr(target, 'key', None)
        return None

    def get_linked_url(self, obj):
        target = self._linked_target(obj)
        if target is None:
            return None
        model = getattr(obj.content_type, 'model', None)
        if model == 'project':
            return f'/projects/{target.pk}'
        if model == 'task':
            return f'/projects/{target.project_id}/tasks/{target.pk}'
        if model == 'ticket':
            return f'/tickets/{target.pk}'
        return None

    def get_linked_project_id(self, obj):
        target = self._linked_target(obj)
        if target is None:
            return None
        model = getattr(obj.content_type, 'model', None)
        if model == 'project':
            return target.pk
        if model == 'task':
            return target.project_id
        return None

    def get_linked_project_name(self, obj):
        target = self._linked_target(obj)
        if target is None:
            return None
        model = getattr(obj.content_type, 'model', None)
        if model == 'project':
            return target.name
        if model == 'task':
            return target.project.name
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

class DocumentTemplateSerializer(serializers.ModelSerializer):
    created_by_details = serializers.SerializerMethodField()

    class Meta:
        model = DocumentTemplate
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def validate_name(self, value):
        name = (value or '').strip()
        if not name:
            raise serializers.ValidationError('Template name is required.')
        return name

    def get_created_by_details(self, obj):
        if obj.created_by:
            return {'id': obj.created_by.id, 'username': obj.created_by.username}
        return None


class WikiPageSerializer(serializers.ModelSerializer):
    created_by_details = serializers.SerializerMethodField()
    last_edited_by_details = serializers.SerializerMethodField()
    child_pages_count = serializers.SerializerMethodField()
    project_name = serializers.CharField(
        source='project.name', read_only=True, default=None,
    )
    
    class Meta:
        model = WikiPage
        fields = '__all__'
        read_only_fields = [
            'created_by', 'last_edited_by', 'created_at', 'updated_at',
            'view_count', 'slug', 'deleted_at', 'deleted_by',
            'edit_revision',
        ]
    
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

class DocumentApprovalSerializer(serializers.ModelSerializer):
    document_title = serializers.CharField(source='document.title', read_only=True)
    document_version = serializers.IntegerField(
        source='document.version', read_only=True,
    )
    document_category = serializers.CharField(
        source='document.category', read_only=True,
    )
    document_file_url = serializers.SerializerMethodField()
    requested_by_details = UserSerializer(source='requested_by', read_only=True)
    decided_by_details = UserSerializer(source='decided_by', read_only=True)
    can_decide = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()

    class Meta:
        model = DocumentApproval
        fields = '__all__'
        read_only_fields = [
            'requested_by', 'status', 'decided_by', 'decision_note',
            'created_at', 'decided_at', 'updated_at',
        ]

    def get_document_file_url(self, obj):
        document = obj.document
        if document is None or not document.file:
            return None
        request = self.context.get('request')
        return media_url(
            document.file.name, getattr(request, 'user', None), request,
        )

    def _request_user(self):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return request.user
        return None

    def get_can_decide(self, obj):
        from .access import is_document_approver

        user = self._request_user()
        return bool(
            user is not None
            and obj.status == DocumentApproval.Status.PENDING
            and is_document_approver(user, obj)
        )

    def get_can_cancel(self, obj):
        user = self._request_user()
        return bool(
            user is not None
            and obj.status == DocumentApproval.Status.PENDING
            and obj.requested_by_id == user.id
        )

    def validate(self, attrs):
        document = attrs.get('document')
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if document is not None:
            # Do not confirm that a document exists to someone who cannot see
            # it. The view refuses the request with a permission error.
            if user is not None and user.is_authenticated and not user.is_superuser:
                from .access import visible_documents

                if not visible_documents(user).filter(pk=document.pk).exists():
                    return attrs
            existing = DocumentApproval.objects.filter(
                document=document, status=DocumentApproval.Status.PENDING,
            )
            if self.instance is not None:
                existing = existing.exclude(pk=self.instance.pk)
            if existing.exists():
                raise serializers.ValidationError(
                    'A pending approval request already exists for this document.'
                )
        return attrs


class SavedViewSerializer(serializers.ModelSerializer):
    class Meta:
        model = SavedView
        fields = '__all__'
        read_only_fields = ['user', 'created_at', 'updated_at']
