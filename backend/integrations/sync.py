"""Two-way issue sync for GitHub and GitLab, and pull request sync for Bitbucket.

GitHub and GitLab issues become tasks in the linked project. Remote title,
description, priority labels, type labels and due date flow into the task. The
task's done/not-done state flows back to the issue as closed/open.

Bitbucket Cloud removed its issue tracker and Issues API on 20 Aug 2026
(CHANGE-3071), so Bitbucket connections sync pull requests instead. Pull
requests become tasks, and merged, declined or superseded pull requests mark
the task done. Bitbucket state flows one way only, remote to local, because a
task change cannot merge or reopen a pull request.

The sync keeps one link row per remote item, so a second run updates the same
task instead of making a duplicate. Each item is handled on its own, so one
bad item does not stop the rest of the repository.
"""
import base64
from urllib.parse import quote

import requests
from django.db import transaction
from django.utils import timezone

from projects.models import Task, TaskHistory, new_card_status, resolve_task_status

from .mapping import issue_type_from_labels, parse_due_value, priority_from_labels
from .models import ExternalIssueLink, RepositoryConnection

REQUEST_TIMEOUT = 15
MAX_PAGES = 5
PAGE_SIZE = 100


class SyncError(Exception):
    """The repository could not be reached, or refused the token."""


def _github_base(connection):
    return (connection.base_url or 'https://api.github.com').rstrip('/')


def _gitlab_base(connection):
    return (connection.base_url or 'https://gitlab.com/api/v4').rstrip('/')


def _bitbucket_base(connection):
    return (connection.base_url or 'https://api.bitbucket.org/2.0').rstrip('/')


def _headers(connection):
    if connection.provider == RepositoryConnection.Provider.GITHUB:
        return {
            'Authorization': f'Bearer {connection.token}',
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        }
    if connection.provider == RepositoryConnection.Provider.BITBUCKET:
        if connection.username:
            raw = f'{connection.username}:{connection.token}'.encode('utf-8')
            return {
                'Authorization': f'Basic {base64.b64encode(raw).decode("ascii")}',
                'Accept': 'application/json',
            }
        return {
            'Authorization': f'Bearer {connection.token}',
            'Accept': 'application/json',
        }
    return {'PRIVATE-TOKEN': connection.token}


def _error_message(response):
    try:
        body = response.json()
        if isinstance(body, dict):
            error = body.get('error')
            if isinstance(error, dict):
                return str(error.get('message') or error.get('detail') or response.text[:300])
            return str(
                body.get('message') or error or body.get('errors')
                or response.text[:300]
            )
    except ValueError:
        pass
    return response.text[:300]


def _fetch_github_issues(connection):
    url = f"{_github_base(connection)}/repos/{connection.repository}/issues"
    issues = []
    for page in range(1, MAX_PAGES + 1):
        response = requests.get(
            url,
            headers=_headers(connection),
            params={'state': 'all', 'per_page': PAGE_SIZE, 'page': page},
            timeout=REQUEST_TIMEOUT,
        )
        if response.status_code >= 400:
            raise SyncError(f'GitHub returned HTTP {response.status_code}: {_error_message(response)}')
        data = response.json()
        if not isinstance(data, list):
            raise SyncError('GitHub returned an unexpected issue list.')
        # The GitHub issues endpoint also returns pull requests. Those are not
        # tasks on the board, so skip them.
        issues.extend(issue for issue in data if 'pull_request' not in issue)
        if len(data) < PAGE_SIZE:
            break
    return issues


def _fetch_bitbucket_pull_requests(connection):
    url = f"{_bitbucket_base(connection)}/repositories/{connection.repository}/pullrequests"
    params = [
        ('state', 'OPEN'), ('state', 'MERGED'),
        ('state', 'DECLINED'), ('state', 'SUPERSEDED'),
        ('pagelen', 50),
    ]
    pull_requests = []
    for _ in range(MAX_PAGES):
        response = requests.get(
            url, headers=_headers(connection), params=params,
            timeout=REQUEST_TIMEOUT,
        )
        if response.status_code >= 400:
            raise SyncError(f'Bitbucket returned HTTP {response.status_code}: {_error_message(response)}')
        data = response.json()
        if not isinstance(data, dict) or not isinstance(data.get('values'), list):
            raise SyncError('Bitbucket returned an unexpected pull request list.')
        pull_requests.extend(data['values'])
        next_url = data.get('next')
        if not isinstance(next_url, str) or not next_url:
            break
        url, params = next_url, None
    return pull_requests


def _fetch_gitlab_issues(connection):
    project_path = quote(str(connection.repository), safe='')
    url = f"{_gitlab_base(connection)}/projects/{project_path}/issues"
    issues = []
    for page in range(1, MAX_PAGES + 1):
        response = requests.get(
            url,
            headers=_headers(connection),
            params={'scope': 'all', 'per_page': PAGE_SIZE, 'page': page},
            timeout=REQUEST_TIMEOUT,
        )
        if response.status_code >= 400:
            raise SyncError(f'GitLab returned HTTP {response.status_code}: {_error_message(response)}')
        data = response.json()
        if not isinstance(data, list):
            raise SyncError('GitLab returned an unexpected issue list.')
        issues.extend(data)
        if len(data) < PAGE_SIZE:
            break
    return issues


def _issue_fields(connection, issue):
    labels = issue.get('labels') or []
    if connection.provider == RepositoryConnection.Provider.GITHUB:
        external_id = str(issue.get('number') or issue.get('id') or '')
        external_url = issue.get('html_url') or ''
        description = issue.get('body') or ''
        due_value = (issue.get('milestone') or {}).get('due_on') if isinstance(
            issue.get('milestone'), dict
        ) else None
        state = str(issue.get('state') or '').lower()
        remote_done = state == 'closed'
        priority = priority_from_labels(issue.get('labels') or [])
        issue_type = issue_type_from_labels(issue.get('labels') or [])
    elif connection.provider == RepositoryConnection.Provider.GITLAB:
        external_id = str(issue.get('iid') or issue.get('id') or '')
        external_url = issue.get('web_url') or ''
        description = issue.get('description') or ''
        due_value = issue.get('due_date')
        state = str(issue.get('state') or '').lower()
        remote_done = state == 'closed'
        priority = priority_from_labels(issue.get('labels') or [])
        issue_type = issue_type_from_labels(issue.get('labels') or [])
    elif connection.provider == RepositoryConnection.Provider.BITBUCKET:
        return _bitbucket_pull_request_fields(connection, issue)
    else:
        raise SyncError('Unsupported repository provider.')

    if not external_id:
        raise SyncError('The issue has no number or id.')

    return {
        'external_id': external_id,
        'external_url': external_url,
        'remote_done': remote_done,
        'remote_updated_at': parse_due_value(
            issue.get('updated_at') or issue.get('updated_on')
        ),
        'fields': {
            'title': str(issue.get('title') or 'Untitled issue')[:255],
            'description': str(description),
            'priority': priority,
            'issue_type': issue_type,
            'due_date': parse_due_value(due_value),
        },
    }


def _bitbucket_pull_request_fields(connection, pull_request):
    external_id = str(pull_request.get('id') or '')
    if not external_id:
        raise SyncError('The pull request has no id.')
    links = pull_request.get('links') if isinstance(pull_request.get('links'), dict) else {}
    html = links.get('html') if isinstance(links.get('html'), dict) else {}
    external_url = html.get('href') or (
        f'https://bitbucket.org/{connection.repository}/pull-requests/{external_id}'
    )
    state = str(pull_request.get('state') or '').upper()
    return {
        'external_id': external_id,
        'external_url': external_url,
        'remote_done': state in ('MERGED', 'DECLINED', 'SUPERSEDED'),
        'remote_updated_at': parse_due_value(pull_request.get('updated_on')),
        'fields': {
            'title': str(
                pull_request.get('title') or f'Pull request #{external_id}'
            )[:255],
            'description': str(pull_request.get('description') or ''),
            'priority': Task.Priority.MEDIUM,
            'issue_type': Task.IssueType.TASK,
            'due_date': None,
        },
    }


def _closed_status(project):
    done_column = project.custom_statuses.filter(category='DONE').order_by('order', 'id').first()
    if done_column is not None:
        return done_column.name
    return resolve_task_status(project, Task.Status.DONE) or Task.Status.DONE


def _open_status(project):
    return new_card_status(project)


def _set_remote_state(connection, external_id, closed):
    headers = _headers(connection)
    if connection.provider == RepositoryConnection.Provider.GITHUB:
        url = f"{_github_base(connection)}/repos/{connection.repository}/issues/{external_id}"
        response = requests.patch(
            url, headers=headers, json={'state': 'closed' if closed else 'open'},
            timeout=REQUEST_TIMEOUT,
        )
    else:
        project_path = quote(str(connection.repository), safe='')
        url = f"{_gitlab_base(connection)}/projects/{project_path}/issues/{external_id}"
        response = requests.put(
            url, headers=headers,
            json={'state_event': 'close' if closed else 'reopen'},
            timeout=REQUEST_TIMEOUT,
        )
    if response.status_code >= 400:
        raise SyncError(
            f'Could not update issue {external_id}: HTTP {response.status_code} '
            f'{_error_message(response)}'
        )
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not isinstance(body, dict):
        return None
    return parse_due_value(body.get('updated_at') or body.get('updated_on'))


def sync_connection(connection, actor=None):
    """Sync one repository. Return a summary dict. Raise SyncError on a full failure."""
    now = timezone.now()
    try:
        if connection.provider == RepositoryConnection.Provider.BITBUCKET:
            issues = _fetch_bitbucket_pull_requests(connection)
        elif connection.provider == RepositoryConnection.Provider.GITHUB:
            issues = _fetch_github_issues(connection)
        else:
            issues = _fetch_gitlab_issues(connection)
    except Exception as exc:
        message = str(exc)
        connection.last_synced_at = now
        connection.last_sync_status = RepositoryConnection.SyncStatus.FAILED
        connection.last_sync_error = message[:2000]
        connection.last_sync_summary = {}
        connection.save(update_fields=[
            'last_synced_at', 'last_sync_status', 'last_sync_error',
            'last_sync_summary', 'updated_at',
        ])
        if isinstance(exc, SyncError):
            raise
        raise SyncError(message)

    project = connection.project
    created = updated = pushed = unchanged = 0
    errors = []
    # Bitbucket PR state is read only for us: a task change cannot close,
    # merge or reopen a pull request.
    push_state = connection.provider != RepositoryConnection.Provider.BITBUCKET

    for issue in issues:
        try:
            parsed = _issue_fields(connection, issue)
            external_id = parsed['external_id']
            fields = parsed['fields']
            remote_done = parsed['remote_done']
            remote_updated = parsed['remote_updated_at']

            link = ExternalIssueLink.objects.select_related('task').filter(
                connection=connection, external_id=external_id,
            ).first()

            if link is None:
                with transaction.atomic():
                    status = _closed_status(project) if remote_done else _open_status(project)
                    task = Task.objects.create(project=project, status=status, **fields)
                    ExternalIssueLink.objects.create(
                        connection=connection,
                        task=task,
                        external_id=external_id,
                        external_url=parsed['external_url'],
                        remote_updated_at=remote_updated,
                        # Set after the task save, so the next sync does not
                        # mistake the new task for a local change.
                        last_synced_at=timezone.now(),
                    )
                created += 1
                continue

            task = link.task
            local_done = task.status_category == Task.Status.DONE
            local_changed = bool(link.last_synced_at and task.updated_at > link.last_synced_at)
            remote_changed = bool(
                remote_updated and link.remote_updated_at
                and remote_updated != link.remote_updated_at
            ) or bool(remote_updated and link.remote_updated_at is None)

            changed_fields = []
            old_status = task.status
            if remote_changed:
                for field in ('title', 'description', 'priority', 'issue_type', 'due_date'):
                    if getattr(task, field) != fields[field]:
                        setattr(task, field, fields[field])
                        changed_fields.append(field)
                if remote_done != local_done and not local_changed:
                    new_status = _closed_status(project) if remote_done else _open_status(project)
                    if new_status != task.status:
                        task.status = new_status
                        changed_fields.append('status')

            if changed_fields:
                task.save()
                if 'status' in changed_fields:
                    TaskHistory.objects.create(
                        task=task, status=task.status,
                        story_points=task.story_points, changed_by=actor,
                    )
                updated += 1

            # Resolve any remaining state mismatch. A local change wins over an
            # unchanged remote; a remote change wins when the local task did not
            # change since the previous sync.
            current_done = task.status_category == Task.Status.DONE
            if current_done != remote_done:
                if remote_changed and not local_changed:
                    # This can only happen if the remote closing change was not
                    # applied above; apply it now.
                    task.status = _closed_status(project) if remote_done else _open_status(project)
                    task.save(update_fields=['status', 'updated_at'])
                    TaskHistory.objects.create(
                        task=task, status=task.status,
                        story_points=task.story_points, changed_by=actor,
                    )
                    updated += 1
                elif push_state:
                    remote_updated_at = _set_remote_state(
                        connection, external_id, closed=current_done,
                    )
                    pushed += 1
                    if remote_updated_at:
                        remote_updated = remote_updated_at
            elif not changed_fields:
                unchanged += 1

            link.external_url = parsed['external_url']
            if remote_updated:
                link.remote_updated_at = remote_updated
            link.last_synced_at = timezone.now()
            link.save(update_fields=['external_url', 'remote_updated_at', 'last_synced_at'])
        except Exception as exc:
            errors.append(f'{issue.get("number") or issue.get("iid") or issue.get("id") or "issue"}: {exc}')

    summary = {
        'remote_count': len(issues),
        'created': created,
        'updated': updated,
        'pushed': pushed,
        'unchanged': unchanged,
        'error_count': len(errors),
        'errors': errors[:20],
    }
    connection.last_synced_at = now
    connection.last_sync_status = (
        RepositoryConnection.SyncStatus.PARTIAL if errors
        else RepositoryConnection.SyncStatus.SUCCESS
    )
    connection.last_sync_error = '; '.join(errors[:5])[:2000]
    connection.last_sync_summary = summary
    connection.save(update_fields=[
        'last_synced_at', 'last_sync_status', 'last_sync_error',
        'last_sync_summary', 'updated_at',
    ])
    return summary
