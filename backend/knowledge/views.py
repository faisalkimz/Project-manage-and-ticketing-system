from rest_framework import viewsets, status, mixins
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import JSONParser, MultiPartParser, FormParser
import io
from xml.sax.saxutils import escape as xml_escape
from django.http import HttpResponse
from django.utils import timezone
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from core_api.upload_types import check_uploaded_file
from activity.models import AuditLog
from core_api.soft_delete import deleted_by_name
from django.db import transaction
from django.db.models import Q
from django.utils.text import slugify
from users.permissions import is_admin
from .access import (
    assert_project_visible, assert_users_shareable, deleted_documents_for,
    deleted_wiki_pages_for, is_document_approver, visible_documents,
    visible_document_templates, visible_folders, visible_wiki_pages,
)
from .models import (
    Document, DocumentTemplate, WikiPage, WikiPageVersion, Folder, SavedView,
    DocumentApproval,
)
from .serializers import (
    DocumentSerializer, DocumentTemplateSerializer, WikiPageSerializer,
    WikiPageVersionSerializer, FolderSerializer, SavedViewSerializer,
    DocumentApprovalSerializer,
)

class DocumentViewSet(viewsets.ModelViewSet):
    queryset = Document.objects.all()
    serializer_class = DocumentSerializer
    permission_classes = [IsAuthenticated]
    # Uploads are multipart, but permission changes and other metadata patches
    # are sent as JSON from the knowledge page.
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    
    def get_queryset(self):
        user = self.request.user
        # Visibility follows the document's own sharing fields AND the project
        # it is attached to, so a public document on a private project stays
        # hidden from people who cannot open that project.
        return visible_documents(user)
    
    def _assert_payload_scope(self, serializer):
        """The attach target and permission list come from the client."""
        data = serializer.validated_data
        content_type = data.get('content_type')
        object_id = data.get('object_id')
        if content_type is not None or object_id is not None:
            from activity.access import assert_content_target_visible

            assert_content_target_visible(self.request.user, content_type, object_id)
        folder = data.get('folder')
        if folder is not None and not visible_folders(
            self.request.user
        ).filter(pk=folder.pk).exists():
            raise PermissionDenied('You do not have access to that folder.')
        assert_users_shareable(self.request.user, data.get('allowed_users'), 'document')

    def perform_create(self, serializer):
        self._assert_payload_scope(serializer)
        # Auto-set file metadata
        file_obj = self.request.FILES.get('file')
        if file_obj:
            serializer.save(
                uploaded_by=self.request.user,
                file_size=file_obj.size,
                file_type=file_obj.content_type
            )
        else:
            serializer.save(uploaded_by=self.request.user)

    def _can_manage(self, document):
        user = self.request.user
        if user.is_superuser or document.uploaded_by_id == user.id:
            return True
        # Admins only moderate documents inside their own company.
        return bool(
            is_admin(user)
            and user.enterprise_id is not None
            and document.uploaded_by is not None
            and document.uploaded_by.enterprise_id == user.enterprise_id
        )

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the uploader or an admin can change this document.')
        self._assert_payload_scope(serializer)
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the uploader or an admin can delete this document.')
        Document.all_objects.filter(pk=instance.pk).update(
            deleted_at=timezone.now(), deleted_by=self.request.user,
        )

    @action(detail=False, methods=['get'], url_path='link-targets')
    def link_targets(self, request):
        """Projects and tasks the caller may link a document to."""
        from projects.access import projects_for
        from projects.models import Task

        projects = projects_for(request.user).order_by('name')
        project_rows = [
            {'id': project.id, 'name': project.name, 'key': project.key}
            for project in projects
        ]
        tasks = Task.objects.filter(project__in=projects).select_related(
            'project'
        ).order_by('title')
        task_rows = [
            {
                'id': task.id,
                'title': task.title,
                'key': task.key,
                'project_id': task.project_id,
                'project_name': task.project.name,
            }
            for task in tasks
        ]
        return Response({'projects': project_rows, 'tasks': task_rows})

    @action(detail=False, methods=['get'], url_path='deleted')
    def deleted(self, request):
        queryset = deleted_documents_for(request.user).select_related(
            'deleted_by', 'uploaded_by'
        ).order_by('-deleted_at')
        return Response([
            {
                'id': document.id,
                'title': document.title,
                'category': document.category,
                'uploaded_by': document.uploaded_by_id,
                'deleted_at': document.deleted_at,
                'deleted_by': document.deleted_by_id,
                'deleted_by_name': deleted_by_name(document.deleted_by),
                'can_restore': self._can_manage(document),
            }
            for document in queryset
        ])

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        document = deleted_documents_for(request.user).filter(pk=pk).first()
        if document is None:
            return Response(
                {'error': 'Deleted document not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not self._can_manage(document):
            raise PermissionDenied(
                'Only the uploader or an admin can restore this document.'
            )
        Document.all_objects.filter(pk=document.pk).update(
            deleted_at=None, deleted_by=None,
        )
        AuditLog.objects.create(
            user=request.user, action='RESTORE_DOCUMENT',
            content_object=document, details={'document': document.id},
        )
        return Response({'status': 'restored', 'id': document.id})

    def _version_chain(self, document):
        """All live versions connected to this document through parent links."""
        node = document
        seen = {node.pk}
        while node.parent_version_id and node.parent_version_id not in seen:
            parent = Document.objects.filter(pk=node.parent_version_id).first()
            if parent is None:
                break
            seen.add(parent.pk)
            node = parent
        root = node
        chain = []
        visited = set()
        queue = [root]
        while queue:
            current = queue.pop(0)
            if current.pk in visited:
                continue
            visited.add(current.pk)
            chain.append(current)
            children = Document.objects.filter(
                parent_version_id=current.pk,
            ).order_by('version', 'created_at', 'id')
            queue.extend(list(children))
        return chain

    def _visible_version_chain(self, document):
        chain = self._version_chain(document)
        visible_ids = set(
            visible_documents(self.request.user)
            .filter(pk__in=[item.pk for item in chain])
            .values_list('pk', flat=True)
        )
        return [item for item in chain if item.pk in visible_ids]

    @staticmethod
    def _latest_in_chain(chain):
        return max(
            chain,
            key=lambda item: (item.version or 0, item.created_at, item.pk),
        )

    @action(detail=True, methods=['get'])
    def versions(self, request, pk=None):
        """List every visible version in this document's version chain."""
        document = self.get_object()
        chain = self._visible_version_chain(document)
        chain.sort(
            key=lambda item: (item.version or 0, item.created_at, item.pk),
            reverse=True,
        )
        return Response(self.get_serializer(chain, many=True).data)

    @action(detail=True, methods=['post'])
    def create_version(self, request, pk=None):
        """Upload a new version at the end of the document's version chain."""
        document = self.get_object()
        if not self._can_manage(document):
            raise PermissionDenied(
                'Only the uploader or an admin can upload a new version.'
            )
        new_file = request.FILES.get('file')

        if not new_file:
            return Response({'error': 'No file provided'}, status=status.HTTP_400_BAD_REQUEST)
        check_uploaded_file(new_file)
        chain = self._visible_version_chain(document) or [document]
        latest = self._latest_in_chain(chain)
        version_note = str(request.data.get('version_note') or '').strip()[:255]

        new_version = Document.objects.create(
            title=latest.title,
            description=latest.description,
            category=latest.category,
            file=new_file,
            file_size=new_file.size,
            file_type=new_file.content_type,
            uploaded_by=request.user,
            version=(latest.version or 1) + 1,
            parent_version=latest,
            version_note=version_note,
            content_type=latest.content_type,
            object_id=latest.object_id,
            folder=latest.folder,
            is_public=latest.is_public,
        )
        new_version.allowed_users.set(latest.allowed_users.all())
        new_version.tags.set(latest.tags.all())
        return Response(
            self.get_serializer(new_version).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=['post'])
    def restore_version(self, request, pk=None):
        """Create a new latest version from an older version's file."""
        version = self.get_object()
        if not self._can_manage(version):
            raise PermissionDenied(
                'Only the uploader or an admin can restore a version.'
            )
        if not version.file:
            return Response(
                {'error': 'This version has no file to restore.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        chain = self._visible_version_chain(version)
        latest = self._latest_in_chain(chain)
        if version.pk == latest.pk:
            return Response(
                {'error': 'This is already the latest version.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        version_note = str(
            request.data.get('version_note') or (
                f'Restored from v{version.version or 1}'
            )
        ).strip()[:255]
        new_version = Document.objects.create(
            title=latest.title,
            description=latest.description,
            category=latest.category,
            file=version.file.name,
            file_size=version.file_size,
            file_type=version.file_type,
            uploaded_by=request.user,
            version=(latest.version or 1) + 1,
            parent_version=latest,
            version_note=version_note,
            content_type=latest.content_type,
            object_id=latest.object_id,
            folder=latest.folder,
            is_public=latest.is_public,
        )
        new_version.allowed_users.set(latest.allowed_users.all())
        new_version.tags.set(latest.tags.all())
        return Response(
            self.get_serializer(new_version).data,
            status=status.HTTP_201_CREATED,
        )
    
    @action(detail=True, methods=['get'], url_path='export_pdf')
    def export_pdf(self, request, pk=None):
        """Download a document's metadata and description as a PDF."""
        document = self.get_object()
        buffer = io.BytesIO()
        pdf = SimpleDocTemplate(buffer, pagesize=letter, title=document.title)
        styles = getSampleStyleSheet()
        uploaded_by = document.uploaded_by.username if document.uploaded_by else 'Unknown'
        meta = (
            f'Category: {document.get_category_display()} | '
            f'Version: {document.version} | Uploaded by: {uploaded_by} | '
            f'Created: {document.created_at:%Y-%m-%d %H:%M}'
        )
        story = [
            Paragraph(xml_escape(document.title), styles['Title']),
            Spacer(1, 8),
            Paragraph(xml_escape(meta), styles['Normal']),
            Spacer(1, 14),
            Paragraph(xml_escape(document.description or 'No description provided.'), styles['BodyText']),
        ]
        pdf.build(story)
        response = HttpResponse(buffer.getvalue(), content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="document-{document.pk}.pdf"'
        return response

    @action(detail=False, methods=['get'])
    def search(self, request):
        """Search documents by title, description, or tags"""
        query = request.query_params.get('q', '')
        if not query:
            return Response([])
        
        results = self.get_queryset().filter(
            Q(title__icontains=query) | 
            Q(description__icontains=query) |
            Q(tags__name__icontains=query)
        ).distinct()
        
        serializer = self.get_serializer(results, many=True)
        return Response(serializer.data)

class WikiPageViewSet(viewsets.ModelViewSet):
    queryset = WikiPage.objects.all()
    serializer_class = WikiPageSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = 'slug'
    
    def get_queryset(self):
        # Public means "public inside the author's company", so a wiki page
        # never crosses a company boundary.
        return visible_wiki_pages(self.request.user)
    
    def _assert_payload_scope(self, serializer):
        """A page may only belong to a visible project or parent page, and be
        shared inside the caller's company."""
        data = serializer.validated_data
        assert_project_visible(self.request.user, data.get('project'))
        parent = data.get('parent_page')
        if parent is not None and not self.get_queryset().filter(pk=parent.pk).exists():
            raise PermissionDenied('You do not have access to that parent page.')
        assert_users_shareable(self.request.user, data.get('allowed_viewers'), 'page')
        assert_users_shareable(self.request.user, data.get('allowed_editors'), 'page')

    def perform_create(self, serializer):
        self._assert_payload_scope(serializer)
        # Auto-generate slug
        title = serializer.validated_data.get('title')
        slug = slugify(title)
        
        # Ensure unique slug
        original_slug = slug
        counter = 1
        while WikiPage.all_objects.filter(slug=slug).exists():
            slug = f"{original_slug}-{counter}"
            counter += 1
        
        page = serializer.save(
            created_by=self.request.user,
            last_edited_by=self.request.user,
            slug=slug
        )
        
        # Create initial version
        WikiPageVersion.objects.create(
            page=page,
            content=page.content,
            edited_by=self.request.user,
            change_summary="Initial version"
        )
    
    def _can_manage(self, page):
        user = self.request.user
        if user.is_superuser or page.created_by_id == user.id:
            return True
        if page.allowed_editors.filter(id=user.id).exists():
            return True
        return bool(
            is_admin(user)
            and user.enterprise_id is not None
            and page.created_by is not None
            and page.created_by.enterprise_id == user.enterprise_id
        )

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the author or an allowed editor can delete this page.')
        WikiPage.all_objects.filter(pk=instance.pk).update(
            deleted_at=timezone.now(), deleted_by=self.request.user,
        )

    @action(detail=False, methods=['get'], url_path='deleted')
    def deleted(self, request):
        queryset = deleted_wiki_pages_for(request.user).select_related(
            'deleted_by', 'created_by'
        ).order_by('-deleted_at')
        return Response([
            {
                'id': page.id,
                'title': page.title,
                'slug': page.slug,
                'project': page.project_id,
                'deleted_at': page.deleted_at,
                'deleted_by': page.deleted_by_id,
                'deleted_by_name': deleted_by_name(page.deleted_by),
                'can_restore': self._can_manage(page),
            }
            for page in queryset
        ])

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, slug=None):
        page = deleted_wiki_pages_for(request.user).filter(slug=slug).first()
        if page is None:
            return Response(
                {'error': 'Deleted wiki page not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not self._can_manage(page):
            raise PermissionDenied(
                'Only the author or an allowed editor can restore this page.'
            )
        WikiPage.all_objects.filter(pk=page.pk).update(
            deleted_at=None, deleted_by=None,
        )
        AuditLog.objects.create(
            user=request.user, action='RESTORE_WIKI_PAGE',
            content_object=page, details={'wiki_page': page.id, 'slug': page.slug},
        )
        return Response({'status': 'restored', 'id': page.id, 'slug': page.slug})

    @staticmethod
    def _expected_revision(value):
        if value in (None, ''):
            return None
        try:
            return int(value)
        except (TypeError, ValueError):
            from rest_framework.exceptions import ValidationError

            raise ValidationError({'expected_revision': 'Must be an integer.'})

    def _conflict_response(self, page, expected_revision):
        return Response(
            {
                'error': 'This page changed since you started editing.',
                'code': 'edit_conflict',
                'expected_revision': expected_revision,
                'current_revision': page.edit_revision,
                'current': self.get_serializer(page).data,
            },
            status=status.HTTP_409_CONFLICT,
        )

    def _preserve_autosaved_draft(self, page, user):
        """Keep a teammate's autosaved content before another user saves over it."""
        if page.last_edited_by_id is None or page.last_edited_by_id == user.id:
            return
        latest = page.versions.first()
        if latest is not None and latest.content == page.content:
            return
        WikiPageVersion.objects.create(
            page=page,
            content=page.content,
            edited_by=page.last_edited_by,
            change_summary=(
                f'Autosaved draft kept before {user.username} saved a newer change'
            ),
        )

    def update(self, request, *args, **kwargs):
        """Save an edit with an optional optimistic lock on edit_revision."""
        partial = kwargs.pop('partial', False)
        with transaction.atomic():
            visible = self.get_object()
            page = WikiPage.objects.select_for_update().get(pk=visible.pk)
            if not self._can_manage(page):
                raise PermissionDenied(
                    'Only the author or an allowed editor can edit this page.'
                )
            expected = self._expected_revision(request.data.get('expected_revision'))
            if expected is not None and expected != page.edit_revision:
                return self._conflict_response(page, expected)
            serializer = self.get_serializer(page, data=request.data, partial=partial)
            serializer.is_valid(raise_exception=True)
            self._assert_payload_scope(serializer)
            autosave = str(request.data.get('autosave', '')).strip().lower() in (
                '1', 'true', 'yes', 'on',
            )
            if not autosave:
                self._preserve_autosaved_draft(page, request.user)
            page = serializer.save(
                last_edited_by=request.user,
                edit_revision=page.edit_revision + 1,
            )
            if not autosave:
                latest = page.versions.first()
                if latest is None or latest.content != page.content:
                    WikiPageVersion.objects.create(
                        page=page,
                        content=page.content,
                        edited_by=request.user,
                        change_summary=request.data.get('change_summary', 'Updated'),
                    )
        return Response(self.get_serializer(page).data)
    
    @action(detail=True, methods=['get'])
    def view(self, request, slug=None):
        """Increment view count when page is viewed"""
        page = self.get_object()
        page.view_count += 1
        page.save(update_fields=['view_count'])
        serializer = self.get_serializer(page)
        return Response(serializer.data)
    
    @action(detail=True, methods=['get'])
    def versions(self, request, slug=None):
        """Get version history for a wiki page"""
        page = self.get_object()
        versions = page.versions.all()
        serializer = WikiPageVersionSerializer(versions, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'])
    def toggle_pin(self, request, slug=None):
        """Toggle pinned status for a wiki page"""
        page = self.get_object()
        if not self._can_manage(page):
            raise PermissionDenied('Only the author or an allowed editor can pin this page.')
        page.is_pinned = not page.is_pinned
        page.save(update_fields=['is_pinned'])
        return Response({
            'is_pinned': page.is_pinned,
            'message': 'Article pinned' if page.is_pinned else 'Article unpinned'
        })

    @action(detail=True, methods=['post'])
    def restore_version(self, request, slug=None):
        """Restore wiki page content from a previous version"""
        with transaction.atomic():
            visible = self.get_object()
            page = WikiPage.objects.select_for_update().get(pk=visible.pk)
            if not self._can_manage(page):
                raise PermissionDenied(
                    'Only the author or an allowed editor can restore this page.'
                )
            expected = self._expected_revision(request.data.get('expected_revision'))
            if expected is not None and expected != page.edit_revision:
                return self._conflict_response(page, expected)
            version_id = request.data.get('version_id')
            try:
                version = page.versions.get(id=version_id)
            except WikiPageVersion.DoesNotExist:
                return Response(
                    {'error': 'Version not found'},
                    status=status.HTTP_404_NOT_FOUND,
                )

            self._preserve_autosaved_draft(page, request.user)
            page.content = version.content
            page.last_edited_by = request.user
            page.edit_revision += 1
            page.save(update_fields=[
                'content', 'last_edited_by', 'edit_revision', 'updated_at',
            ])

            WikiPageVersion.objects.create(
                page=page,
                content=page.content,
                edited_by=request.user,
                change_summary=f"Restored from version #{version.id}"
            )
        return Response(self.get_serializer(page).data)
    
    @action(detail=False, methods=['get'])
    def search(self, request):
        """Search wiki pages"""
        query = request.query_params.get('q', '')
        if not query:
            return Response([])
        
        results = self.get_queryset().filter(
            Q(title__icontains=query) | 
            Q(content__icontains=query) |
            Q(tags__name__icontains=query)
        ).distinct()
        
        serializer = self.get_serializer(results, many=True)
        return Response(serializer.data)

class DocumentTemplateViewSet(viewsets.ModelViewSet):
    queryset = DocumentTemplate.objects.all()
    serializer_class = DocumentTemplateSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return visible_document_templates(self.request.user).select_related(
            'created_by'
        )

    def _can_manage(self, template):
        user = self.request.user
        if user.is_superuser or template.created_by_id == user.id:
            return True
        return bool(
            is_admin(user)
            and user.enterprise_id is not None
            and template.created_by is not None
            and template.created_by.enterprise_id == user.enterprise_id
        )

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied(
                'Only the creator or a company admin can change this template.'
            )
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied(
                'Only the creator or a company admin can delete this template.'
            )
        instance.delete()


class DocumentApprovalViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """Document approval requests within the caller's visible documents."""
    serializer_class = DocumentApprovalSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        queryset = DocumentApproval.objects.filter(
            Q(document__in=visible_documents(user))
            | Q(requested_by=user)
            | Q(decided_by=user)
        ).select_related(
            'document', 'document__uploaded_by', 'requested_by', 'decided_by',
        ).distinct()
        document_id = self.request.query_params.get('document_id')
        if document_id:
            queryset = queryset.filter(document_id=document_id)
        state = self.request.query_params.get('status')
        if state:
            queryset = queryset.filter(status=state.upper())
        return queryset

    def perform_create(self, serializer):
        from activity.models import AuditLog
        from users.permissions import is_guest

        user = self.request.user
        if is_guest(user):
            raise PermissionDenied('Guests cannot request document approval.')
        document = serializer.validated_data.get('document')
        if document is None or not visible_documents(user).filter(
            pk=document.pk
        ).exists():
            raise PermissionDenied('You do not have access to that document.')
        approval = serializer.save(requested_by=user)
        AuditLog.objects.create(
            user=user,
            action='REQUEST_DOCUMENT_APPROVAL',
            content_object=approval,
            details={'document': document.pk},
        )

    def _decide(self, request, pk, decision):
        from activity.models import AuditLog

        approval = self.get_object()
        if approval.status != DocumentApproval.Status.PENDING:
            return Response(
                {'error': 'This document approval request is already closed.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if approval.requested_by_id == request.user.id:
            raise PermissionDenied('You cannot decide your own approval request.')
        if not is_document_approver(request.user, approval):
            raise PermissionDenied(
                'Only a manager or admin in the same company can decide document approvals.'
            )
        approval.status = decision
        approval.decided_by = request.user
        approval.decided_at = timezone.now()
        approval.decision_note = str(request.data.get('note', '') or '').strip()
        approval.save(update_fields=[
            'status', 'decided_by', 'decided_at', 'decision_note', 'updated_at',
        ])
        AuditLog.objects.create(
            user=request.user,
            action=(
                'APPROVE_DOCUMENT'
                if decision == DocumentApproval.Status.APPROVED
                else 'REJECT_DOCUMENT'
            ),
            content_object=approval,
            details={'decision': decision, 'document': approval.document_id},
        )
        if decision == DocumentApproval.Status.APPROVED:
            from automation.queue import fire_automation_trigger

            fire_automation_trigger(approval.document, 'APPROVAL_GRANTED')
        return Response(self.get_serializer(approval).data)

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        return self._decide(request, pk, DocumentApproval.Status.APPROVED)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        return self._decide(request, pk, DocumentApproval.Status.REJECTED)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        from activity.models import AuditLog

        approval = self.get_object()
        if approval.requested_by_id != request.user.id:
            raise PermissionDenied('Only the requester can cancel this request.')
        if approval.status != DocumentApproval.Status.PENDING:
            return Response(
                {'error': 'Only pending requests can be cancelled.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        approval.status = DocumentApproval.Status.CANCELLED
        approval.decided_at = timezone.now()
        approval.save(update_fields=['status', 'decided_at', 'updated_at'])
        AuditLog.objects.create(
            user=request.user,
            action='CANCEL_DOCUMENT_APPROVAL',
            content_object=approval,
            details={'document': approval.document_id},
        )
        return Response(self.get_serializer(approval).data)


class FolderViewSet(viewsets.ModelViewSet):
    queryset = Folder.objects.all()
    serializer_class = FolderSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        queryset = visible_folders(self.request.user)
        project_id = self.request.query_params.get('project_id')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        parent_id = self.request.query_params.get('parent_folder')
        if parent_id:
            queryset = queryset.filter(parent_folder_id=parent_id)
        return queryset

    def _can_add_child(self, parent):
        if self._can_manage(parent):
            return True
        if parent.project_id:
            from projects.access import can_write_project_tasks

            return can_write_project_tasks(self.request.user, parent.project)
        return False

    def _can_manage(self, folder):
        user = self.request.user
        if user.is_superuser or folder.created_by_id == user.id:
            return True
        # Admins moderate folders inside their own company only.
        return bool(
            is_admin(user)
            and user.enterprise_id is not None
            and folder.created_by_id
            and folder.created_by.enterprise_id == user.enterprise_id
        )

    def _assert_payload_scope(self, serializer):
        data = serializer.validated_data
        assert_project_visible(self.request.user, data.get('project'))
        parent = data.get('parent_folder')
        if parent is not None:
            if not visible_folders(self.request.user).filter(pk=parent.pk).exists():
                raise PermissionDenied('You do not have access to that parent folder.')
            current_parent_id = getattr(serializer.instance, 'parent_folder_id', None)
            if parent.pk != current_parent_id and not self._can_add_child(parent):
                raise PermissionDenied('You cannot add a subfolder to this folder.')
        assert_users_shareable(self.request.user, data.get('allowed_users'), 'folder')
    
    def perform_create(self, serializer):
        self._assert_payload_scope(serializer)
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the creator or an admin can change this folder.')
        self._assert_payload_scope(serializer)
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the creator or an admin can delete this folder.')
        instance.delete()

class SavedViewViewSet(viewsets.ModelViewSet):
    queryset = SavedView.objects.all()
    serializer_class = SavedViewSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        if user.is_superuser:
            queryset = SavedView.objects.all()
        # A shared view is shared inside its owner's company only.
        elif user.enterprise_id:
            shared = Q(is_shared=True, user__enterprise_id=user.enterprise_id)
            queryset = SavedView.objects.filter(Q(user=user) | shared)
        else:
            shared = Q(is_shared=True, user__enterprise_id__isnull=True)
            queryset = SavedView.objects.filter(Q(user=user) | shared)
        view_type = self.request.query_params.get('view_type')
        if view_type:
            queryset = queryset.filter(view_type=view_type)
        return queryset
    
    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def _can_manage(self, saved_view):
        # A shared view is readable by everyone, but only its owner may change
        # or delete it.
        return saved_view.user_id == self.request.user.id

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the owner can change this saved view.')
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the owner can delete this saved view.')
        instance.delete()
    
    @action(detail=True, methods=['post'])
    def set_default(self, request, pk=None):
        """Set this view as the default for the user"""
        saved_view = self.get_object()
        if not self._can_manage(saved_view):
            raise PermissionDenied('You can only make your own saved views the default.')
        
        # Remove default from other views of same type
        SavedView.objects.filter(
            user=request.user,
            view_type=saved_view.view_type,
            is_default=True
        ).update(is_default=False)
        
        # Set this as default
        saved_view.is_default = True
        saved_view.save()
        
        return Response({'status': 'default set'})
