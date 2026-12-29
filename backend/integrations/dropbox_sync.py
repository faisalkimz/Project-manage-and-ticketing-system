"""Dropbox app sync: OAuth, token refresh, folders and file import.

A user connects a Dropbox account through OAuth. The saved access token is
refreshed with its refresh token. Sync lists the Dropbox folders, pulls files
from folders the user turned on, and imports each new or changed file as a
project document linked to the folder's project.
"""
import json
import mimetypes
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
from .models import DropboxConnection, DropboxFile, DropboxFolder

AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize'
TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token'
API_URL = 'https://api.dropboxapi.com/2'
CONTENT_URL = 'https://content.dropboxapi.com/2'
REQUEST_TIMEOUT = 15
MAX_PAGES = 20
MAX_FOLDERS = 200
MAX_FILE_BYTES = 10 * 1024 * 1024
STATE_MAX_AGE = 600
STATE_SALT = 'integrations.dropbox.oauth'
UNSAFE_NAME_RE = re.compile(r'[^A-Za-z0-9._ -]+')


class DropboxSyncError(Exception):
    """Dropbox could not be reached, or refused the access token."""


def _credentials():
    return (
        getattr(settings, 'DROPBOX_APP_KEY', ''),
        getattr(settings, 'DROPBOX_APP_SECRET', ''),
    )


def dropbox_configured():
    app_key, app_secret = _credentials()
    return bool(app_key and app_secret)


def build_authorize_url(user, redirect_uri):
    app_key, _ = _credentials()
    if not app_key:
        raise DropboxSyncError('Dropbox sign-in is not configured.')
    state = signing.dumps({'user_id': user.pk}, salt=STATE_SALT)
    query = urlencode({
        'client_id': app_key,
        'redirect_uri': redirect_uri,
        'response_type': 'code',
        'token_access_type': 'offline',
        'state': state,
    })
    return f'{AUTHORIZE_URL}?{query}'


def user_from_state(state):
    try:
        data = signing.loads(state, salt=STATE_SALT, max_age=STATE_MAX_AGE)
    except signing.BadSignature:
        return None
    return data.get('user_id')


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
        raise DropboxSyncError(f'Could not reach Dropbox sign-in: {exc}')
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not response.ok or not isinstance(body, dict) or not body.get('access_token'):
        error = ''
        if isinstance(body, dict):
            error = body.get('error_description') or body.get('error') or ''
        raise DropboxSyncError(
            f'Dropbox sign-in failed: {error or f"HTTP {response.status_code}"}'
        )
    return body


def exchange_code(code, redirect_uri):
    app_key, app_secret = _credentials()
    if not app_key or not app_secret:
        raise DropboxSyncError('Dropbox sign-in is not configured.')
    return _post_token({
        'client_id': app_key,
        'client_secret': app_secret,
        'grant_type': 'authorization_code',
        'code': code,
        'redirect_uri': redirect_uri,
    })


def _account_info(access_token):
    """Read the Dropbox account email and id for a fresh access token."""
    try:
        response = requests.post(
            f'{API_URL}/users/get_current_account',
            headers={'Authorization': f'Bearer {access_token}'},
            timeout=REQUEST_TIMEOUT,
        )
    except requests.RequestException:
        return {}
    if not response.ok:
        return {}
    try:
        body = response.json()
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def save_oauth_connection(user, body):
    """Store the token data from the token endpoint on the user's connection."""
    token = body.get('access_token')
    if not token:
        raise DropboxSyncError('Dropbox returned no access token.')
    account = _account_info(token)
    existing = DropboxConnection.objects.filter(user=user).first()
    refresh_token = body.get('refresh_token') or (
        existing.refresh_token if existing else ''
    )
    email = account.get('email') or ''
    if not email and isinstance(account.get('name'), dict):
        email = account['name'].get('display_name') or ''
    connection, _ = DropboxConnection.objects.update_or_create(
        user=user,
        defaults={
            'account_id': (account.get('account_id') or body.get('account_id') or '')[:64],
            'account_email': email[:255],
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
        raise DropboxSyncError('The Dropbox token expired. Connect Dropbox again.')
    app_key, app_secret = _credentials()
    if not app_key or not app_secret:
        raise DropboxSyncError(
            'The Dropbox token expired, and the Dropbox app is not configured.'
        )
    body = _post_token({
        'grant_type': 'refresh_token',
        'refresh_token': connection.refresh_token,
        'client_id': app_key,
        'client_secret': app_secret,
    })
    connection.access_token = body['access_token']
    if body.get('refresh_token'):
        connection.refresh_token = body['refresh_token']
    connection.token_expires_at = _expires_at(body, now)
    connection.save(update_fields=[
        'access_token', 'refresh_token', 'token_expires_at', 'updated_at',
    ])
    return connection.access_token


def _error_text(response):
    try:
        body = response.json()
    except ValueError:
        return ''
    if not isinstance(body, dict):
        return ''
    return body.get('error_summary') or body.get('error_description') or ''


def _dropbox_json(connection, path, payload):
    token = _fresh_access_token(connection)
    try:
        response = requests.post(
            f'{API_URL}/{path}', headers={
                'Authorization': f'Bearer {token}',
                'Content-Type': 'application/json',
            },
            data=json.dumps(payload), timeout=REQUEST_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise DropboxSyncError(f'Could not reach Dropbox: {exc}')
    if not response.ok:
        error = _error_text(response)
        raise DropboxSyncError(
            f'Dropbox refused the request: {error or f"HTTP {response.status_code}"}'
        )
    try:
        body = response.json()
    except ValueError:
        body = {}
    return body if isinstance(body, dict) else {}


def _dropbox_content(connection, path, arg):
    token = _fresh_access_token(connection)
    try:
        response = requests.post(
            f'{CONTENT_URL}/{path}', headers={
                'Authorization': f'Bearer {token}',
                'Dropbox-API-Arg': json.dumps(arg),
            },
            timeout=REQUEST_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise DropboxSyncError(f'Could not reach Dropbox: {exc}')
    if not response.ok:
        error = _error_text(response)
        raise DropboxSyncError(
            f'Dropbox refused the request: {error or f"HTTP {response.status_code}"}'
        )
    return response.content


def _list_entries(connection):
    """List every file and folder in the account, page by page."""
    entries = []
    cursor = ''
    for _ in range(MAX_PAGES):
        if cursor:
            body = _dropbox_json(connection, 'files/list_folder/continue', {
                'cursor': cursor,
            })
        else:
            body = _dropbox_json(connection, 'files/list_folder', {
                'path': '', 'recursive': True, 'include_deleted': False,
            })
        batch = body.get('entries')
        if isinstance(batch, list):
            entries.extend(batch)
        cursor = body.get('cursor') or ''
        if not body.get('has_more') or not cursor:
            break
    return entries


def sync_folders(connection, entries):
    """Save the Dropbox folders from the listed entries. Returns the count."""
    count = 0
    for entry in entries:
        if entry.get('.tag') != 'folder':
            continue
        path = entry.get('path_lower')
        if not path:
            continue
        DropboxFolder.objects.update_or_create(
            connection=connection,
            folder_id=path[:512],
            defaults={'name': (entry.get('name') or path)[:255]},
        )
        count += 1
        if count >= MAX_FOLDERS:
            break
    return count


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
    cleaned = UNSAFE_NAME_RE.sub('_', name or 'dropbox-file').strip(' .') or 'dropbox-file'
    if extension and not cleaned.lower().endswith(extension):
        cleaned = f'{cleaned}{extension}'
    return cleaned[:200]


def _download_file(connection, entry):
    """Return (content bytes, mime type, filename extension) for one Dropbox file."""
    path = entry.get('path_lower') or ''
    if entry.get('export_info'):
        content = _dropbox_content(
            connection, 'files/export', {'path': path, 'export_format': 'markdown'},
        )
        return content, 'text/markdown', '.md'
    content = _dropbox_content(connection, 'files/download', {'path': path})
    mime = mimetypes.guess_type(entry.get('name') or '')[0] or 'application/octet-stream'
    return content, mime, ''


def _save_document(connection, folder, project, project_ct, entry, file_id,
                   modified, content, mime, extension):
    """Create or update the project document for one Dropbox file."""
    from knowledge.models import Document

    name = (entry.get('name') or file_id)[:255]
    filename = _safe_filename(name, extension)
    check_uploaded_file(SimpleUploadedFile(filename, b'', content_type=mime))
    link = DropboxFile.objects.filter(
        connection=connection, file_id=file_id,
    ).first()
    document = None
    if link is not None:
        if link.document_id is None:
            raise DropboxSyncError(
                f'The document for "{name}" was deleted in Knowledge.'
            )
        document = Document.all_objects.filter(pk=link.document_id).first()
        if document is None or document.deleted_at is not None:
            raise DropboxSyncError(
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
                document.version_note = 'Updated from Dropbox'
                document.save()
                action = 'updated'
            else:
                document = Document.objects.create(
                    title=name,
                    description=f'Imported from Dropbox folder "{folder.name}".',
                    category=Document.Category.PROJECT_DOC,
                    content_type=project_ct,
                    object_id=project.id,
                    uploaded_by=connection.user,
                    file_size=len(content),
                    file_type=mime[:100],
                )
                document.file.save(filename, ContentFile(content), save=True)
                action = 'created'
            DropboxFile.objects.update_or_create(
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
        raise DropboxSyncError(
            f'Could not save the document for "{name}": {exc}'
        ) from exc
    return action


def sync_files(connection, entries):
    """Import new or changed files from enabled folders. Returns summary counts."""
    from knowledge.models import Document
    from projects.models import Project

    project_ct = ContentType.objects.get_for_model(Project)
    folders = list(DropboxFolder.objects.filter(
        connection=connection, sync_enabled=True,
    ).select_related('project'))
    summary = {
        'folders': len(folders),
        'files_scanned': 0,
        'documents_created': 0,
        'documents_updated': 0,
        'files_skipped': 0,
        'files_failed': 0,
    }
    enabled = {
        folder.folder_id: folder for folder in folders
        if folder.project is not None and not folder.project.is_archived
    }
    if not enabled:
        return summary
    for entry in entries:
        if entry.get('.tag') != 'file':
            continue
        path = entry.get('path_lower') or ''
        parent = path.rsplit('/', 1)[0] if '/' in path else ''
        folder = enabled.get(parent)
        if folder is None:
            continue
        project = folder.project
        file_id = (entry.get('id') or path)[:255]
        if not file_id:
            continue
        summary['files_scanned'] += 1
        size = entry.get('size')
        try:
            too_big = size is not None and int(size) > MAX_FILE_BYTES
        except (TypeError, ValueError):
            too_big = False
        if too_big:
            summary['files_skipped'] += 1
            continue
        if entry.get('is_downloadable') is False and not entry.get('export_info'):
            summary['files_skipped'] += 1
            continue
        modified = _parse_iso(entry.get('server_modified'))
        link = DropboxFile.objects.filter(
            connection=connection, file_id=file_id,
        ).first()
        if link is not None:
            document_exists = (
                link.document_id is not None
                and Document.objects.filter(pk=link.document_id).exists()
            )
            if not document_exists:
                # The user deleted the document in Knowledge. Do not import
                # the same Dropbox file again.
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
            content, mime, extension = _download_file(connection, entry)
        except DropboxSyncError:
            summary['files_failed'] += 1
            continue
        if not content:
            summary['files_skipped'] += 1
            continue
        try:
            action = _save_document(
                connection, folder, project, project_ct, entry, file_id,
                modified, content, mime, extension,
            )
        except ValidationError:
            summary['files_failed'] += 1
            continue
        summary[f'documents_{action}'] += 1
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


def sync_dropbox(connection):
    """Run folder and file sync, and record the result on the connection."""
    try:
        entries = _list_entries(connection)
        folder_count = sync_folders(connection, entries)
        file_summary = sync_files(connection, entries)
    except DropboxSyncError as exc:
        _record_sync(connection, DropboxConnection.SyncStatus.FAILED, str(exc))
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
    _record_sync(connection, DropboxConnection.SyncStatus.SUCCESS, '', summary)
    return summary
