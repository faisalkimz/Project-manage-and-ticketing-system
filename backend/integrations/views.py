import json

from django.conf import settings
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import redirect
from django.urls import reverse
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from projects.access import can_access_project, projects_for, project_role, MANAGER_ROLES
from users.models import User
from projects.models import Project
from users.utils import user_has_role

from users.permissions import require_project_creator

from .calendar_sync import CalendarSyncError, sync_calendar
from .excel_import import (
    import_excel_projects, import_excel_tasks,
)
from .importer import ImportValidationError, import_jira_csv, import_trello_board
from .models import (
    CalendarConnection, DropboxConnection, DropboxFolder,
    GoogleDriveConnection, GoogleDriveFolder, ImportJob,
    RepositoryConnection, SlackChannel, SlackConnection, TeamsChannel,
    TeamsConnection,
)
from .serializers import (
    CalendarConnectionSerializer, DropboxConnectionSerializer,
    DropboxFolderSerializer, GoogleDriveConnectionSerializer,
    GoogleDriveFolderSerializer, ImportJobSerializer,
    RepositoryConnectionSerializer, SlackChannelSerializer,
    SlackConnectionSerializer, TeamsChannelSerializer,
    TeamsConnectionSerializer,
)
from .slack_sync import (
    SlackSyncError, build_authorize_url, exchange_code, handle_event_payload,
    save_oauth_connection, slack_configured, sync_slack, user_from_state,
    verify_slack_signature,
)
from .sync import SyncError, sync_connection
from . import dropbox_sync, drive_sync, teams_sync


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


class SlackConnectionViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin, mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Each user connects their own Slack app. Tokens are never returned."""

    serializer_class = SlackConnectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return SlackConnection.objects.filter(user=self.request.user)

    def _redirect_uri(self, request):
        return settings.SLACK_REDIRECT_URI or request.build_absolute_uri(
            reverse('slack-connection-callback')
        )

    @action(detail=False, methods=['get'])
    def authorize(self, request):
        configured = slack_configured()
        url = ''
        if configured:
            try:
                url = build_authorize_url(request.user, self._redirect_uri(request))
            except SlackSyncError:
                configured = False
        return Response({
            'configured': configured,
            'url': url,
            'signing_configured': bool(settings.SLACK_SIGNING_SECRET),
        })

    @action(
        detail=False, methods=['get'], url_path='callback',
        permission_classes=[AllowAny], authentication_classes=[],
    )
    def callback(self, request):
        frontend = f'{settings.FRONTEND_URL}/integrations'
        if request.query_params.get('error'):
            return redirect(f'{frontend}?slack=error')
        user_id = user_from_state(request.query_params.get('state', ''))
        code = request.query_params.get('code', '')
        if not user_id or not code:
            return redirect(f'{frontend}?slack=error')
        user = User.objects.filter(pk=user_id).first()
        if user is None:
            return redirect(f'{frontend}?slack=error')
        try:
            body = exchange_code(code, self._redirect_uri(request))
            save_oauth_connection(user, body)
        except SlackSyncError:
            return redirect(f'{frontend}?slack=error')
        return redirect(f'{frontend}?slack=connected')

    @action(detail=True, methods=['post'])
    def sync(self, request, pk=None):
        connection = self.get_object()
        if not connection.is_active:
            return Response(
                {'error': 'This Slack connection is paused. Activate it before syncing.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            summary = sync_slack(connection)
        except SlackSyncError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        connection.refresh_from_db()
        return Response({
            'connection': SlackConnectionSerializer(
                connection, context={'request': request},
            ).data,
            'summary': summary,
        })


class SlackChannelViewSet(
    mixins.ListModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet,
):
    """List synced channels and choose which ones become tasks."""

    serializer_class = SlackChannelSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        qs = SlackChannel.objects.filter(
            connection__user=self.request.user,
        ).select_related('connection', 'project')
        connection_id = self.request.query_params.get('connection')
        if connection_id:
            qs = qs.filter(connection_id=connection_id)
        return qs


class SlackEventsWebhookView(APIView):
    """Slack Events API callback. It checks the Slack signing secret."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        if not settings.SLACK_SIGNING_SECRET:
            return Response(
                {'error': 'Slack signing secret is not configured.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not verify_slack_signature(request.headers, request.body):
            return Response(
                {'error': 'Invalid Slack signature.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            payload = json.loads(request.body or b'{}')
        except (TypeError, ValueError):
            return Response(
                {'error': 'Invalid payload.'}, status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(payload, dict):
            return Response(
                {'error': 'Invalid payload.'}, status=status.HTTP_400_BAD_REQUEST,
            )
        if payload.get('type') == 'url_verification':
            return Response({'challenge': payload.get('challenge', '')})
        event = handle_event_payload(payload)
        return Response({'ok': True, 'stored': event is not None})


class TeamsConnectionViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin, mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Each user connects their own Microsoft Teams account. Tokens stay hidden."""

    serializer_class = TeamsConnectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return TeamsConnection.objects.filter(user=self.request.user)

    def _redirect_uri(self, request):
        return settings.TEAMS_REDIRECT_URI or request.build_absolute_uri(
            reverse('teams-connection-callback')
        )

    @action(detail=False, methods=['get'])
    def authorize(self, request):
        configured = teams_sync.teams_configured()
        url = ''
        if configured:
            try:
                url = teams_sync.build_authorize_url(request.user, self._redirect_uri(request))
            except teams_sync.TeamsSyncError:
                configured = False
        return Response({
            'configured': configured,
            'url': url,
            'webhook_configured': bool(settings.TEAMS_WEBHOOK_SECRET),
        })

    @action(
        detail=False, methods=['get'], url_path='callback',
        permission_classes=[AllowAny], authentication_classes=[],
    )
    def callback(self, request):
        frontend = f'{settings.FRONTEND_URL}/integrations'
        if request.query_params.get('error'):
            return redirect(f'{frontend}?teams=error')
        user_id = teams_sync.user_from_state(request.query_params.get('state', ''))
        code = request.query_params.get('code', '')
        if not user_id or not code:
            return redirect(f'{frontend}?teams=error')
        user = User.objects.filter(pk=user_id).first()
        if user is None:
            return redirect(f'{frontend}?teams=error')
        try:
            body = teams_sync.exchange_code(code, self._redirect_uri(request))
            teams_sync.save_oauth_connection(user, body)
        except teams_sync.TeamsSyncError:
            return redirect(f'{frontend}?teams=error')
        return redirect(f'{frontend}?teams=connected')

    @action(detail=True, methods=['post'])
    def sync(self, request, pk=None):
        connection = self.get_object()
        if not connection.is_active:
            return Response(
                {'error': 'This Teams connection is paused. Activate it before syncing.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        notification_url = settings.TEAMS_WEBHOOK_URL or request.build_absolute_uri(
            reverse('teams-events')
        )
        try:
            summary = teams_sync.sync_teams(connection, notification_url)
        except teams_sync.TeamsSyncError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        connection.refresh_from_db()
        return Response({
            'connection': TeamsConnectionSerializer(
                connection, context={'request': request},
            ).data,
            'summary': summary,
        })


class TeamsChannelViewSet(
    mixins.ListModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet,
):
    """List synced Teams channels and choose which ones become tasks."""

    serializer_class = TeamsChannelSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        qs = TeamsChannel.objects.filter(
            connection__user=self.request.user,
        ).select_related('connection', 'project')
        connection_id = self.request.query_params.get('connection')
        if connection_id:
            qs = qs.filter(connection_id=connection_id)
        return qs


class TeamsEventsWebhookView(APIView):
    """Microsoft Graph change notifications. It checks the client state secret."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        if not settings.TEAMS_WEBHOOK_SECRET:
            return Response(
                {'error': 'Teams webhook secret is not configured.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        validation_token = request.query_params.get('validationToken')
        if validation_token:
            return HttpResponse(validation_token, content_type='text/plain')
        try:
            payload = json.loads(request.body or b'{}')
        except (TypeError, ValueError):
            return Response(
                {'error': 'Invalid payload.'}, status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(payload, dict):
            return Response(
                {'error': 'Invalid payload.'}, status=status.HTTP_400_BAD_REQUEST,
            )
        event = teams_sync.handle_notification(payload)
        return Response({'ok': True, 'stored': event is not None})


class GoogleDriveConnectionViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin, mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Each user connects their own Google Drive. Tokens stay hidden."""

    serializer_class = GoogleDriveConnectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return GoogleDriveConnection.objects.filter(user=self.request.user)

    def _redirect_uri(self, request):
        return settings.GOOGLE_DRIVE_REDIRECT_URI or request.build_absolute_uri(
            reverse('drive-connection-callback')
        )

    @action(detail=False, methods=['get'])
    def authorize(self, request):
        configured = drive_sync.drive_configured()
        url = ''
        if configured:
            try:
                url = drive_sync.build_authorize_url(request.user, self._redirect_uri(request))
            except drive_sync.GoogleDriveSyncError:
                configured = False
        return Response({'configured': configured, 'url': url})

    @action(
        detail=False, methods=['get'], url_path='callback',
        permission_classes=[AllowAny], authentication_classes=[],
    )
    def callback(self, request):
        frontend = f'{settings.FRONTEND_URL}/integrations'
        if request.query_params.get('error'):
            return redirect(f'{frontend}?drive=error')
        user_id = drive_sync.user_from_state(request.query_params.get('state', ''))
        code = request.query_params.get('code', '')
        if not user_id or not code:
            return redirect(f'{frontend}?drive=error')
        user = User.objects.filter(pk=user_id).first()
        if user is None:
            return redirect(f'{frontend}?drive=error')
        try:
            body = drive_sync.exchange_code(code, self._redirect_uri(request))
            drive_sync.save_oauth_connection(user, body)
        except drive_sync.GoogleDriveSyncError:
            return redirect(f'{frontend}?drive=error')
        return redirect(f'{frontend}?drive=connected')

    @action(detail=True, methods=['post'])
    def sync(self, request, pk=None):
        connection = self.get_object()
        if not connection.is_active:
            return Response(
                {'error': 'This Google Drive connection is paused. Activate it before syncing.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            summary = drive_sync.sync_drive(connection)
        except drive_sync.GoogleDriveSyncError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        connection.refresh_from_db()
        return Response({
            'connection': GoogleDriveConnectionSerializer(
                connection, context={'request': request},
            ).data,
            'summary': summary,
        })


class GoogleDriveFolderViewSet(
    mixins.ListModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet,
):
    """List synced Drive folders and choose which ones import files."""

    serializer_class = GoogleDriveFolderSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        qs = GoogleDriveFolder.objects.filter(
            connection__user=self.request.user,
        ).select_related('connection', 'project')
        connection_id = self.request.query_params.get('connection')
        if connection_id:
            qs = qs.filter(connection_id=connection_id)
        return qs


class DropboxConnectionViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin, mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Each user connects their own Dropbox account. Tokens stay hidden."""

    serializer_class = DropboxConnectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return DropboxConnection.objects.filter(user=self.request.user)

    def _redirect_uri(self, request):
        return settings.DROPBOX_REDIRECT_URI or request.build_absolute_uri(
            reverse('dropbox-connection-callback')
        )

    @action(detail=False, methods=['get'])
    def authorize(self, request):
        configured = dropbox_sync.dropbox_configured()
        url = ''
        if configured:
            try:
                url = dropbox_sync.build_authorize_url(
                    request.user, self._redirect_uri(request),
                )
            except dropbox_sync.DropboxSyncError:
                configured = False
        return Response({'configured': configured, 'url': url})

    @action(
        detail=False, methods=['get'], url_path='callback',
        permission_classes=[AllowAny], authentication_classes=[],
    )
    def callback(self, request):
        frontend = f'{settings.FRONTEND_URL}/integrations'
        if request.query_params.get('error'):
            return redirect(f'{frontend}?dropbox=error')
        user_id = dropbox_sync.user_from_state(request.query_params.get('state', ''))
        code = request.query_params.get('code', '')
        if not user_id or not code:
            return redirect(f'{frontend}?dropbox=error')
        user = User.objects.filter(pk=user_id).first()
        if user is None:
            return redirect(f'{frontend}?dropbox=error')
        try:
            body = dropbox_sync.exchange_code(code, self._redirect_uri(request))
            dropbox_sync.save_oauth_connection(user, body)
        except dropbox_sync.DropboxSyncError:
            return redirect(f'{frontend}?dropbox=error')
        return redirect(f'{frontend}?dropbox=connected')

    @action(detail=True, methods=['post'])
    def sync(self, request, pk=None):
        connection = self.get_object()
        if not connection.is_active:
            return Response(
                {'error': 'This Dropbox connection is paused. Activate it before syncing.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            summary = dropbox_sync.sync_dropbox(connection)
        except dropbox_sync.DropboxSyncError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        connection.refresh_from_db()
        return Response({
            'connection': DropboxConnectionSerializer(
                connection, context={'request': request},
            ).data,
            'summary': summary,
        })


class DropboxFolderViewSet(
    mixins.ListModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet,
):
    """List synced Dropbox folders and choose which ones import files."""

    serializer_class = DropboxFolderSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        qs = DropboxFolder.objects.filter(
            connection__user=self.request.user,
        ).select_related('connection', 'project')
        connection_id = self.request.query_params.get('connection')
        if connection_id:
            qs = qs.filter(connection_id=connection_id)
        return qs


class MarketplaceView(APIView):
    """App directory built from real connections and server settings."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        from .marketplace import build_marketplace

        return Response(build_marketplace(request.user))
