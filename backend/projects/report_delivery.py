"""Build and deliver scheduled report emails.

Each active ScheduledReport is due based on its frequency and last_run_at. The
report body is calculated from the same company/project scope as the reports
page. Delivery uses the outbound mail queue so retries and failures are kept.
"""
from datetime import timedelta

from django.db.models import Count, F, Q, Sum
from django.utils import timezone

from notifications.mail_queue import deliver_due, enqueue
from projects.access import projects_for
from projects.models import ScheduledReport, Sprint, Task, done_status_values
from tickets.access import tickets_for
from timetracking.models import TimeEntry


def is_report_due(report, now):
    if not report.last_run_at:
        return True
    if report.frequency == 'DAILY':
        return report.last_run_at.date() < now.date()
    if report.frequency == 'WEEKLY':
        return now - report.last_run_at >= timedelta(days=7)
    if report.frequency == 'MONTHLY':
        return (report.last_run_at.year, report.last_run_at.month) != (now.year, now.month)
    return False


def _target_projects(report):
    projects = projects_for(report.created_by)
    config = report.report_config if isinstance(report.report_config, dict) else {}
    project_id = config.get('project_id')
    if project_id not in (None, '', 'all'):
        try:
            selected = projects.filter(pk=int(project_id)).first()
        except (TypeError, ValueError):
            selected = None
        if selected is not None:
            return projects.filter(pk=selected.pk)
        # A configured project the owner can no longer open must not widen the
        # report to other projects.
        return projects.none()
    return projects


def build_report_body(report, now=None):
    now = now or timezone.now()
    config = report.report_config if isinstance(report.report_config, dict) else {}
    metric = config.get('metric') or 'workload'
    projects = _target_projects(report)
    project_names = list(projects.values_list('name', flat=True))
    lines = [
        f'Report: {report.name}',
        f'Metric: {metric}',
        f'Frequency: {report.get_frequency_display()}',
        f'Generated: {now:%Y-%m-%d %H:%M} UTC',
        f'Scope: {", ".join(project_names) if project_names else "No accessible projects"}',
        '',
    ]

    if metric == 'velocity':
        lines.append('Completed sprints (story points):')
        sprints = Sprint.objects.filter(
            project__in=projects, status=Sprint.Status.COMPLETED,
        ).order_by('-end_date')[:20]
        if not sprints:
            lines.append('- No completed sprints.')
        for sprint in sprints:
            done_points = (
                Task.objects.filter(
                    project=sprint.project, sprint=sprint,
                    status__in=done_status_values(sprint.project),
                ).aggregate(total=Sum('story_points'))['total']
            ) or 0
            lines.append(f'- {sprint.project.name} / {sprint.name}: {done_points} pts done')
    elif metric == 'time_logged':
        lines.append('Time logged by project (hours):')
        entries = (
            TimeEntry.objects.filter(project__in=projects)
            .values('project__name')
            .annotate(minutes=Sum('duration_minutes'))
            .order_by('-minutes')
        )
        if not entries:
            lines.append('- No time entries.')
        for row in entries:
            lines.append(f'- {row["project__name"]}: {round((row["minutes"] or 0) / 60, 1)} h')
    elif metric == 'sla_compliance':
        tickets = tickets_for(report.created_by)
        total = tickets.count()
        breached = tickets.filter(sla_breached=True).count()
        open_count = tickets.exclude(status__in=['CLOSED', 'RESOLVED']).count()
        compliant = total - breached
        rate = round((compliant / total) * 100, 1) if total else 100.0
        lines.append('Ticket SLA compliance:')
        lines.append(f'- Total tickets: {total}')
        lines.append(f'- Open tickets: {open_count}')
        lines.append(f'- SLA breached: {breached}')
        lines.append(f'- Compliance rate: {rate}%')
    else:
        metric = 'workload'
        lines.append('Open task workload by assignee:')
        tasks = Task.objects.filter(project__in=projects).exclude(
            Q(status='DONE')
            | Q(project__custom_statuses__category='DONE', project__custom_statuses__name=F('status'))
        )
        rows = (
            tasks.values('assigned_to__username')
            .annotate(count=Count('id'))
            .order_by('-count')
        )
        if not rows:
            lines.append('- No open tasks.')
        for row in rows:
            name = row['assigned_to__username'] or 'Unassigned'
            lines.append(f'- {name}: {row["count"]} task(s)')

    return '\n'.join(lines)


def deliver_report(report, now=None, force=False):
    now = now or timezone.now()
    if not report.is_active and not force:
        return {'processed': False, 'reason': 'inactive'}
    if not force and not is_report_due(report, now):
        return {'processed': False, 'reason': 'not_due'}

    recipients = [
        str(address).strip() for address in (report.recipients or [])
        if str(address).strip()
    ]
    if not recipients:
        return {'processed': False, 'reason': 'no_recipients'}

    body = build_report_body(report, now)
    subject = f'{report.name} - scheduled report'
    queued = 0
    for address in recipients:
        if enqueue(address, subject, body):
            queued += 1
    sent, failed = deliver_due()
    report.last_run_at = now
    report.save(update_fields=['last_run_at'])
    return {
        'processed': True,
        'queued': queued,
        'sent': sent,
        'failed': failed,
        'last_run_at': now.isoformat(),
    }


def deliver_due_scheduled_reports(now=None):
    now = now or timezone.now()
    results = []
    for report in ScheduledReport.objects.filter(is_active=True).select_related('created_by'):
        result = deliver_report(report, now=now)
        result['report_id'] = report.pk
        result['report_name'] = report.name
        results.append(result)
    return results
