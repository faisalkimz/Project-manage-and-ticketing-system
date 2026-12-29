"""Google Drive app sync: OAuth, token refresh, folders and file import.

A user connects a Google account through OAuth. The saved access token is
refreshed with its refresh token. Sync lists the Drive folders, pulls files
from folders the user turned on, and imports each new or changed file as a
project document linked to the folder's project.
"""
import base64
import json
import re
from datetime import timedelta
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.contrib.contenttypes.models import ContentType
from django.core import signing
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.exceptions import ValidationError

from core_api.upload_types import check_uploaded_file
from .models import GoogleDriveConnection, GoogleDriveFile, GoogleDriveFolder

AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
TOKEN_URL = 'https://oauth2.googleapis.com/token'
DRIVE_API = 'https://www.googleapis.com/drive/v3'
DRIVE_SCOPES = 'openid email https://www.googleapis.com/auth/drive.readonly'
FOLDER_MIME = 'application/vnd.google-apps.folder'
GOOGLE_EXPORTS = {
    'application/vnd.google-apps.document': ('text/plain', '.txt'),
    'application/vnd.google-apps.spreadsheet': ('text/csv', '.csv'),
    'application/vnd.google-apps.presentation': ('text/plain', '.txt'),
}
REQUEST_TIMEOUT = 15
MAX_FOLDERS = 200
MAX_FILE_BYTES = 10 * 1024 * 1024
STATE_MAX_AGE = 600
STATE_SALT = 'integrations.drive.oauth'
UNSAFE_NAME_RE = re.compile(r'[^A-Za-z0-9._ -]+')


class GoogleDriveSyncError(Exception):
    """Google Drive could not be reached, or refused the access token."""


def _credentials():
    return (
        getattr(settings, 'GOOGLE_DRIVE_CLIENT_ID', ''),
        getattr(settings, 'GOOGLE_DRIVE_CLIENT_SECRET', ''),
    )


def drive_configured():
    client_id, client_secret = _credentials()
    return bool(client_id and client_secret)


def build_authorize_url(user, redirect_uri):
    client_id, _ = _credentials()
    if not client_id:
        raise GoogleDriveSyncError('Google Drive sign-in is not configured.')
    state = signing.dumps({'user_id': user.pk}, salt=STATE_SALT)
    query = urlencode({
        'client_id': client_id,
        'redirect_uri': redirect_uri,
        'response_type': 'code',
        'scope': DRIVE_SCOPES,
        'access_type': 'offline',
        'prompt': 'consent',
        'state': state,
    })
    return f'{AUTHORIZE_URL}?{query}'


def user_from_state(state):
    try:
        data = signing.loads(state, salt=STATE_SALT, max_age=STATE_MAX_AGE)
    except signing.BadSignature:
        return None
    return data.get('user_id')


def _decode_id_token(token):
    """Read the claims from the id_token the token endpoint just returned."""
    try:
        payload = (token or '').split('.')[1]
        payload += '=' * (-len(payload) % 4)
        data = json.loads(base64.urlsafe_b64decode(payload.encode('utf-8')))
    except (IndexError, ValueError, TypeError):
        return {}
    return data if isinstance(data, dict) else {}


def _expires_at(body, now=None):
    if not body.get('expires_in'):
        return None
    try:
        return (now or timezone.now()) + timedelta(seconds=int(body['expires_in']))
    except (TypeError, ValueError):
        return None


def _post_token(data):
    try:
        response = requests.post(TOKEN_URL, data=data, timeout=REQUEST_TIMEOUT)
    except requests.RequestException as exc:
        raise GoogleDriveSyncError(f'Could not reach Google sign-in: {exc}')
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not response.ok or not isinstance(body, dict) or not body.get('access_token'):
        error = ''
        if isinstance(body, dict):
            error = body.get('error_description') or body.get('error') or ''
        raise GoogleDriveSyncError(
            f'Google sign-in failed: {error or f"HTTP {response.status_code}"}'
        )
    return body


def exchange_code(code, redirect_uri):
    client_id, client_secret = _credentials()
    if not client_id or not client_secret:
        raise GoogleDriveSyncError('Google Drive sign-in is not configured.')
    return _post_token({
        'client_id': client_id,
        'client_secret': client_secret,
        'grant_type': 'authorization_code',
        'code': code,
        'redirect_uri': redirect_uri,
    })


def save_oauth_connection(user, body):
    """Store the token data from the token endpoint on the user's connection."""
    token = body.get('access_token')
    if not token:
        raise GoogleDriveSyncError('Google returned no Drive token.')
    claims = _decode_id_token(body.get('id_token') or '')
    existing = GoogleDriveConnection.objects.filter(user=user).first()
    refresh_token = body.get('refresh_token') or (
        existing.refresh_token if existing else ''
    )
    connection, _ = GoogleDriveConnection.objects.update_or_create(
        user=user,
        defaults={
            'account_id': (claims.get('sub') or '')[:64],
            'account_email': (claims.get('email') or claims.get('name') or '')[:255],
            'access_token': token,
            'refresh_token': refresh_token,
            'token_expires_at': _expires_at(body),
            'scopes': body.get('scope') or '',
            'enterprise': user.enterprise,
        },
    )
    return connection


def _fresh_access_token(connection):
    now = timezone.now()
    expires_at = connection.token_expires_at
    if expires_at is None or expires_at > now + timedelta(seconds=60):
        return connection.access_token
    if not connection.refresh_token:
        raise GoogleDriveSyncError('The Google Drive token expired. Connect Google Drive again.')
    client_id, client_secret = _credentials()
    if not client_id or not client_secret:
        raise GoogleDriveSyncError(
            'The Google Drive token expired, and the Drive app is not configured.'
        )
    body = _post_token({
        'grant_type': 'refresh_token',
        'client_id': client_id,
        'client_secret': client_secret,
        'refresh_token': connection.refresh_token,
    })
    connection.access_token = body['access_token']
    if body.get('refresh_token'):
        connection.refresh_token = body['refresh_token']
    connection.token_expires_at = _expires_at(body, now)
    connection.save(update_fields=[
        'access_token', 'refresh_token', 'token_expires_at', 'updated_at',
    ])
    return connection.access_token


def _drive_get(connection, path, params=None):
    token = _fresh_access_token(connection)
    url = f'{DRIVE_API}/{path.lstrip("/")}'
    try:
        response = requests.get(
            url, headers={'Authorization': f'Bearer {token}'},
            params=params or {}, timeout=REQUEST_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise GoogleDriveSyncError(f'Could not reach Google Drive: {exc}')
    if not response.ok:
        error = ''
        try:
            body = response.json()
            raw = body.get('error') if isinstance(body, dict) else None
            if isinstance(raw, dict):
                raw = raw.get('message') or raw.get('status')
            error = raw if isinstance(raw, str) else ''
        except ValueError:
            pass
        raise GoogleDriveSyncError(
            f'Google Drive refused the request: {error or f"HTTP {response.status_code}"}'
        )
    return response


def _drive_json(connection, path, params=None):
    response = _drive_get(connection, path, params)
    try:
        body = response.json()
    except ValueError:
        body = {}
    return body if isinstance(body, dict) else {}


def sync_folders(connection):
    """List the Drive folders and save them. Returns the count."""
    seen = set()
    page_token = ''
    while True:
        params = {
            'q': f"mimeType = '{FOLDER_MIME}' and trashed = false",
            'fields': 'nextPageToken, files(id, name)',
            'pageSize': 100,
            'orderBy': 'name',
        }
        if page_token:
            params['pageToken'] = page_token
        body = _drive_json(connection, 'files', params)
        for folder in body.get('files', []):
            folder_id = folder.get('id')
            if not folder_id:
                continue
            seen.add(folder_id)
            GoogleDriveFolder.objects.update_or_create(
                connection=connection,
                folder_id=folder_id,
                defaults={'name': (folder.get('name') or folder_id)[:255]},
            )
            if len(seen) >= MAX_FOLDERS:
                return len(seen)
        page_token = body.get('nextPageToken') or ''
        if not page_token:
            break
    return len(seen)


def _parse_iso(value):
    if not value:
        return None
    parsed = parse_datetime(str(value))
    if parsed is None:
        return None
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed)
    return parsed


def _safe_filename(name, extension=''):
    cleaned = UNSAFE_NAME_RE.sub('_', name or 'drive-file').strip(' .') or 'drive-file'
    if extension and not cleaned.lower().endswith(extension):
        cleaned = f'{cleaned}{extension}'
    return cleaned[:200]


def _download_file(connection, file):
    """Return (content bytes, mime type, filename extension) for one Drive file."""
    file_id = file['id']
    mime = file.get('mimeType') or ''
    if mime in GOOGLE_EXPORTS:
        export_mime, extension = GOOGLE_EXPORTS[mime]
        response = _drive_get(
            connection, f'files/{file_id}/export', {'mimeType': export_mime},
        )
        return response.content, export_mime, extension
    response = _drive_get(connection, f'files/{file_id}', {'alt': 'media'})
    return response.content, mime or 'application/octet-stream', ''


def _save_document(connection, folder, project, project_ct, file, modified,
                   content, mime, extension):
    """Create or update the project document for one Drive file."""
    from knowledge.models import Document

    file_id = file['id']
    name = (file.get('name') or file_id)[:255]
    filename = _safe_filename(name, extension)
    check_uploaded_file(SimpleUploadedFile(filename, b'', content_type=mime))
    link = GoogleDriveFile.objects.filter(
        connection=connection, file_id=file_id,
    ).first()
    document = None
    if link is not None:
        if link.document_id is None:
            raise GoogleDriveSyncError(
                f'The document for "{name}" was deleted in Knowledge.'
            )
        document = Document.all_objects.filter(pk=link.document_id).first()
        if document is None or document.deleted_at is not None:
            raise GoogleDriveSyncError(
                f'The document for "{name}" was deleted in Knowledge.'
            )
    try:
        with transaction.atomic():
            if document is not None:
                document.file.save(filename, ContentFile(content), save=False)
                document.title = name
                document.file_size = len(content)
                document.file_type = mime[:100]
                document.version = (document.version or 1) + 1
                document.version_note = 'Updated from Google Drive'
                document.save()
                action = 'updated'
            else:
                document = Document.objects.create(
                    title=name,
                    description=f'Imported from Google Drive folder "{folder.name}".',
                    category=Document.Category.PROJECT_DOC,
                    content_type=project_ct,
                    object_id=project.id,
                    uploaded_by=connection.user,
                    file_size=len(content),
                    file_type=mime[:100],
                )
                document.file.save(filename, ContentFile(content), save=True)
                action = 'created'
            GoogleDriveFile.objects.update_or_create(
                connection=connection,
                file_id=file_id,
                defaults={
                    'folder': folder,
                    'name': name,
                    'mime_type': mime[:120],
                    'modified_at': modified,
                    'document': document,
                },
            )
    except Exception as exc:
        raise GoogleDriveSyncError(
            f'Could not save the document for "{name}": {exc}'
        ) from exc
    return action


def sync_files(connection):
    """Import new or changed files from enabled folders. Returns summary counts."""
    from knowledge.models import Document
    from projects.models import Project

    project_ct = ContentType.objects.get_for_model(Project)
    folders = GoogleDriveFolder.objects.filter(
        connection=connection, sync_enabled=True,
    ).select_related('project')
    summary = {
        'folders': folders.count(),
        'files_scanned': 0,
        'documents_created': 0,
        'documents_updated': 0,
        'files_skipped': 0,
        'files_failed': 0,
    }
    for folder in folders:
        project = folder.project
        if project is None or project.is_archived:
            continue
        page_token = ''
        while True:
            params = {
                'q': (
                    f"'{folder.folder_id}' in parents and trashed = false "
                    f"and mimeType != '{FOLDER_MIME}'"
                ),
                'fields': 'nextPageToken, files(id, name, mimeType, size, modifiedTime)',
                'pageSize': 100,
            }
            if page_token:
                params['pageToken'] = page_token
            body = _drive_json(connection, 'files', params)
            for file in body.get('files', []):
                file_id = file.get('id')
                if not file_id:
                    continue
                summary['files_scanned'] += 1
                size = file.get('size')
                try:
                    too_big = size is not None and int(size) > MAX_FILE_BYTES
                except (TypeError, ValueError):
                    too_big = False
                if too_big:
                    summary['files_skipped'] += 1
                    continue
                modified = _parse_iso(file.get('modifiedTime'))
                link = GoogleDriveFile.objects.filter(
                    connection=connection, file_id=file_id,
                ).first()
                if link is not None:
                    document_exists = (
                        link.document_id is not None
                        and Document.objects.filter(pk=link.document_id).exists()
                    )
                    if not document_exists:
                        # The user deleted the document in Knowledge. Do not
                        # import the same Drive file again.
                        summary['files_skipped'] += 1
                        continue
                    if not (
                        modified and (
                            link.modified_at is None or modified > link.modified_at
                        )
                    ):
                        summary['files_skipped'] += 1
                        continue
                try:
                    content, mime, extension = _download_file(connection, file)
                except GoogleDriveSyncError:
                    summary['files_failed'] += 1
                    continue
                if not content:
                    summary['files_skipped'] += 1
                    continue
                try:
                    action = _save_document(
                        connection, folder, project, project_ct, file, modified,
                        content, mime, extension,
                    )
                except ValidationError:
                    summary['files_failed'] += 1
                    continue
                summary[f'documents_{action}'] += 1
            page_token = body.get('nextPageToken') or ''
            if not page_token:
                break
    return summary


def _record_sync(connection, status, error='', summary=None):
    connection.last_synced_at = timezone.now()
    connection.last_sync_status = status
    connection.last_sync_error = error
    fields = ['last_synced_at', 'last_sync_status', 'last_sync_error', 'updated_at']
    if summary is not None:
        connection.last_sync_summary = summary
        fields.append('last_sync_summary')
    connection.save(update_fields=fields)


def sync_drive(connection):
    """Run folder and file sync, and record the result on the connection."""
    try:
        folder_count = sync_folders(connection)
        file_summary = sync_files(connection)
    except GoogleDriveSyncError as exc:
        _record_sync(connection, GoogleDriveConnection.SyncStatus.FAILED, str(exc))
        raise
    summary = {
        'folders': folder_count,
        'synced_folders': file_summary['folders'],
        'files_scanned': file_summary['files_scanned'],
        'documents_created': file_summary['documents_created'],
        'documents_updated': file_summary['documents_updated'],
        'files_skipped': file_summary['files_skipped'],
        'files_failed': file_summary['files_failed'],
    }
    _record_sync(connection, GoogleDriveConnection.SyncStatus.SUCCESS, '', summary)
    return summary
