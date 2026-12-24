from django.db.models import Q
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from projects.access import can_access_project, projects_for, project_role, MANAGER_ROLES
from projects.models import Project
from users.utils import user_has_role

from users.permissions import require_project_creator

from .calendar_sync import CalendarSyncError, sync_calendar
from .excel_import import (
    import_excel_projects, import_excel_tasks,
)
from .importer import ImportValidationError, import_jira_csv, import_trello_board
from .models import CalendarConnection, ImportJob, RepositoryConnection
from .serializers import (
    CalendarConnectionSerializer, ImportJobSerializer,
    RepositoryConnectionSerializer,
)
from .sync import SyncError, sync_connection


def _can_manage_project(user, project):
    if getattr(user, 'is_superuser', False):
        return True
    return project_role(user, project) in MANAGER_ROLES or (
        user_has_role(user, 'ADMIN') and user.enterprise_id is not None
        and project.created_by.enterprise_id == user.enterprise_id
    )


def _project_or_error(user, project_id):
    try:
        project = Project.objects.get(pk=project_id)
    except (Project.DoesNotExist, TypeError, ValueError):
        raise ValidationError({'project': 'Project not found.'})
    if not can_access_project(user, project):
        raise PermissionDenied('You do not have access to that project.')
    if not _can_manage_project(user, project):
        raise PermissionDenied('Only a project manager or admin can manage integrations.')
    return project


class RepositoryConnectionViewSet(viewsets.ModelViewSet):
    serializer_class = RepositoryConnectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = RepositoryConnection.objects.filter(
            project__in=projects_for(user)
        ).select_related('project', 'created_by')
        if user.is_superuser:
            return qs
        if user.enterprise_id:
            return qs.filter(
                Q(enterprise_id=user.enterprise_id) | Q(enterprise__isnull=True)
                | Q(created_by=user)
            ).distinct()
        return qs.filter(created_by=user)

    def perform_create(self, serializer):
        project = serializer.validated_data['project']
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        if not _can_manage_project(self.request.user, project):
            raise PermissionDenied('Only a project manager or admin can connect a repository.')
        serializer.save(
            created_by=self.request.user,
            enterprise=self.request.user.enterprise,
        )

    def perform_update(self, serializer):
        connection = self.get_object()
        if not _can_manage_project(self.request.user, connection.project):
            raise PermissionDenied('Only a project manager or admin can change this connection.')
        serializer.save()

    def perform_destroy(self, instance):
        if not _can_manage_project(self.request.user, instance.project):
            raise PermissionDenied('Only a project manager or admin can remove this connection.')
        instance.delete()

    @action(detail=True, methods=['post'])
    def sync(self, request, pk=None):
        connection = self.get_object()
        if not _can_manage_project(request.user, connection.project):
            raise PermissionDenied('Only a project manager or admin can run this sync.')
        if not connection.is_active:
            return Response(
                {'error': 'This connection is paused. Activate it before syncing.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            summary = sync_connection(connection, actor=request.user)
        except SyncError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        connection.refresh_from_db()
        return Response({
            'connection': RepositoryConnectionSerializer(
                connection, context={'request': request},
            ).data,
            'summary': summary,
        })


class CalendarConnectionViewSet(viewsets.ModelViewSet):
    """Each person connects and syncs their own calendar."""

    serializer_class = CalendarConnectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return CalendarConnection.objects.filter(
            user=self.request.user
        ).order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(
            user=self.request.user,
            enterprise=self.request.user.enterprise,
        )

    @action(detail=True, methods=['post'])
    def sync(self, request, pk=None):
        connection = self.get_object()
        if not connection.is_active:
            return Response(
                {'error': 'This calendar sync is paused. Activate it before syncing.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            summary = sync_calendar(connection, actor=request.user)
        except CalendarSyncError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        connection.refresh_from_db()
        return Response({
            'connection': CalendarConnectionSerializer(
                connection, context={'request': request},
            ).data,
            'summary': summary,
        })


class ImportJobViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = ImportJobSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        user = self.request.user
        qs = ImportJob.objects.select_related('project', 'created_by')
        if user.is_superuser:
            return qs
        scope = Q(project__in=projects_for(user))
        # A project import job has no single project, so only its creator sees it.
        scope |= Q(project__isnull=True, created_by=user)
        return qs.filter(scope)

    def create(self, request, *args, **kwargs):
        provider = str(request.data.get('provider') or '').upper()
        allowed = (
            ImportJob.Provider.TRELLO,
            ImportJob.Provider.JIRA,
            ImportJob.Provider.EXCEL,
            ImportJob.Provider.EXCEL_PROJECTS,
        )
        if provider not in allowed:
            return Response(
                {'error': 'provider must be TRELLO, JIRA, EXCEL or EXCEL_PROJECTS.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        upload = request.FILES.get('file')
        if upload is None:
            return Response({'error': 'A file is required.'}, status=status.HTTP_400_BAD_REQUEST)

        project = None
        try:
            if provider == ImportJob.Provider.EXCEL_PROJECTS:
                require_project_creator(request.user)
                summary = import_excel_projects(upload, request.user)
            else:
                project = _project_or_error(request.user, request.data.get('project'))
                if provider == ImportJob.Provider.TRELLO:
                    summary = import_trello_board(project, upload, request.user)
                elif provider == ImportJob.Provider.JIRA:
                    summary = import_jira_csv(project, upload, request.user)
                else:
                    summary = import_excel_tasks(project, upload, request.user)
        except ImportValidationError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        job = ImportJob.objects.create(
            provider=provider,
            project=project,
            file_name=(getattr(upload, 'name', '') or '')[:255],
            summary=summary,
            created_by=request.user,
            enterprise=request.user.enterprise,
        )
        data = self.get_serializer(job).data
        data['summary'] = summary
        return Response(data, status=status.HTTP_201_CREATED)
