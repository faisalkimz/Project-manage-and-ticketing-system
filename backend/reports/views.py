from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.db.models import Count, Q, Avg, F, Sum
from django.utils import timezone
from django.http import HttpResponse
from datetime import date, timedelta
from projects.access import projects_for
from projects.models import (
    Project, ProjectRisk, Task, Sprint, TaskHistory, ProjectStatus,
    annotate_task_done, done_status_values,
)
from tickets.access import tickets_for
from timetracking.capacity import capacity_summary
from timetracking.models import TimeEntry
from users.models import User
from users.utils import user_role_in
from core_api.csv_safety import safe_csv_row
import csv
import io
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter, landscape
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet


def get_accessible_projects_qs(user):
    # Reports must honour the same PRIVATE / TEAM_ONLY / PUBLIC rule as the
    # project list, otherwise a colleague's private project shows up in stats.
    return projects_for(user)


def parse_date_range(request):
    """Read start_date and end_date as YYYY-MM-DD values.

    Returns (start, end, error_response). The dates are optional.
    """
    start_raw = (request.query_params.get('start_date') or '').strip()
    end_raw = (request.query_params.get('end_date') or '').strip()
    try:
        start = date.fromisoformat(start_raw) if start_raw else None
        end = date.fromisoformat(end_raw) if end_raw else None
    except ValueError:
        return None, None, Response(
            {'error': 'Dates must use the YYYY-MM-DD format.'}, status=400,
        )
    if start and end and start > end:
        return None, None, Response(
            {'error': 'start_date must not be after end_date.'}, status=400,
        )
    return start, end, None


def filter_created_range(queryset, start, end):
    """Keep rows whose created_at date is inside the range."""
    if start:
        queryset = queryset.filter(created_at__date__gte=start)
    if end:
        queryset = queryset.filter(created_at__date__lte=end)
    return queryset


def filter_date_range(queryset, field, start, end):
    """Keep rows whose date field is inside the range."""
    if start:
        queryset = queryset.filter(**{f'{field}__gte': start})
    if end:
        queryset = queryset.filter(**{f'{field}__lte': end})
    return queryset


def workload_distribution(workload_tasks, group_fields):
    """Group task totals and open counts. Open means not in a done column."""
    base = annotate_task_done(workload_tasks).exclude(assigned_to=None)
    rows = {}
    for row in base.values(*group_fields).annotate(
        total_tasks=Count('id'), total_points=Sum('story_points'),
    ):
        key = tuple(row[field] for field in group_fields)
        rows[key] = {
            **row,
            'open_tasks': 0,
            'open_points': 0,
        }
    for row in base.filter(is_done_status=False).values(*group_fields).annotate(
        open_tasks=Count('id'), open_points=Sum('story_points'),
    ):
        key = tuple(row[field] for field in group_fields)
        if key in rows:
            rows[key]['open_tasks'] = row['open_tasks']
            rows[key]['open_points'] = row['open_points'] or 0
    output = []
    for row in rows.values():
        row['total_points'] = row['total_points'] or 0
        output.append(row)
    return output


def capacity_window(start, end):
    """Return the date window for workload capacity, defaulting to this week."""
    if start is None and end is None:
        start = timezone.localdate()
        start -= timedelta(days=start.weekday())
    if start is None:
        start = end - timedelta(days=6)
    if end is None:
        end = start + timedelta(days=6)
    return start, end


def include_project_members(rows, project):
    """Add a zero-task row for each project member without assignments."""
    listed = {row.get('assigned_to__id') for row in rows}
    for member in project.members.all():
        if member.id not in listed:
            rows.append({
                'assigned_to__username': member.username,
                'assigned_to__id': member.id,
                'total_tasks': 0,
                'total_points': 0,
                'open_tasks': 0,
                'open_points': 0,
            })
    return rows


def with_workload_capacity(rows, start, end):
    """Add capacity and over-allocation fields to workload rows."""
    user_ids = [
        row.get('assigned_to__id') for row in rows if row.get('assigned_to__id')
    ]
    users = User.objects.in_bulk(user_ids)
    cap_start, cap_end = capacity_window(start, end)
    logged_minutes = dict(
        TimeEntry.objects.filter(
            user_id__in=user_ids,
            start_time__date__gte=cap_start,
            start_time__date__lte=cap_end,
        ).values('user_id').annotate(total=Sum('duration_minutes'))
        .values_list('user_id', 'total')
    )
    for row in rows:
        user = users.get(row.get('assigned_to__id'))
        if user is None:
            row.update({
                'capacity_hours': 0.0, 'scheduled_hours': 0.0, 'holiday_days': 0,
                'logged_hours': 0.0, 'utilization': 0, 'over_allocated': False,
            })
            continue
        row.update(capacity_summary(user, cap_start, cap_end))
        logged_hours = round((logged_minutes.get(user.id) or 0) / 60, 2)
        capacity_hours = row['capacity_hours']
        row.update({
            'logged_hours': logged_hours,
            'utilization': (
                round(logged_hours / capacity_hours * 100)
                if capacity_hours > 0 else 0
            ),
            'over_allocated': logged_hours > capacity_hours,
        })
    return rows


def project_health_rows(projects, start=None, end=None):
    """Grouped task counts and progress for a set of projects."""
    project_list = list(projects)
    project_ids = [project.id for project in project_list]
    tasks = annotate_task_done(Task.objects.filter(project_id__in=project_ids))
    tasks = filter_created_range(tasks, start, end)
    totals = dict(
        tasks.values('project_id').annotate(total=Count('id'))
        .values_list('project_id', 'total')
    )
    completed = dict(
        tasks.filter(is_done_status=True).values('project_id')
        .annotate(total=Count('id')).values_list('project_id', 'total')
    )
    overdue = dict(
        tasks.filter(
            due_date__lt=timezone.now().date(), is_done_status=False,
        ).values('project_id').annotate(total=Count('id'))
        .values_list('project_id', 'total')
    )
    member_counts = dict(
        Project.members.through.objects.filter(project_id__in=project_ids)
        .values('project_id').annotate(total=Count('user_id'))
        .values_list('project_id', 'total')
    )
    data = []
    for project in project_list:
        total_tasks = totals.get(project.id, 0)
        done_tasks = completed.get(project.id, 0)
        overdue_tasks = overdue.get(project.id, 0)
        progress = int((done_tasks / total_tasks * 100)) if total_tasks > 0 else 0
        health = 'ON_TRACK'
        if overdue_tasks > 5:
            health = 'AT_RISK'
        if overdue_tasks > 10:
            health = 'CRITICAL'
        data.append({
            'id': project.id,
            'name': project.name,
            'status': project.status,
            'health_status': project.health_status,
            'progress': progress,
            'total_tasks': total_tasks,
            'completed_tasks': done_tasks,
            'overdue_tasks': overdue_tasks,
            'health': health,
            'members': member_counts.get(project.id, 0),
        })
    return data


def ticket_summary(tickets):
    return {
        'open_tickets': tickets.exclude(status__in=['RESOLVED', 'CLOSED']).count(),
        'sla_breached_tickets': tickets.filter(sla_breached=True).count(),
    }


def project_member_count(project_ids):
    return Project.members.through.objects.filter(
        project_id__in=project_ids,
    ).values('user_id').distinct().count()


class ReportsViewSet(viewsets.ViewSet):
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['get'])
    def dashboard_stats(self, request):
        """Aggregate stats for the main dashboard"""
        user = request.user
        start, end, error = parse_date_range(request)
        if error:
            return error
        
        # Determine scope
        projects = get_accessible_projects_qs(user)
        projects = filter_date_range(projects, 'start_date', start, end)
        tasks = Task.objects.filter(project__in=projects)
        tasks = filter_created_range(tasks, start, end)
        tickets = tickets_for(user)
        
        # KPI 1: Task Completion Rate (This Month)
        now = timezone.now()
        start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        
        created_this_month = tasks.filter(created_at__gte=start_of_month).count()
        completed_this_month = tasks.filter(
            Q(status='DONE') | Q(project__custom_statuses__category='DONE', project__custom_statuses__name=F('status')),
            updated_at__gte=start_of_month,
        ).distinct().count()
        
        return Response({
            'total_projects': projects.count(),
            'active_projects': projects.filter(status='ACTIVE').count(),
            'total_tasks': tasks.count(),
            'my_open_tasks': annotate_task_done(
                tasks.filter(assigned_to=user)
            ).filter(is_done_status=False).count(),
            'completion_rate_monthly': f"{int((completed_this_month / created_this_month * 100) if created_this_month > 0 else 0)}%",
            'open_tickets': tickets.filter(status='OPEN').count()
        })

    @action(detail=False, methods=['get'])
    def team_dashboard(self, request):
        """Team workload, project health and support load for accessible work."""
        user = request.user
        start, end, error = parse_date_range(request)
        if error:
            return error
        projects = list(filter_date_range(
            get_accessible_projects_qs(user), 'start_date', start, end,
        ))
        project_ids = [project.id for project in projects]
        tasks = filter_created_range(
            Task.objects.filter(project_id__in=project_ids), start, end,
        )
        open_tasks = annotate_task_done(tasks).filter(is_done_status=False)
        tickets = tickets_for(user)
        today = timezone.now().date()
        status_rows = (
            annotate_task_done(tasks).values('status')
            .annotate(count=Count('id')).order_by('-count')
        )
        return Response({
            'summary': {
                'projects': len(projects),
                'active_projects': sum(
                    1 for project in projects if project.status == 'ACTIVE'
                ),
                'team_members': project_member_count(project_ids),
                'open_tasks': open_tasks.count(),
                'overdue_tasks': open_tasks.filter(due_date__lt=today).count(),
                **ticket_summary(tickets),
            },
            'workload': workload_distribution(
                tasks, ['assigned_to__username', 'assigned_to__id'],
            ),
            'project_health': project_health_rows(projects, start, end),
            'tasks_by_status': [
                {'status': row['status'], 'count': row['count']}
                for row in status_rows
            ],
        })

    @action(detail=False, methods=['get'])
    def executive_dashboard(self, request):
        """Portfolio health, budgets, risks and delivery for managers."""
        user = request.user
        if not (
            getattr(user, 'is_superuser', False)
            or user_role_in(user, ('ADMIN', 'MANAGER', 'PROJECT_MANAGER'))
        ):
            return Response(
                {'error': 'Executive dashboard is only available to admins and managers.'},
                status=403,
            )
        start, end, error = parse_date_range(request)
        if error:
            return error
        projects = list(
            filter_date_range(
                get_accessible_projects_qs(user), 'start_date', start, end,
            )
        )
        project_ids = [project.id for project in projects]
        tasks = annotate_task_done(filter_created_range(
            Task.objects.filter(project_id__in=project_ids), start, end,
        ))
        tickets = tickets_for(user)
        today = timezone.now().date()
        total_tasks = tasks.count()
        done_tasks = tasks.filter(is_done_status=True).count()
        health_rows = project_health_rows(projects, start, end)
        at_risk = sorted(
            [
                row for row in health_rows
                if row['health'] != 'ON_TRACK'
                or row['health_status'] in ('AT_RISK', 'OFF_TRACK')
            ],
            key=lambda row: row['overdue_tasks'],
            reverse=True,
        )
        money = Project.objects.filter(id__in=project_ids).aggregate(
            total_budget=Sum('budget'), total_actual_cost=Sum('actual_cost'),
        )
        open_risks = ProjectRisk.objects.filter(
            project_id__in=project_ids, status='OPEN',
        ).select_related('project')
        risks = [
            {
                'id': risk.id, 'title': risk.title, 'score': risk.score,
                'status': risk.status, 'project_name': risk.project.name,
                'project_id': risk.project_id,
            }
            for risk in sorted(
                open_risks, key=lambda item: item.score or 0, reverse=True,
            )[:5]
        ]
        return Response({
            'summary': {
                'total_projects': len(project_ids),
                'active_projects': sum(
                    1 for project in projects if project.status == 'ACTIVE'
                ),
                'projects_at_risk': len(at_risk),
                'completed_projects': sum(
                    1 for project in projects if project.status == 'COMPLETED'
                ),
                'total_budget': float(money['total_budget'] or 0),
                'total_actual_cost': float(money['total_actual_cost'] or 0),
                'total_tasks': total_tasks,
                'completed_tasks': done_tasks,
                'completion_rate': (
                    int(done_tasks / total_tasks * 100) if total_tasks else 0
                ),
                'overdue_tasks': tasks.filter(
                    is_done_status=False, due_date__lt=today,
                ).count(),
                **ticket_summary(tickets),
                'team_members': project_member_count(project_ids),
            },
            'projects_by_status': [
                {'status': row['status'], 'count': row['count']}
                for row in Project.objects.filter(id__in=project_ids)
                .values('status').annotate(count=Count('id')).order_by('-count')
            ],
            'projects_at_risk': at_risk[:8],
            'top_risks': risks,
            'workload': workload_distribution(
                tasks, ['assigned_to__username', 'assigned_to__id'],
            )[:8],
        })

    @action(detail=False, methods=['get'])
    def project_health(self, request):
        """Health metrics for all projects"""
        start, end, error = parse_date_range(request)
        if error:
            return error
        projects = filter_date_range(
            projects_for(request.user), 'start_date', start, end,
        )
        return Response(project_health_rows(projects, start, end))

    @action(detail=False, methods=['get'])
    def burndown(self, request):
        """Data for burndown chart"""
        sprint_id = request.query_params.get('sprint_id')
        if not sprint_id:
            return Response({'error': 'sprint_id is required'}, status=400)
            
        sprint = Sprint.objects.filter(
            id=sprint_id, project__in=get_accessible_projects_qs(request.user)
        ).first()
        if sprint is None:
            return Response({'error': 'Sprint not found'}, status=404)
            
        # Get all tasks that were ever in this sprint
        tasks = Task.objects.filter(sprint=sprint)
        total_points = sum(t.story_points for t in tasks)
        
        # Calculate ideal burndown
        days = (sprint.end_date - sprint.start_date).days + 1
        ideal_line = []
        for i in range(days):
            ideal_line.append({
                'day': (sprint.start_date + timedelta(days=i)).strftime('%Y-%m-%d'),
                'points': total_points - (total_points / (days - 1) * i) if days > 1 else 0
            })
            
        # Calculate actual burndown
        actual_line = []
        current_points = total_points
        
        for i in range(days):
            current_day = sprint.start_date + timedelta(days=i)
            
            completed_points = TaskHistory.objects.filter(
                Q(status='DONE') | Q(task__project__custom_statuses__category='DONE', task__project__custom_statuses__name=F('status')),
                task__sprint=sprint,
                changed_at__date=current_day,
            ).distinct().aggregate(total=Sum('story_points'))['total'] or 0
            
            current_points -= completed_points
            if current_day <= timezone.now().date():
                actual_line.append({
                    'day': current_day.strftime('%Y-%m-%d'),
                    'points': max(0, current_points)
                })
            
        return Response({
            'ideal': ideal_line,
            'actual': actual_line
        })

    @action(detail=False, methods=['get'])
    def velocity(self, request):
        """Average story points completed per sprint"""
        project_id = request.query_params.get('project_id')
        if not project_id:
            return Response({'error': 'project_id is required'}, status=400)
            
        projects = get_accessible_projects_qs(request.user).filter(id=project_id)
        sprints = Sprint.objects.filter(project__in=projects, status='COMPLETED').order_by('end_date')
        data = []
        
        for sprint in sprints:
            completed_points = Task.objects.filter(sprint=sprint, status__in=done_status_values(sprint.project)).aggregate(total=Sum('story_points'))['total'] or 0
            data.append({
                'sprint': sprint.name,
                'points': completed_points
            })
            
        return Response(data)

    @action(detail=False, methods=['get'])
    def workload(self, request):
        """Detailed workload by user"""
        start, end, error = parse_date_range(request)
        if error:
            return error
        project_id = request.query_params.get('project_id')
        projects = get_accessible_projects_qs(request.user)
        if project_id:
            projects = projects.filter(id=project_id)
            
        workload_tasks = filter_created_range(
            Task.objects.filter(project__in=projects), start, end,
        )
        distribution = workload_distribution(
            workload_tasks, ['assigned_to__username', 'assigned_to__id']
        )
        if project_id:
            project = projects.first()
            if project:
                distribution = include_project_members(distribution, project)
        return Response(with_workload_capacity(distribution, start, end))

    @action(detail=False, methods=['get'])
    def burnup(self, request):
        """Total scope vs completed scope over time"""
        sprint_id = request.query_params.get('sprint_id')
        if not sprint_id:
            return Response({'error': 'sprint_id is required'}, status=400)
            
        sprint = Sprint.objects.filter(
            id=sprint_id, project__in=get_accessible_projects_qs(request.user)
        ).first()
        if sprint is None:
            return Response({'error': 'Sprint not found'}, status=404)
            
        days = (sprint.end_date - sprint.start_date).days + 1
        data = []
        
        total_scope = Task.objects.filter(sprint=sprint).aggregate(total=Sum('story_points'))['total'] or 0
        completed_acc = 0
        
        for i in range(days):
            current_day = sprint.start_date + timedelta(days=i)
            if current_day > timezone.now().date():
                break
                
            completed_that_day = TaskHistory.objects.filter(
                Q(status='DONE') | Q(task__project__custom_statuses__category='DONE', task__project__custom_statuses__name=F('status')),
                task__sprint=sprint,
                changed_at__date=current_day,
            ).distinct().aggregate(total=Sum('story_points'))['total'] or 0
            
            completed_acc += completed_that_day
            data.append({
                'day': current_day.strftime('%Y-%m-%d'),
                'total_scope': total_scope,
                'completed': completed_acc
            })
            
        return Response(data)
    
    @action(detail=False, methods=['get'])
    def export_csv(self, request):
        """Export reports to CSV"""
        report_type = request.query_params.get('type', 'tasks')
        project_id = request.query_params.get('project_id')
        start, end, error = parse_date_range(request)
        if error:
            return error
        
        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = f'attachment; filename="{report_type}_report.csv"'
        
        writer = csv.writer(response)
        all_projects = get_accessible_projects_qs(request.user)
        if project_id:
            all_projects = all_projects.filter(id=project_id)
        projects = filter_date_range(all_projects, 'start_date', start, end)
        
        if report_type == 'tasks':
            # Export tasks created inside the date range
            tasks = filter_created_range(
                Task.objects.filter(project__in=all_projects).select_related(
                    'project', 'assigned_to',
                ).distinct(),
                start, end,
            )
            
            writer.writerow(['ID', 'Title', 'Project', 'Status', 'Priority', 'Assigned To', 'Due Date', 'Story Points'])
            for task in tasks:
                writer.writerow(safe_csv_row([
                    task.id,
                    task.title,
                    task.project.name,
                    task.status,
                    task.priority,
                    task.assigned_to.username if task.assigned_to else 'Unassigned',
                    task.due_date.strftime('%Y-%m-%d') if task.due_date else '',
                    task.story_points
                ]))
        
        elif report_type == 'projects':
            # Export projects started inside the date range
            writer.writerow([
                'ID', 'Name', 'Status', 'Start Date', 'End Date',
                'Budget', 'Currency', 'Hourly Rate', 'Time Cost', 'Other Costs',
                'Actual Cost', 'Total Tasks', 'Completed Tasks', 'Members',
            ])
            for project in projects:
                total_tasks = project.tasks.count()
                completed = project.tasks.filter(status__in=done_status_values(project)).count()
                writer.writerow(safe_csv_row([
                    project.id,
                    project.name,
                    project.status,
                    project.start_date.strftime('%Y-%m-%d'),
                    project.end_date.strftime('%Y-%m-%d') if project.end_date else '',
                    project.budget if project.budget is not None else '',
                    project.budget_currency,
                    project.hourly_rate if project.hourly_rate is not None else '',
                    project.time_cost(),
                    project.actual_cost if project.actual_cost is not None else '',
                    project.total_actual_cost(),
                    total_tasks,
                    completed,
                    project.members.count()
                ]))
        
        elif report_type == 'workload':
            # Export workload for tasks created inside the date range
            workload_tasks = filter_created_range(
                Task.objects.filter(project__in=all_projects), start, end,
            )
            distribution = workload_distribution(
                workload_tasks, ['assigned_to__username', 'assigned_to__id']
            )
            distribution = with_workload_capacity(distribution, start, end)
            writer.writerow([
                'User', 'Total Tasks', 'Open Tasks', 'Total Story Points',
                'Scheduled Hours', 'Capacity Hours', 'Holiday Days',
            ])
            for item in distribution:
                writer.writerow(safe_csv_row([
                    item['assigned_to__username'],
                    item['total_tasks'],
                    item['open_tasks'],
                    item['total_points'] or 0,
                    item['scheduled_hours'],
                    item['capacity_hours'],
                    item['holiday_days'],
                ]))

        elif report_type == 'risks':
            # Export project risks raised inside the date range
            risks = filter_created_range(
                ProjectRisk.objects.filter(project__in=all_projects).select_related(
                    'project', 'owner',
                ),
                start, end,
            ).order_by('project__name', '-id')
            writer.writerow([
                'ID', 'Project', 'Title', 'Status', 'Probability', 'Impact',
                'Score', 'Owner', 'Due Date', 'Mitigation Plan',
            ])
            for risk in risks:
                writer.writerow(safe_csv_row([
                    risk.id,
                    risk.project.name,
                    risk.title,
                    risk.status,
                    risk.probability,
                    risk.impact,
                    risk.score,
                    risk.owner.username if risk.owner else 'Unassigned',
                    risk.due_date.strftime('%Y-%m-%d') if risk.due_date else '',
                    risk.mitigation_plan,
                ]))
        
        return response
    
    @action(detail=False, methods=['get'])
    def export_pdf(self, request):
        """Export reports to PDF"""
        report_type = request.query_params.get('type', 'tasks')
        project_id = request.query_params.get('project_id')
        start, end, error = parse_date_range(request)
        if error:
            return error
        
        response = HttpResponse(content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{report_type}_report.pdf"'
        
        doc = SimpleDocTemplate(response, pagesize=landscape(letter))
        elements = []
        styles = getSampleStyleSheet()
        
        all_projects = get_accessible_projects_qs(request.user)
        if project_id:
            all_projects = all_projects.filter(id=project_id)
        projects = filter_date_range(all_projects, 'start_date', start, end)
        
        # Title
        title_text = f"{report_type.title()} Report"
        if start or end:
            title_text += f" ({start or '...'} to {end or '...'})"
        if project_id:
            try:
                project = all_projects.get(id=project_id)
                title_text += f" - {project.name}"
            except Project.DoesNotExist:
                pass
        
        elements.append(Paragraph(title_text, styles['Title']))
        elements.append(Spacer(1, 20))
        
        data = []
        
        if report_type == 'tasks':
            # Header
            headers = ['ID', 'Title', 'Status', 'Priority', 'Assigned To', 'Due Date']
            data.append(headers)
            
            # Content
            tasks = filter_created_range(
                Task.objects.filter(project__in=all_projects).select_related(
                    'project', 'assigned_to',
                ).distinct(),
                start, end,
            )
                
            for task in tasks:
                assignee = task.assigned_to.username if task.assigned_to else 'Unassigned'
                due_date = task.due_date.strftime('%Y-%m-%d') if task.due_date else '-'
                data.append([
                    str(task.id),
                    task.title[:30] + '...' if len(task.title) > 30 else task.title,
                    task.status,
                    task.priority,
                    assignee,
                    due_date
                ])
                
        elif report_type == 'projects':
            headers = ['Name', 'Status', 'Start Date', 'Budget', 'Tasks', 'Progress']
            data.append(headers)
            
            for p in projects:
                total = p.tasks.count()
                done = p.tasks.filter(status__in=done_status_values(p)).count()
                progress = f"{int(done/total*100)}%" if total > 0 else "0%"
                start_date = p.start_date.strftime('%Y-%m-%d') if p.start_date else '-'
                budget = f"{p.budget_currency} {p.budget:,.2f}" if p.budget is not None else '-'
                
                data.append([
                    p.name,
                    p.status,
                    start_date,
                    budget,
                    f"{done}/{total}",
                    progress
                ])

        elif report_type == 'risks':
            headers = ['Project', 'Risk', 'Status', 'P', 'I', 'Score', 'Owner', 'Due Date']
            data.append(headers)
            risks = filter_created_range(
                ProjectRisk.objects.filter(project__in=all_projects).select_related(
                    'project', 'owner',
                ),
                start, end,
            ).order_by('project__name', '-id')
            for risk in risks:
                data.append([
                    risk.project.name[:24],
                    risk.title[:30] + '...' if len(risk.title) > 30 else risk.title,
                    risk.status,
                    str(risk.probability),
                    str(risk.impact),
                    str(risk.score),
                    risk.owner.username if risk.owner else 'Unassigned',
                    risk.due_date.strftime('%Y-%m-%d') if risk.due_date else '-',
                ])
        
        # Create Table
        if len(data) > 1:
            table = Table(data)
            table.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.gray),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
                ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
                ('BACKGROUND', (0, 1), (-1, -1), colors.whitesmoke),
                ('GRID', (0, 0), (-1, -1), 1, colors.black),
            ]))
            elements.append(table)
        else:
            elements.append(Paragraph("No data found for this report.", styles['Normal']))
            
        elements.append(Spacer(1, 20))
        elements.append(Paragraph(f"Generated on {timezone.now().strftime('%Y-%m-%d %H:%M')}", styles['Normal']))
        
        doc.build(elements)
        return response

    @action(detail=False, methods=['get'])
    def kpis(self, request):
        """Get Key Performance Indicators"""
        user = request.user
        start, end, error = parse_date_range(request)
        if error:
            return error
        projects = get_accessible_projects_qs(user)
        tasks = filter_created_range(
            Task.objects.filter(project__in=projects), start, end,
        )
        
        now = timezone.now()
        start_of_week = now - timedelta(days=now.weekday())
        start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        
        # Calculate KPIs
        kpis = {
            'task_completion_rate': {
                'label': 'Task Completion Rate',
                'value': 0,
                'unit': '%',
                'trend': 'up'
            },
            'average_velocity': {
                'label': 'Average Velocity',
                'value': 0,
                'unit': 'pts/sprint',
                'trend': 'up'
            },
            'on_time_delivery': {
                'label': 'On-Time Delivery',
                'value': 0,
                'unit': '%',
                'trend': 'up'
            },
            'team_utilization': {
                'label': 'Team Utilization',
                'value': 0,
                'unit': '%',
                'trend': 'neutral'
            }
        }
        
        # Task Completion Rate
        total_tasks = tasks.count()
        completed_tasks = tasks.filter(
            Q(status='DONE') | Q(project__custom_statuses__category='DONE', project__custom_statuses__name=F('status'))
        ).distinct().count()
        if total_tasks > 0:
            kpis['task_completion_rate']['value'] = int((completed_tasks / total_tasks) * 100)
        
        # Average Velocity
        completed_sprints = filter_date_range(
            Sprint.objects.filter(project__in=projects, status='COMPLETED'),
            'end_date', start, end,
        )
        if completed_sprints.exists():
            total_velocity = 0
            for sprint in completed_sprints:
                points = Task.objects.filter(sprint=sprint, status__in=done_status_values(sprint.project)).aggregate(total=Sum('story_points'))['total'] or 0
                total_velocity += points
            kpis['average_velocity']['value'] = int(total_velocity / completed_sprints.count())
        
        # On-Time Delivery
        completed_with_due_date = tasks.filter(
            Q(status='DONE') | Q(project__custom_statuses__category='DONE', project__custom_statuses__name=F('status')),
            due_date__isnull=False,
        ).distinct()
        if completed_with_due_date.exists():
            on_time = completed_with_due_date.filter(updated_at__lte=F('due_date')).count()
            kpis['on_time_delivery']['value'] = int((on_time / completed_with_due_date.count()) * 100)
        
        return Response(kpis)

