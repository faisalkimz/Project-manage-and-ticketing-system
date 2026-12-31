from datetime import date

from rest_framework import mixins, viewsets, permissions, filters, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from users.utils import user_has_role, user_role_in
from users.permissions import is_guest, require_project_creator, require_project_editor, require_task_writer
from django.utils import timezone
from django.db.models import Prefetch, Q, F
from activity.models import AuditLog
from core_api.soft_delete import SoftDeleteRestoreMixin, deleted_by_name, soft_delete
from .csv_import import CsvImportError, import_tasks_from_csv
from .scheduling import build_critical_path
from .baselines import baseline_summary, compare_baseline, create_baseline
from .whiteboard import clean_whiteboard_shapes
from .access import (
    can_access_project, can_delete_task, can_manage_project_members,
    can_restore_project, can_restore_project_content, can_restore_task,
    can_use_tenant_row, can_write_project_tasks,
    deleted_projects_for, enterprise_visible, portfolios_for, programs_for,
    project_role, projects_for, scoped_to_visible_projects,
)
from .models import (
    Project, Task, TaskChecklistItem, Tag, Milestone, ProjectCategory, ProjectFolder,
    Portfolio, Program, ProjectGoal, Deliverable, ProjectStatus, Sprint, ProjectPhase,
    Release, SprintRetrospective, SprintCapacity, TaskHistory, CustomFieldDefinition,
    Report, TaskTemplate, ScheduledReport, ProjectMember, ProjectRisk,
    ProjectBaseline,
    ApprovalRequest, Whiteboard, resolve_task_status, new_card_status, next_project_key,
    done_status_values, annotate_task_done, project_dependency_cycle,
)
from .serializers import (
    ProjectSerializer, TaskSerializer, TaskChecklistItemSerializer, TagSerializer, MilestoneSerializer,
    ProjectCategorySerializer, ProjectFolderSerializer, PortfolioSerializer, ProgramSerializer,
    ProjectGoalSerializer, DeliverableSerializer, ProjectStatusSerializer,
    SprintSerializer, ProjectPhaseSerializer, ReleaseSerializer, SprintRetrospectiveSerializer,
    SprintCapacitySerializer, ReminderSerializer, CustomFieldDefinitionSerializer,
    ReportSerializer, TaskTemplateSerializer, ScheduledReportSerializer,
    ProjectRiskSerializer, ApprovalRequestSerializer,
)
# Import Ticket model lazily to avoid circular imports in some test setups
try:
    from tickets.models import Ticket
    from tickets.access import tickets_for
except Exception:
    Ticket = None
    tickets_for = None


def _require_project_writer(user, project):
    """A project viewer may read a project, never change it."""
    if not can_write_project_tasks(user, project):
        raise PermissionDenied('Your project role is read-only.')


def workspaces_for_user(user):
    """Workspaces the caller owns or belongs to, inside their company."""
    from users.models import Workspace

    company = Q(enterprise=user.enterprise) if user.enterprise_id else Q(enterprise__isnull=True)
    return Workspace.objects.filter(company).filter(
        Q(owner=user) | Q(members=user)
    ).distinct()


def default_workspace_for(user):
    """A live workspace for new projects. Make one when the user has none."""
    from django.utils.text import slugify
    from users.models import Workspace

    qs = workspaces_for_user(user).filter(is_archived=False)
    workspace = qs.filter(owner=user).order_by('id').first() or qs.order_by('id').first()
    if workspace is not None:
        return workspace
    name = (f'{user.enterprise.name} Workspace' if user.enterprise_id
            else f"{user.username}'s Workspace")
    base = slugify(name) or 'workspace'
    candidate, suffix = base, 2
    while Workspace.objects.filter(slug=candidate).exists():
        candidate = f'{base}-{suffix}'
        suffix += 1
    workspace = Workspace.objects.create(
        name=name, slug=candidate, owner=user,
        enterprise_id=user.enterprise_id,
    )
    workspace.members.add(user)
    return workspace

def resolve_workspace(user, requested_id, fallback=None):
    """Check the chosen workspace, or pick a default one."""
    if requested_id not in (None, ''):
        try:
            workspace_id = int(requested_id)
        except (TypeError, ValueError):
            raise PermissionDenied('Choose a workspace you can use.')
        workspace = workspaces_for_user(user).filter(pk=workspace_id).first()
        if workspace is None:
            raise PermissionDenied('You do not have access to that workspace.')
        return workspace
    if fallback is not None and workspaces_for_user(user).filter(pk=fallback.pk).exists():
        return fallback
    return default_workspace_for(user)


def build_structure_report(scope, obj, projects, programs=None):
    """Cross-project metrics for one portfolio or program.

    Only projects already limited to the caller may be passed in.
    """
    projects = projects.filter(is_template=False).distinct().select_related(
        'program', 'portfolio'
    ).prefetch_related('members')
    project_list = list(projects)
    project_ids = [p.id for p in project_list]
    tasks = Task.objects.filter(project_id__in=project_ids)
    annotated_tasks = annotate_task_done(tasks)
    today = timezone.now().date()
    total_tasks = tasks.count()
    completed_tasks = annotated_tasks.filter(is_done_status=True).count()
    in_progress_tasks = tasks.filter(status='IN_PROGRESS').count()
    todo_tasks = tasks.filter(status='TODO').count()
    overdue_tasks = annotated_tasks.filter(
        is_done_status=False, due_date__date__lt=today,
    ).count()
    member_ids = set()
    for project in project_list:
        member_ids.update(m.id for m in project.members.all())

    project_rows = []
    health_summary = {}
    for project in project_list:
        p_tasks = Task.objects.filter(project=project)
        p_annotated = annotate_task_done(p_tasks)
        p_total = p_tasks.count()
        p_done = p_annotated.filter(is_done_status=True).count()
        p_overdue = p_annotated.filter(
            is_done_status=False, due_date__date__lt=today,
        ).count()
        health = project.health_status or Project.Health.HEALTHY
        health_summary[health] = health_summary.get(health, 0) + 1
        project_rows.append({
            'id': project.id,
            'name': project.name,
            'key': project.key,
            'status': project.status,
            'health_status': health,
            'program': project.program_id,
            'program_name': project.program.name if project.program_id else None,
            'portfolio': project.portfolio_id,
            'portfolio_name': project.portfolio.name if project.portfolio_id else None,
            'task_count': p_total,
            'done_count': p_done,
            'overdue_count': p_overdue,
            'completion_rate': round((p_done / p_total) * 100, 1) if p_total else 0,
            'budget': float(project.budget or 0),
            'member_count': project.members.count(),
            'end_date': project.end_date.isoformat() if project.end_date else None,
        })

    payload = {
        'scope': scope,
        'id': obj.id,
        'name': obj.name,
        'description': obj.description,
        'owner': {
            'id': obj.owner_id,
            'username': obj.owner.username if obj.owner_id else None,
        },
        'total_projects': len(project_list),
        'total_tasks': total_tasks,
        'completed_tasks': completed_tasks,
        'in_progress_tasks': in_progress_tasks,
        'todo_tasks': todo_tasks,
        'overdue_tasks': overdue_tasks,
        'completion_rate': round(completed_tasks / total_tasks * 100, 1) if total_tasks else 0,
        'total_budget': round(sum(float(p.budget or 0) for p in project_list), 2),
        'unique_members': len(member_ids),
        'health_summary': health_summary,
        'projects_summary': project_rows,
    }
    if scope == 'portfolio':
        payload.update({
            'portfolio_id': obj.id,
            'portfolio_name': obj.name,
            'programs_summary': [
                {
                    'id': program.id,
                    'name': program.name,
                    'project_count': program.projects.filter(
                        pk__in=[p.id for p in project_list]
                    ).count(),
                }
                for program in (programs if programs is not None else obj.programs.all())
            ],
        })
    else:
        payload.update({
            'program_id': obj.id,
            'program_name': obj.name,
            'portfolio': obj.portfolio_id,
            'portfolio_name': obj.portfolio.name if obj.portfolio_id else None,
        })
    return payload


class ProjectContentSoftDeleteMixin(SoftDeleteRestoreMixin):
    """Deleted list and restore for rows that belong to a project."""

    def deleted_queryset(self, request):
        model = self.queryset.model
        qs = model.all_objects.filter(
            deleted_at__isnull=False,
            project__in=projects_for(request.user),
        ).select_related('project', 'deleted_by')
        project_id = request.query_params.get('project_id')
        if project_id:
            qs = qs.filter(project_id=project_id)
        return qs

    def can_restore_row(self, request, obj):
        return can_restore_project_content(request.user, obj.project)


class ProjectCategoryViewSet(viewsets.ModelViewSet):
    queryset = ProjectCategory.objects.all()
    serializer_class = ProjectCategorySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return enterprise_visible(ProjectCategory.objects.all(), self.request.user)

    def _assert_can_manage(self, category):
        if category.enterprise_id is None:
            if not self.request.user.is_superuser:
                raise PermissionDenied('Shared categories are managed by the platform.')
            return
        if (
            not self.request.user.is_superuser
            and category.enterprise_id != self.request.user.enterprise_id
        ):
            raise PermissionDenied("You can only change your own company's categories.")

    def perform_create(self, serializer):
        serializer.save(enterprise=self.request.user.enterprise)

    def perform_update(self, serializer):
        self._assert_can_manage(self.get_object())
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_manage(instance)
        instance.delete()


class ProjectFolderViewSet(viewsets.ModelViewSet):
    """Folder tree that groups projects inside a workspace."""

    queryset = ProjectFolder.objects.all()
    serializer_class = ProjectFolderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = enterprise_visible(ProjectFolder.objects.all(), self.request.user)
        if is_guest(self.request.user):
            # Guests only see folders that hold a project they can open.
            qs = qs.filter(projects__in=projects_for(self.request.user)).distinct()
        workspace_param = (
            self.request.query_params.get('workspace')
            or self.request.query_params.get('workspace_id')
        )
        if workspace_param not in (None, ''):
            try:
                workspace_id = int(workspace_param)
            except (TypeError, ValueError):
                return qs.none()
            if not is_guest(self.request.user) and not workspaces_for_user(
                self.request.user,
            ).filter(pk=workspace_id).exists():
                return qs.none()
            qs = qs.filter(workspace_id=workspace_id)
        return qs

    def _assert_can_manage(self, folder):
        user = self.request.user
        if not user.is_superuser and folder.enterprise_id != user.enterprise_id:
            raise PermissionDenied("You can only change your own company's folders.")

    def _validate_folder(self, serializer, workspace=None, instance=None):
        attrs = serializer.validated_data
        parent = attrs.get('parent', instance.parent if instance else None)
        name = attrs.get('name', instance.name if instance else '')

        if parent is not None:
            if not enterprise_visible(ProjectFolder.objects.all(), self.request.user).filter(
                pk=parent.pk,
            ).exists():
                raise PermissionDenied('You do not have access to that folder.')
            if parent.workspace_id != (workspace.id if workspace is not None else None):
                raise ValidationError({
                    'parent': 'Choose a parent folder in the same workspace.',
                })

        duplicates = ProjectFolder.objects.filter(
            name__iexact=name, parent=parent, workspace=workspace,
        )
        if instance is not None:
            duplicates = duplicates.exclude(pk=instance.pk)
        if duplicates.exists():
            raise ValidationError({
                'name': 'A folder with this name already exists here.',
            })

    def perform_create(self, serializer):
        require_project_editor(self.request.user)
        workspace = resolve_workspace(
            self.request.user,
            self.request.data.get('workspace') or self.request.data.get('workspace_id'),
        )
        self._validate_folder(serializer, workspace=workspace)
        serializer.save(
            enterprise=self.request.user.enterprise,
            workspace=workspace,
            created_by=self.request.user,
        )

    def perform_update(self, serializer):
        require_project_editor(self.request.user)
        folder = self.get_object()
        self._assert_can_manage(folder)
        self._validate_folder(serializer, workspace=folder.workspace, instance=folder)
        serializer.save()

    def perform_destroy(self, instance):
        require_project_editor(self.request.user)
        self._assert_can_manage(instance)
        instance.delete()

class PortfolioViewSet(viewsets.ModelViewSet):
    queryset = Portfolio.objects.all()
    serializer_class = PortfolioSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return portfolios_for(self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=True, methods=['post'])
    def link_projects(self, request, pk=None):
        portfolio = self.get_object()
        project_ids = request.data.get('project_ids', [])
        # Only projects the caller can already see may be pulled into a portfolio.
        allowed_ids = list(
            projects_for(request.user).filter(id__in=project_ids).values_list('id', flat=True)
        )
        Project.objects.filter(id__in=allowed_ids).update(portfolio=portfolio)
        return Response({'status': 'Projects linked successfully', 'linked_project_ids': allowed_ids})

    @action(detail=True, methods=['get'], url_path='report')
    def portfolio_report(self, request, pk=None):
        portfolio = self.get_object()
        projects = projects_for(request.user).filter(
            Q(portfolio=portfolio) | Q(program__portfolio=portfolio),
        ).distinct()
        programs = portfolio.programs.all()
        return Response(build_structure_report('portfolio', portfolio, projects, programs))

class ProgramViewSet(viewsets.ModelViewSet):
    queryset = Program.objects.all()
    serializer_class = ProgramSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return programs_for(self.request.user)

    def _check_portfolio_access(self, serializer):
        portfolio = serializer.validated_data.get('portfolio')
        if portfolio is not None and not portfolios_for(self.request.user).filter(pk=portfolio.pk).exists():
            raise PermissionDenied('You do not have access to that portfolio.')

    def perform_create(self, serializer):
        self._check_portfolio_access(serializer)
        serializer.save(owner=self.request.user)

    def perform_update(self, serializer):
        self._check_portfolio_access(serializer)
        serializer.save()

    @action(detail=True, methods=['get'], url_path='report')
    def program_report(self, request, pk=None):
        program = self.get_object()
        projects = projects_for(request.user).filter(program=program).distinct()
        return Response(build_structure_report('program', program, projects))

class ProjectGoalViewSet(ProjectContentSoftDeleteMixin, viewsets.ModelViewSet):
    queryset = ProjectGoal.objects.all()
    serializer_class = ProjectGoalSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_PROJECT_GOAL'
    deleted_label = 'goal'

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'title': obj.title,
            'project': obj.project_id,
            'project_name': obj.project.name,
            'is_achieved': obj.is_achieved,
        })
        return row

    def get_queryset(self):
        # Goals carry project details, so the project's visibility applies.
        return scoped_to_visible_projects(
            ProjectGoal.objects.all(), self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().project)
        project = serializer.validated_data.get('project')
        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        soft_delete(instance, self.request.user)

class DeliverableViewSet(ProjectContentSoftDeleteMixin, viewsets.ModelViewSet):
    queryset = Deliverable.objects.all()
    serializer_class = DeliverableSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_DELIVERABLE'
    deleted_label = 'deliverable'

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'name': obj.name,
            'project': obj.project_id,
            'project_name': obj.project.name,
            'is_completed': obj.is_completed,
        })
        return row

    def get_queryset(self):
        return scoped_to_visible_projects(
            Deliverable.objects.all(), self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().project)
        project = serializer.validated_data.get('project')
        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        soft_delete(instance, self.request.user)

class ProjectStatusViewSet(viewsets.ModelViewSet):
    queryset = ProjectStatus.objects.all()
    serializer_class = ProjectStatusSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return scoped_to_visible_projects(
            ProjectStatus.objects.all(), self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        self._assert_name_is_free(
            project, serializer.validated_data.get('name', '')
        )
        serializer.save()

    def perform_update(self, serializer):
        status_column = self.get_object()
        project = status_column.project
        _require_project_writer(self.request.user, project)
        new_project = serializer.validated_data.get('project')
        if new_project is not None and new_project.pk != project.pk:
            raise PermissionDenied('A status cannot be moved to another project.')

        old_name = status_column.name
        new_name = serializer.validated_data.get('name', old_name)
        if new_name.strip().lower() != old_name.strip().lower():
            self._assert_name_is_free(project, new_name, exclude_pk=status_column.pk)

        updated = serializer.save()
        # Tasks store the column name, so a rename must move the cards with it.
        # The board matches status and column name exactly, so match the old
        # name without regard to case; otherwise cards stay behind and vanish.
        if updated.name != old_name:
            Task.objects.filter(project=project, status__iexact=old_name).update(
                status=updated.name
            )

    def _assert_name_is_free(self, project, name, exclude_pk=None):
        clash = ProjectStatus.objects.filter(
            project=project, name__iexact=name.strip()
        )
        if exclude_pk is not None:
            clash = clash.exclude(pk=exclude_pk)
        if clash.exists():
            from rest_framework.exceptions import ValidationError

            raise ValidationError({
                'name': 'Another column on this board already uses that name.'
            })

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        # Cards in this column would be left without a column, so ask the user
        # to move them first.
        in_use = Task.objects.filter(
            project=instance.project, status=instance.name
        ).count()
        if in_use:
            from rest_framework.exceptions import ValidationError

            raise ValidationError({
                'detail': (
                    f'{in_use} card(s) still use this column. Move them to '
                    'another column first.'
                )
            })
        instance.delete()

    @action(detail=False, methods=['post'], url_path='from-defaults')
    def from_defaults(self, request):
        """Turn the built-in board columns into editable columns.

        The four built-in columns become ordinary status rows, and the cards
        that used the built-in names are moved to the new names in the same
        step, so nothing disappears from the board.
        """
        from django.db import transaction

        project = projects_for(request.user).filter(
            pk=request.data.get('project')
        ).first()
        if project is None:
            return Response({'error': 'Project not found'}, status=404)
        _require_project_writer(request.user, project)
        if project.custom_statuses.exists():
            return Response(
                {'error': 'This board already has its own columns.'}, status=400
            )

        defaults = [
            ('TODO', 'To Do', '#E3E6EB', ProjectStatus.Category.TODO),
            ('IN_PROGRESS', 'In Progress', '#EAEDFB', ProjectStatus.Category.IN_PROGRESS),
            ('REVIEW', 'Ready for Review', '#F0EDFB', ProjectStatus.Category.REVIEW),
            ('DONE', 'Done', '#E6F4EC', ProjectStatus.Category.DONE),
        ]
        with transaction.atomic():
            for order, (value, name, color, category) in enumerate(defaults):
                ProjectStatus.objects.create(
                    project=project, name=name, color=color,
                    category=category, order=order,
                )
                # Match the built-in value without regard to case, so no card
                # is left with a status that matches no column.
                Task.objects.filter(
                    project=project, status__iexact=value
                ).update(status=name)
        return Response(
            ProjectStatusSerializer(
                project.custom_statuses.all(), many=True
            ).data,
            status=201,
        )

class SprintViewSet(ProjectContentSoftDeleteMixin, viewsets.ModelViewSet):
    queryset = Sprint.objects.all()
    serializer_class = SprintSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_SPRINT'
    deleted_label = 'sprint'

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'name': obj.name,
            'status': obj.status,
            'project': obj.project_id,
            'project_name': obj.project.name,
        })
        return row

    def get_queryset(self):
        return scoped_to_visible_projects(
            Sprint.objects.all(), self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().project)
        project = serializer.validated_data.get('project')
        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        soft_delete(instance, self.request.user)

    @action(detail=True, methods=['post'])
    def start_sprint(self, request, pk=None):
        sprint = self.get_object()
        _require_project_writer(request.user, sprint.project)
        # Deactivate other active sprints in this project
        Sprint.objects.filter(project=sprint.project, status='ACTIVE').update(status='COMPLETED')
        sprint.status = 'ACTIVE'
        sprint.save()
        return Response({'status': 'Sprint started'})

    @action(detail=True, methods=['post'])
    def complete_sprint(self, request, pk=None):
        """Complete an active sprint and roll over unfinished tasks to the next planned sprint or backlog."""
        sprint = self.get_object()
        _require_project_writer(request.user, sprint.project)
        sprint.status = 'COMPLETED'
        sprint.save(update_fields=['status'])

        unfinished = Task.objects.filter(sprint=sprint).exclude(
            Q(status='DONE') | Q(
                project__custom_statuses__category='DONE',
                project__custom_statuses__name=F('status'),
            )
        )
        rollover_to = request.data.get('rollover_to', 'next_sprint')  # 'next_sprint' | 'backlog' | <sprint_id>
        target_sprint = None

        if rollover_to == 'next_sprint':
            target_sprint = Sprint.objects.filter(
                project=sprint.project,
                status='PLANNED'
            ).exclude(id=sprint.id).order_by('start_date', 'id').first()
        elif rollover_to and str(rollover_to).isdigit():
            target_sprint = Sprint.objects.filter(
                project=sprint.project,
                id=int(rollover_to)
            ).exclude(id=sprint.id).first()

        rolled_over_count = unfinished.count()
        unfinished.update(sprint=target_sprint)

        return Response({
            'status': 'Sprint completed',
            'rolled_over_count': rolled_over_count,
            'target_sprint_id': target_sprint.id if target_sprint else None,
            'target_sprint_name': target_sprint.name if target_sprint else 'Backlog'
        })

class ProjectPhaseViewSet(ProjectContentSoftDeleteMixin, viewsets.ModelViewSet):
    queryset = ProjectPhase.objects.all()
    serializer_class = ProjectPhaseSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_PHASE'
    deleted_label = 'phase'

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'name': obj.name,
            'status': obj.status,
            'project': obj.project_id,
            'project_name': obj.project.name,
        })
        return row

    def get_queryset(self):
        return scoped_to_visible_projects(
            ProjectPhase.objects.select_related('project'), self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().project)
        project = serializer.validated_data.get('project')
        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        soft_delete(instance, self.request.user)

class TagViewSet(viewsets.ModelViewSet):
    queryset = Tag.objects.all()
    serializer_class = TagSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return enterprise_visible(Tag.objects.all(), self.request.user)

    def _assert_can_manage(self, tag):
        if tag.enterprise_id is None:
            if not self.request.user.is_superuser:
                raise PermissionDenied('Shared tags are managed by the platform.')
            return
        if (
            not self.request.user.is_superuser
            and tag.enterprise_id != self.request.user.enterprise_id
        ):
            raise PermissionDenied("You can only change your own company's tags.")

    def perform_create(self, serializer):
        serializer.save(enterprise=self.request.user.enterprise)

    def perform_update(self, serializer):
        self._assert_can_manage(self.get_object())
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_manage(instance)
        instance.delete()

class ProjectViewSet(viewsets.ModelViewSet):
    queryset = Project.objects.all()
    serializer_class = ProjectSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [filters.SearchFilter]
    search_fields = ['name', 'description']

    def get_queryset(self):
        # Visibility (PRIVATE / TEAM_ONLY / PUBLIC) is enforced here, so it
        # also covers detail, update and delete lookups.
        queryset = projects_for(self.request.user).select_related(
            'created_by', 'team', 'workspace'
        ).prefetch_related('members')
        workspace_param = (
            self.request.query_params.get('workspace')
            or self.request.query_params.get('workspace_id')
        )
        if workspace_param:
            try:
                workspace_id = int(workspace_param)
            except (TypeError, ValueError):
                return queryset.none()
            allowed = workspaces_for_user(self.request.user).filter(pk=workspace_id)
            if not allowed.exists():
                return queryset.none()
            queryset = queryset.filter(workspace_id=workspace_id)
        folder_param = self.request.query_params.get('folder')
        if folder_param not in (None, ''):
            try:
                folder_id = int(folder_param)
            except (TypeError, ValueError):
                return queryset.none()
            queryset = queryset.filter(folder_id=folder_id)
        if self.request.query_params.get('unfiled') in ('1', 'true', 'yes'):
            queryset = queryset.filter(folder__isnull=True)
        return queryset

    def _resolve_team(self, serializer):
        """Resolve the requested team and make sure it belongs to the user."""
        from users.models import Team

        user = self.request.user
        team = serializer.validated_data.get('team')
        team_id = self.request.data.get('team_id')
        if team_id:
            team = Team.objects.filter(id=team_id).first()
        if team is None or user.is_superuser:
            return team
        allowed = (
            team.lead_id == user.id
            or team.members.filter(id=user.id).exists()
            or (user.enterprise_id and team.enterprise_id == user.enterprise_id)
        )
        if not allowed:
            raise PermissionDenied('You can only use teams from your company.')
        return team

    def _assert_related_scope(self, serializer):
        """A project may only point at parents/programs/portfolios you can reach.

        The serializer echoes those objects back (name, description, member
        projects), so an unchecked FK would leak another company's records.
        """
        user = self.request.user
        data = serializer.validated_data

        parent = data.get('parent_project')
        if parent is not None and not can_access_project(user, parent):
            raise PermissionDenied('You do not have access to that parent project.')

        program = data.get('program')
        if program is not None and not programs_for(user).filter(pk=program.pk).exists():
            raise PermissionDenied('You do not have access to that program.')

        portfolio = data.get('portfolio')
        if portfolio is not None and not portfolios_for(user).filter(pk=portfolio.pk).exists():
            raise PermissionDenied('You do not have access to that portfolio.')

        category = data.get('category')
        if category is not None and not can_use_tenant_row(user, category):
            raise PermissionDenied('You do not have access to that category.')

        folder = data.get('folder')
        if folder is not None:
            if not enterprise_visible(ProjectFolder.objects.all(), user).filter(
                pk=folder.pk,
            ).exists():
                raise PermissionDenied('You do not have access to that folder.')
            if folder.workspace_id and not workspaces_for_user(user).filter(
                pk=folder.workspace_id,
            ).exists():
                raise PermissionDenied('You do not have access to that folder.')

        for dependency in data.get('dependencies') or []:
            if not can_access_project(user, dependency):
                raise PermissionDenied('You do not have access to that project.')

    @staticmethod
    def _assert_folder_workspace(folder, workspace):
        if (
            folder is not None
            and folder.workspace_id
            and workspace
            and folder.workspace_id != workspace.id
        ):
            raise ValidationError({'folder': 'The folder is in another workspace.'})

    def perform_create(self, serializer):
        require_project_creator(self.request.user)
        self._assert_related_scope(serializer)

        team = self._resolve_team(serializer)
        workspace = resolve_workspace(
            self.request.user,
            self.request.data.get('workspace') or self.request.data.get('workspace_id'),
        )
        self._assert_folder_workspace(serializer.validated_data.get('folder'), workspace)
        key = self.request.data.get('key')
        save_kwargs = {
            'created_by': self.request.user, 'team': team, 'workspace': workspace,
        }
        if key:
            save_kwargs['key'] = key
        # With no key, the model makes one that no deleted project used.
        instance = serializer.save(**save_kwargs)
        instance.members.add(self.request.user)

    def perform_update(self, serializer):
        require_project_editor(self.request.user)
        project = self.get_object()
        _require_project_writer(self.request.user, project)
        self._assert_related_scope(serializer)
        self._resolve_team(serializer)
        if 'workspace' in serializer.validated_data or 'workspace_id' in self.request.data:
            serializer.validated_data['workspace'] = resolve_workspace(
                self.request.user, self.request.data.get('workspace'),
                fallback=project.workspace,
            )
        self._assert_folder_workspace(
            serializer.validated_data.get('folder', project.folder),
            serializer.validated_data.get('workspace', project.workspace),
        )
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance)
        user = self.request.user
        if not (
            user.is_superuser
            or user_role_in(user, ('ADMIN', 'MANAGER'))
            or instance.created_by_id == user.id
        ):
            raise PermissionDenied('Only an admin, a manager or the project creator can delete this project.')
        # Keep the project and its tasks in the database, hidden from lists.
        Project.all_objects.filter(pk=instance.pk).update(
            deleted_at=timezone.now(), deleted_by=self.request.user,
        )

    @action(detail=False, methods=['get'], url_path='deleted')
    def deleted(self, request):
        queryset = deleted_projects_for(request.user).select_related(
            'deleted_by'
        ).order_by('-deleted_at')
        serializer = self.get_serializer(queryset, many=True)
        rows = []
        for project, data in zip(queryset, serializer.data):
            row = dict(data)
            row['deleted_by_name'] = deleted_by_name(project.deleted_by)
            row['can_restore'] = can_restore_project(request.user, project)
            rows.append(row)
        return Response(rows)

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        project = deleted_projects_for(request.user).filter(pk=pk).first()
        if project is None:
            return Response(
                {'error': 'Deleted project not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not can_restore_project(request.user, project):
            raise PermissionDenied(
                'Only an admin, a manager or the project creator can restore this project.'
            )
        Project.all_objects.filter(pk=project.pk).update(
            deleted_at=None, deleted_by=None,
        )
        AuditLog.objects.create(
            user=request.user, action='RESTORE_PROJECT',
            content_object=project, details={'project': project.id},
        )
        return Response({'status': 'restored', 'id': project.id})

    @action(detail=True, methods=['post'])
    def create_from_template(self, request, pk=None):
        require_project_creator(request.user)
        template = self.get_object()
        if not template.is_template:
            return Response({'error': 'Selected project is not marked as a template.'}, status=400)

        name = request.data.get('name') or f"Copy of {template.name}"
        clean_key = next_project_key(name)

        new_project = Project.objects.create(
            name=name,
            description=template.description,
            created_by=request.user,
            is_template=False,
            status='ACTIVE',
            key=clean_key,
            team=template.team,
            workspace=resolve_workspace(
                request.user, request.data.get('workspace'), fallback=template.workspace,
            ),
            visibility=template.visibility,
            background_color=template.background_color,
            start_date=timezone.now().date(),
        )
        new_project.members.add(request.user)

        # Keep the board columns of the template, so the copied cards stay
        # on the same columns.
        for column in template.custom_statuses.order_by('order', 'id'):
            ProjectStatus.objects.create(
                project=new_project,
                name=column.name,
                category=column.category,
                color=column.color,
                order=column.order,
            )

        # Clone template tasks without assignees
        for task in template.tasks.all():
            Task.objects.create(
                project=new_project,
                title=task.title,
                description=task.description,
                priority=task.priority,
                issue_type=task.issue_type,
                status=resolve_task_status(new_project, task.status)
                or new_card_status(new_project),
                story_points=task.story_points
            )

        serializer = self.get_serializer(new_project)
        return Response(serializer.data, status=201)

    @action(detail=True, methods=['post'], url_path='save-as-template')
    def save_as_template(self, request, pk=None):
        """
        US-014: Save an existing project structure as a reusable organization template.
        """
        require_project_creator(request.user)
        project = self.get_object()
        _require_project_writer(request.user, project)
        template_name = request.data.get('name') or f"{project.name} Template"
        template_desc = request.data.get('description') or f"Reusable template based on {project.name}"
        
        # Clone as template
        template = Project.objects.create(
            name=template_name,
            description=template_desc,
            created_by=request.user,
            is_template=True,
            status='ACTIVE',
            key=next_project_key(template_name),
            team=project.team,
            workspace=resolve_workspace(
                request.user, request.data.get('workspace'), fallback=project.workspace,
            ),
            visibility='PUBLIC' if (request.data.get('is_org_wide', True) and project.team_id) else 'PRIVATE',
            background_color=project.background_color,
            start_date=timezone.now().date()
        )
        template.members.add(request.user)

        # Keep the board columns of the source project, so the copied cards
        # stay visible on the template board.
        for column in project.custom_statuses.order_by('order', 'id'):
            ProjectStatus.objects.create(
                project=template,
                name=column.name,
                category=column.category,
                color=column.color,
                order=column.order,
            )

        # Clone project tasks into template without assignees
        for task in project.tasks.all():
            Task.objects.create(
                project=template,
                title=task.title,
                description=task.description,
                priority=task.priority,
                status=resolve_task_status(template, task.status)
                or new_card_status(template),
                issue_type=task.issue_type,
                story_points=task.story_points
            )

        serializer = self.get_serializer(template)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        """Create a new project with a copy of the source project structure."""
        from django.db import transaction

        require_project_creator(request.user)
        project = self.get_object()
        _require_project_writer(request.user, project)

        name = (request.data.get('name') or '').strip() or f'Copy of {project.name}'
        source_status = project.status
        if source_status in (Project.Status.COMPLETED, Project.Status.CANCELLED):
            source_status = Project.Status.PLANNING

        with transaction.atomic():
            new_project = Project.objects.create(
                name=name,
                key=next_project_key(name),
                description=project.description,
                start_date=project.start_date,
                end_date=project.end_date,
                status=source_status,
                visibility=project.visibility,
                background_color=project.background_color,
                budget=project.budget,
                budget_currency=project.budget_currency,
                hourly_rate=project.hourly_rate,
                created_by=request.user,
                team=project.team,
                workspace=resolve_workspace(
                    request.user, request.data.get('workspace'), fallback=project.workspace,
                ),
                parent_project=project.parent_project,
                category=project.category,
                folder=project.folder,
                program=project.program,
                portfolio=project.portfolio,
                is_template=False,
                is_archived=False,
            )
            new_project.members.set(project.members.all())
            new_project.members.add(request.user)
            for role_row in project.member_roles.all():
                ProjectMember.objects.update_or_create(
                    project=new_project, user=role_row.user,
                    defaults={'role': role_row.role},
                )
            ProjectMember.objects.update_or_create(
                project=new_project, user=request.user,
                defaults={'role': ProjectMember.Role.ADMIN},
            )

            status_map = {}
            for column in project.custom_statuses.order_by('order', 'id'):
                status_map[column.id] = ProjectStatus.objects.create(
                    project=new_project,
                    name=column.name,
                    category=column.category,
                    color=column.color,
                    order=column.order,
                )

            phase_map = {}
            for phase in project.phases.order_by('order', 'id'):
                phase_map[phase.id] = ProjectPhase.objects.create(
                    project=new_project,
                    name=phase.name,
                    description=phase.description,
                    start_date=phase.start_date,
                    end_date=phase.end_date,
                    status=phase.status,
                    order=phase.order,
                )

            milestone_map = {}
            for milestone in project.milestones.order_by('due_date', 'id'):
                milestone_map[milestone.id] = Milestone.objects.create(
                    project=new_project,
                    name=milestone.name,
                    description=milestone.description,
                    due_date=milestone.due_date,
                    is_completed=milestone.is_completed,
                )

            for deliverable in project.deliverables.all():
                Deliverable.objects.create(
                    project=new_project,
                    milestone=milestone_map.get(deliverable.milestone_id),
                    name=deliverable.name,
                    description=deliverable.description,
                    due_date=deliverable.due_date,
                    is_completed=deliverable.is_completed,
                )

            sprint_map = {}
            for sprint in project.sprints.all():
                sprint_map[sprint.id] = Sprint.objects.create(
                    project=new_project,
                    name=sprint.name,
                    goal=sprint.goal,
                    start_date=sprint.start_date,
                    end_date=sprint.end_date,
                    status=sprint.status,
                )

            for goal in project.goals.all():
                ProjectGoal.objects.create(
                    project=new_project,
                    title=goal.title,
                    description=goal.description,
                    target_date=goal.target_date,
                    is_achieved=goal.is_achieved,
                )

            for release in project.releases.all():
                Release.objects.create(
                    project=new_project,
                    name=release.name,
                    version=release.version,
                    description=release.description,
                    release_date=release.release_date,
                    is_released=release.is_released,
                )

            for risk in project.risks.all():
                ProjectRisk.objects.create(
                    project=new_project,
                    title=risk.title,
                    description=risk.description,
                    probability=risk.probability,
                    impact=risk.impact,
                    status=risk.status,
                    owner=risk.owner,
                    mitigation_plan=risk.mitigation_plan,
                    due_date=risk.due_date,
                    created_by=request.user,
                )

            task_map = {}
            for task in project.tasks.all().order_by('id'):
                cloned = Task.objects.create(
                    project=new_project,
                    title=task.title,
                    description=task.description,
                    priority=task.priority,
                    issue_type=task.issue_type,
                    status=resolve_task_status(new_project, task.status)
                    or new_card_status(new_project),
                    story_points=task.story_points,
                    estimated_hours=task.estimated_hours,
                    start_date=task.start_date,
                    due_date=task.due_date,
                    assigned_to=task.assigned_to,
                    is_archived=task.is_archived,
                    custom_fields=task.custom_fields,
                    milestone=milestone_map.get(task.milestone_id),
                    sprint=sprint_map.get(task.sprint_id),
                    phase=phase_map.get(task.phase_id),
                )
                cloned.assignees.set(task.assignees.all())
                cloned.tags.set(task.tags.all())
                task_map[task.id] = cloned
                for item in task.checklist_items.all():
                    TaskChecklistItem.objects.create(
                        task=cloned, text=item.text, is_completed=item.is_completed,
                    )

            for task in project.tasks.all().order_by('id'):
                cloned = task_map[task.id]
                parent = task_map.get(task.parent_task_id)
                if parent is not None:
                    Task.objects.filter(pk=cloned.pk).update(parent_task=parent)
                deps = [task_map[dep.id] for dep in task.dependencies.all() if dep.id in task_map]
                if deps:
                    cloned.dependencies.add(*deps)

            AuditLog.objects.create(
                user=request.user, action='DUPLICATE_PROJECT',
                content_object=new_project,
                details={'source_project': project.id, 'new_project': new_project.id},
            )

        serializer = self.get_serializer(new_project)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='critical-path')
    def critical_path(self, request, pk=None):
        """Return the critical path and task slack for this project."""
        project = self.get_object()
        return Response(build_critical_path(project))

    @action(detail=True, methods=['get', 'post'], url_path='baselines')
    def baselines(self, request, pk=None):
        """List saved baselines or save a new schedule snapshot."""
        project = self.get_object()
        if request.method == 'GET':
            rows = [
                baseline_summary(baseline)
                for baseline in project.baselines.select_related('created_by').all()
            ]
            return Response(rows)

        _require_project_writer(request.user, project)
        name = (request.data.get('name') or '').strip()
        note = (request.data.get('note') or '').strip()
        if not name:
            name = f'Baseline {project.baselines.count() + 1}'
        if len(name) > 255:
            return Response(
                {'name': 'Keep the baseline name under 255 characters.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        baseline = create_baseline(project, request.user, name, note)
        AuditLog.objects.create(
            user=request.user, action='CREATE_BASELINE',
            content_object=project,
            details={'baseline': baseline.id, 'project': project.id},
        )
        baseline = project.baselines.select_related('created_by').get(pk=baseline.pk)
        return Response(baseline_summary(baseline), status=status.HTTP_201_CREATED)

    @action(
        detail=True, methods=['get', 'delete'],
        url_path=r'baselines/(?P<baseline_id>[^/.]+)',
    )
    def baseline_detail(self, request, pk=None, baseline_id=None):
        """Return baseline comparison details, or delete the baseline."""
        project = self.get_object()
        try:
            baseline = project.baselines.select_related('created_by').get(
                pk=int(baseline_id),
            )
        except (TypeError, ValueError, ProjectBaseline.DoesNotExist):
            return Response(
                {'error': 'Baseline not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if request.method == 'DELETE':
            _require_project_writer(request.user, project)
            baseline_id_value = baseline.id
            baseline_name = baseline.name
            baseline.delete()
            AuditLog.objects.create(
                user=request.user, action='DELETE_BASELINE',
                content_object=project,
                details={
                    'baseline': baseline_id_value,
                    'name': baseline_name,
                    'project': project.id,
                },
            )
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(compare_baseline(project, baseline))

    @action(detail=True, methods=['get', 'put'], url_path='whiteboard')
    def whiteboard(self, request, pk=None):
        """Return the saved project whiteboard, or save new shapes."""
        project = self.get_object()
        board = Whiteboard.objects.filter(project=project).first()
        if request.method == 'GET':
            return Response(self._whiteboard_payload(project, board, request.user))

        _require_project_writer(request.user, project)
        if 'shapes' not in request.data:
            return Response(
                {'shapes': 'Send the whiteboard shapes.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        shapes = clean_whiteboard_shapes(request.data.get('shapes'))
        if board is None:
            board = Whiteboard(project=project)
        board.shapes = shapes
        board.updated_by = request.user
        board.save()
        AuditLog.objects.create(
            user=request.user, action='UPDATE_WHITEBOARD',
            content_object=project,
            details={'project': project.id, 'shapes': len(shapes)},
        )
        return Response(self._whiteboard_payload(project, board, request.user))

    @staticmethod
    def _whiteboard_payload(project, board, user):
        return {
            'shapes': board.shapes if board else [],
            'updated_at': board.updated_at if board else None,
            'updated_by_username': (
                board.updated_by.username
                if board and board.updated_by_id else ''
            ),
            'can_edit': can_write_project_tasks(user, project),
        }

    @staticmethod
    def _member_role_value(value):
        """A valid project role name, or None."""
        if not value:
            return None
        wanted = str(value).upper()
        for choice in ProjectMember.Role.values:
            if choice == wanted:
                return choice
        return None

    def _set_member_role(self, project, user_to_add, role):
        ProjectMember.objects.update_or_create(
            project=project, user=user_to_add, defaults={'role': role},
        )

    @action(detail=True, methods=['post'])
    def add_member(self, request, pk=None):
        require_project_editor(request.user)
        project = self.get_object()
        if not can_manage_project_members(request.user, project):
            return Response(
                {'error': 'Only a project admin or manager can add members.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        user_id = request.data.get('user_id')
        if not user_id:
            return Response({'error': 'user_id is required'}, status=400)
        role = self._member_role_value(request.data.get('role')) or ProjectMember.Role.MEMBER
        from django.contrib.auth import get_user_model
        User = get_user_model()
        try:
            user_to_add = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return Response({'error': 'user not found'}, status=404)
        actor = request.user
        target_company = user_to_add.enterprise_id
        project_company = project.team.enterprise_id if project.team_id else None
        if not actor.is_superuser:
            from users.directory import can_reach_user

            if project_company:
                if target_company != project_company:
                    return Response({'error': 'You can only add people from the project company.'}, status=403)
            elif actor.enterprise_id and target_company != actor.enterprise_id:
                return Response({'error': 'You can only add people from your company.'}, status=403)
            elif not can_reach_user(actor, user_to_add):
                # No company on either side. Only the caller and their own
                # teammates may join the project.
                return Response(
                    {'error': 'You can only add people from your company or your team.'},
                    status=403,
                )
        project.members.add(user_to_add)
        self._set_member_role(project, user_to_add, role)
        return Response({'status': 'member added', 'role': role})

    @action(detail=True, methods=['post'])
    def remove_member(self, request, pk=None):
        """Take a person off a project.

        The creator always stays on the project. Removing the last admin is
        also refused, so a project always has someone who can manage it.
        """
        require_project_editor(request.user)
        project = self.get_object()
        if not can_manage_project_members(request.user, project):
            return Response(
                {'error': 'Only a project admin or manager can remove members.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        user_id = request.data.get('user_id')
        if not user_id:
            return Response({'error': 'user_id is required'}, status=400)
        from django.contrib.auth import get_user_model
        User = get_user_model()
        try:
            user_to_remove = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return Response({'error': 'user not found'}, status=404)
        if project.created_by_id == user_to_remove.id:
            return Response(
                {'error': 'The project creator cannot be removed.'}, status=400,
            )
        role = project_role(user_to_remove, project)
        if role == ProjectMember.Role.ADMIN:
            admins = project.member_roles.filter(role=ProjectMember.Role.ADMIN).exclude(
                user=user_to_remove
            ).exists()
            if not admins and project.created_by_id != request.user.id:
                return Response(
                    {'error': 'A project needs at least one admin.'}, status=400,
                )
        ProjectMember.objects.filter(project=project, user=user_to_remove).delete()
        project.members.remove(user_to_remove)
        return Response({'status': 'member removed'})

    @action(detail=True, methods=['post'], url_path='set-member-role')
    def set_member_role(self, request, pk=None):
        """Change the role a person holds inside this project."""
        require_project_editor(request.user)
        project = self.get_object()
        if not can_manage_project_members(request.user, project):
            return Response(
                {'error': 'Only a project admin or manager can change roles.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        user_id = request.data.get('user_id')
        role = self._member_role_value(request.data.get('role'))
        if not user_id or role is None:
            return Response(
                {'error': 'user_id and a valid role are required.'}, status=400,
            )
        from django.contrib.auth import get_user_model
        User = get_user_model()
        try:
            member = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return Response({'error': 'user not found'}, status=404)
        if not project.members.filter(pk=member.pk).exists():
            return Response({'error': 'This person is not a project member.'}, status=400)
        if project.created_by_id == member.id and role != ProjectMember.Role.ADMIN:
            return Response(
                {'error': 'The project creator stays a project admin.'}, status=400,
            )
        self._set_member_role(project, member, role)
        return Response({'status': 'role updated', 'role': role})

    @action(detail=True, methods=['post'], url_path='archive')
    def archive(self, request, pk=None):
        require_project_editor(request.user)
        project = self.get_object()
        _require_project_writer(request.user, project)
        project.is_archived = True
        project.save()
        return Response({'status': 'archived', 'is_archived': True})

    @action(detail=True, methods=['post'], url_path='unarchive')
    def unarchive(self, request, pk=None):
        require_project_editor(request.user)
        project = self.get_object()
        _require_project_writer(request.user, project)
        project.is_archived = False
        project.save()
        return Response({'status': 'unarchived', 'is_archived': False})

    @action(detail=True, methods=['post'])
    def toggle_watch(self, request, pk=None):
        project = self.get_object()
        user = request.user
        if user in project.watchers.all():
            project.watchers.remove(user)
            return Response({'status': 'unwatched', 'is_watching': False})
        else:
            project.watchers.add(user)
            return Response({'status': 'watched', 'is_watching': True})

    @action(detail=True, methods=['post'])
    def toggle_star(self, request, pk=None):
        project = self.get_object()
        user = request.user
        if user in project.starred_by.all():
            project.starred_by.remove(user)
            return Response({'status': 'unstarred', 'is_starred': False})
        else:
            project.starred_by.add(user)
            return Response({'status': 'starred', 'is_starred': True})

    @action(detail=True, methods=['get'])
    def recent_activity(self, request, pk=None):
        project = self.get_object()
        from activity.models import AuditLog
        from django.contrib.contenttypes.models import ContentType
        from django.db.models import Q
        
        task_ct = ContentType.objects.get_for_model(Task)
        project_ct = ContentType.objects.get_for_model(Project)
        
        task_ids = project.tasks.values_list('id', flat=True)
        
        logs = AuditLog.objects.filter(
            (Q(content_type=task_ct) & Q(object_id__in=task_ids)) |
            (Q(content_type=project_ct) & Q(object_id=project.id))
        ).order_by('-timestamp')[:20]
        
        from activity.serializers import AuditLogSerializer
        serializer = AuditLogSerializer(logs, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'])
    def toggle_dependency(self, request, pk=None):
        """Add or remove a project dependency. POST {target_id: int, action: 'add'|'remove'}"""
        require_project_editor(request.user)
        project = self.get_object()
        _require_project_writer(request.user, project)
        target_id = request.data.get('target_id')
        act = request.data.get('action', 'add')
        if not target_id:
            return Response({'error': 'target_id required'}, status=400)
        target = projects_for(request.user).filter(id=target_id).first()
        if target is None:
            return Response({'error': 'Target project not found'}, status=404)
        if target == project:
            return Response({'error': 'A project cannot depend on itself'}, status=400)
        if act == 'remove':
            project.dependencies.remove(target)
            return Response({'status': 'removed', 'target_id': target_id})
        if project_dependency_cycle(project, [target.id]):
            return Response(
                {'error': 'This dependency would create a loop. Choose another project.'},
                status=400,
            )
        project.dependencies.add(target)
        return Response({'status': 'added', 'target_id': target_id,
                         'target_name': target.name, 'target_key': target.key})

    @action(detail=True, methods=['get'])
    def subprojects(self, request, pk=None):
        """Return direct child (sub) projects of this project."""
        project = self.get_object()
        children = projects_for(request.user).filter(parent_project=project).order_by('name')
        serializer = self.get_serializer(children, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['patch'])
    def set_visibility(self, request, pk=None):
        """Set the project visibility: PRIVATE | TEAM_ONLY | PUBLIC"""
        require_project_editor(request.user)
        project = self.get_object()
        _require_project_writer(request.user, project)
        visibility = request.data.get('visibility')
        allowed = ['PRIVATE', 'TEAM_ONLY', 'PUBLIC']
        if visibility not in allowed:
            return Response({'error': f'visibility must be one of {allowed}'}, status=400)
        project.visibility = visibility
        project.save(update_fields=['visibility'])
        return Response({'status': 'updated', 'visibility': project.visibility})

class ApprovalRequestViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """Project and task approval requests within visible projects."""

    queryset = ApprovalRequest.objects.all()
    serializer_class = ApprovalRequestSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        queryset = ApprovalRequest.objects.filter(
            project__in=projects_for(self.request.user),
        ).select_related(
            'project', 'task', 'requested_by', 'decided_by',
        ).order_by('-created_at')
        project_id = self.request.query_params.get('project_id')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        state = self.request.query_params.get('status')
        if state:
            queryset = queryset.filter(status=state.upper())
        return queryset

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        task = serializer.validated_data.get('task')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        require_task_writer(self.request.user)
        _require_project_writer(self.request.user, project)
        if task is not None and task.project_id != project.id:
            raise PermissionDenied('The task must belong to the chosen project.')
        serializer.save(
            requested_by=self.request.user,
            kind=ApprovalRequest.Kind.TASK if task else ApprovalRequest.Kind.PROJECT,
        )

    def _decide(self, request, pk, decision):
        approval = self.get_object()
        if approval.status != ApprovalRequest.Status.PENDING:
            return Response(
                {'error': 'This approval request is already closed.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if approval.requested_by_id == request.user.id:
            raise PermissionDenied('You cannot decide your own approval request.')
        if not can_manage_project_members(request.user, approval.project):
            raise PermissionDenied('Only a project manager or admin can decide approvals.')

        approval.status = decision
        approval.decided_by = request.user
        approval.decided_at = timezone.now()
        approval.decision_note = str(request.data.get('note', '') or '').strip()
        approval.save(update_fields=[
            'status', 'decided_by', 'decided_at', 'decision_note', 'updated_at',
        ])
        AuditLog.objects.create(
            user=request.user,
            action='APPROVE_REQUEST' if decision == ApprovalRequest.Status.APPROVED else 'REJECT_REQUEST',
            content_object=approval,
            details={
                'decision': decision,
                'project': approval.project_id,
                'task': approval.task_id,
            },
        )
        if decision == ApprovalRequest.Status.APPROVED:
            from automation.queue import fire_automation_trigger

            target = approval.task if approval.task_id else approval.project
            fire_automation_trigger(target, 'APPROVAL_GRANTED')
        return Response(self.get_serializer(approval).data)

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        return self._decide(request, pk, ApprovalRequest.Status.APPROVED)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        return self._decide(request, pk, ApprovalRequest.Status.REJECTED)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        approval = self.get_object()
        if approval.requested_by_id != request.user.id:
            raise PermissionDenied('Only the requester can cancel this request.')
        if approval.status != ApprovalRequest.Status.PENDING:
            return Response(
                {'error': 'Only pending requests can be cancelled.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        approval.status = ApprovalRequest.Status.CANCELLED
        approval.decided_at = timezone.now()
        approval.save(update_fields=['status', 'decided_at', 'updated_at'])
        AuditLog.objects.create(
            user=request.user,
            action='CANCEL_APPROVAL_REQUEST',
            content_object=approval,
            details={'project': approval.project_id, 'task': approval.task_id},
        )
        return Response(self.get_serializer(approval).data)


class ProjectRiskViewSet(ProjectContentSoftDeleteMixin, viewsets.ModelViewSet):
    """Stored project risks, limited to the projects the caller can see."""
    queryset = ProjectRisk.objects.all()
    serializer_class = ProjectRiskSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_PROJECT_RISK'
    deleted_label = 'risk'

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'title': obj.title,
            'status': obj.status,
            'project': obj.project_id,
            'project_name': obj.project.name,
        })
        return row

    def get_queryset(self):
        qs = scoped_to_visible_projects(
            ProjectRisk.objects.select_related('project', 'owner'),
            self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )
        start_raw = (self.request.query_params.get('start_date') or '').strip()
        end_raw = (self.request.query_params.get('end_date') or '').strip()
        try:
            start = date.fromisoformat(start_raw) if start_raw else None
            end = date.fromisoformat(end_raw) if end_raw else None
        except ValueError:
            raise ValidationError('Dates must use the YYYY-MM-DD format.')
        if start and end and start > end:
            raise ValidationError('start_date must not be after end_date.')
        if start:
            qs = qs.filter(created_at__date__gte=start)
        if end:
            qs = qs.filter(created_at__date__lte=end)
        return qs

    def _check_owner(self, owner):
        if owner is None or self.request.user.is_superuser:
            return
        if owner.enterprise_id != self.request.user.enterprise_id:
            raise PermissionDenied('You can only assign a risk to a person in your company.')

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        self._check_owner(serializer.validated_data.get('owner'))
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        risk = self.get_object()
        _require_project_writer(self.request.user, risk.project)
        project = serializer.validated_data.get('project')
        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        self._check_owner(serializer.validated_data.get('owner'))
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        soft_delete(instance, self.request.user)


class MilestoneViewSet(ProjectContentSoftDeleteMixin, viewsets.ModelViewSet):
    queryset = Milestone.objects.all()
    serializer_class = MilestoneSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_MILESTONE'
    deleted_label = 'milestone'

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'name': obj.name,
            'project': obj.project_id,
            'project_name': obj.project.name,
            'is_completed': obj.is_completed,
        })
        return row

    def get_queryset(self):
        return scoped_to_visible_projects(
            Milestone.objects.all(), self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().project)
        project = serializer.validated_data.get('project')
        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        soft_delete(instance, self.request.user)

    @action(detail=False, methods=['get'], url_path='ical')
    def ical_feed(self, request):
        from django.http import HttpResponse
        tasks = self.get_queryset().filter(due_date__isnull=False)
        lines = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Kimz-PMS//Task Calendar//EN",
        ]
        for t in tasks:
            dt = t.due_date.strftime('%Y%m%d')
            summary = (t.title or '').replace('\n', ' ').replace(',', '\\,')
            lines.extend([
                "BEGIN:VEVENT",
                f"UID:task-{t.id}@kimz-pms.local",
                f"DTSTART;VALUE=DATE:{dt}",
                f"SUMMARY:{summary}",
                f"STATUS:{t.status}",
                "END:VEVENT",
            ])
        lines.append("END:VCALENDAR")
        resp = HttpResponse("\r\n".join(lines), content_type='text/calendar; charset=utf-8')
        resp['Content-Disposition'] = 'attachment; filename="kimz_pms_tasks.ics"'
        return resp

class TaskViewSet(viewsets.ModelViewSet):
    queryset = Task.objects.all()
    serializer_class = TaskSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [filters.SearchFilter]
    search_fields = ['key', 'title', 'description']

    def get_queryset(self):
        project_id = self.request.query_params.get('project_id')
        task_key = self.request.query_params.get('key')
        user = self.request.user
        
        accessible_projects = projects_for(user)

        dependency_qs = Task.objects.select_related('project').prefetch_related(
            'project__custom_statuses'
        )
        qs = Task.objects.select_related(
            'project', 'assigned_to', 'sprint', 'phase'
        ).prefetch_related(
            'tags', Prefetch('dependencies', queryset=dependency_qs),
        ).filter(
            project__in=accessible_projects
        ).distinct()

        if task_key:
            qs = qs.filter(key__iexact=task_key.strip())
        phase_id = self.request.query_params.get('phase')
        if phase_id:
            qs = qs.filter(phase_id=phase_id)
        include_archived = self.request.query_params.get('include_archived') in ('1', 'true', 'True')
        if self.action == 'list' and not include_archived:
            qs = qs.filter(is_archived=False)
        if project_id:
            return qs.filter(project_id=project_id)
        return qs

    @action(detail=False, methods=['get'], url_path='my-tasks')
    def my_tasks(self, request):
        """Tasks assigned to the caller in projects the caller can read."""
        queryset = self.filter_queryset(self.get_queryset()).filter(
            Q(assigned_to=request.user) | Q(assignees=request.user),
            is_archived=False,
        ).prefetch_related(
            'assignees', 'watchers', 'project__custom_statuses'
        ).distinct().order_by(F('due_date').asc(nulls_last=True), 'id')
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'], url_path='ical')
    def ical_feed(self, request):
        from django.http import HttpResponse
        tasks = self.get_queryset().filter(due_date__isnull=False)
        lines = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Kimz-PMS//Task Calendar//EN",
        ]
        for t in tasks:
            dt = t.due_date.strftime('%Y%m%d')
            summary = (t.title or '').replace('\n', ' ').replace(',', '\\,')
            lines.extend([
                "BEGIN:VEVENT",
                f"UID:task-{t.id}@kimz-pms.local",
                f"DTSTART;VALUE=DATE:{dt}",
                f"SUMMARY:{summary}",
                f"STATUS:{t.status}",
                "END:VEVENT",
            ])
        lines.append("END:VCALENDAR")
        resp = HttpResponse("\r\n".join(lines), content_type='text/calendar; charset=utf-8')
        resp['Content-Disposition'] = 'attachment; filename="kimz_pms_tasks.ics"'
        return resp

    @action(detail=False, methods=['get'], url_path='linkable')
    def linkable(self, request):
        """Task choices from every project the caller can reach, for linking."""
        search = (request.query_params.get('search') or '').strip()
        task_id = request.query_params.get('task_id')
        qs = Task.objects.filter(
            project__in=projects_for(request.user),
            is_archived=False,
        ).select_related('project').order_by('project__name', 'id')

        if task_id:
            try:
                source = Task.objects.filter(
                    pk=int(task_id),
                    project__in=projects_for(request.user),
                ).first()
            except (TypeError, ValueError):
                source = None
            if source is not None:
                # Hide the source itself, its current dependencies and every task
                # that already waits on the source, because each one would close a loop.
                through = Task.dependencies.through
                blocked_ids = {source.pk} | set(
                    source.dependencies.values_list('pk', flat=True)
                )
                pending = [source.pk]
                while pending:
                    current = pending.pop()
                    for dependent_id in through.objects.filter(
                        to_task_id=current,
                    ).values_list('from_task_id', flat=True):
                        if dependent_id not in blocked_ids:
                            blocked_ids.add(dependent_id)
                            pending.append(dependent_id)
                qs = qs.exclude(pk__in=blocked_ids)

        if search:
            qs = qs.filter(
                Q(title__icontains=search)
                | Q(key__icontains=search)
                | Q(project__name__icontains=search)
                | Q(project__key__icontains=search)
            )

        rows = [
            {
                'id': task.id,
                'key': task.key,
                'title': task.title,
                'status': task.status,
                'priority': task.priority,
                'project': task.project_id,
                'project_name': task.project.name,
                'project_key': task.project.key,
                'due_date': task.due_date.isoformat() if task.due_date else None,
            }
            for task in qs[:30]
        ]
        return Response(rows)

    def _assert_project_writable(self, project):
        """A task may only be created or moved into a project you can reach."""
        if project is None or not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        self._assert_project_role_writable(project)

    def _assert_project_role_writable(self, project):
        """A project viewer cannot change tasks."""
        if not can_write_project_tasks(self.request.user, project):
            raise PermissionDenied('Your project role is read-only for tasks.')

    def _assert_task_refs_writable(self, serializer):
        """Related tasks/sprints/milestones must live in a project you can reach.

        The task response embeds their details, so an unchecked FK would leak
        names and dates from a project the caller cannot open.
        """
        user = self.request.user
        data = serializer.validated_data
        for field, label in (
            ('parent_task', 'parent task'),
            ('milestone', 'milestone'),
            ('sprint', 'sprint'),
        ):
            related = data.get(field)
            if related is not None and not can_access_project(user, related.project):
                raise PermissionDenied(f'You do not have access to that {label}\'s project.')

        for dependency in data.get('dependencies') or []:
            if not can_access_project(user, dependency.project):
                raise PermissionDenied('You do not have access to that dependency\'s project.')

        for tag in data.get('tags') or []:
            if not can_use_tenant_row(user, tag):
                raise PermissionDenied('You do not have access to that tag.')

    def perform_create(self, serializer):
        require_task_writer(self.request.user)
        self._assert_project_writable(serializer.validated_data.get('project'))
        self._assert_task_refs_writable(serializer)
        instance = serializer.save()
        TaskHistory.objects.create(
            task=instance,
            status=instance.status,
            story_points=instance.story_points,
            changed_by=self.request.user
        )

    def _assert_can_delete_task(self, task):
        if not can_delete_task(self.request.user, task):
            raise PermissionDenied(
                'Only a project manager, a project admin or the task assignee can delete this task.'
            )

    def perform_destroy(self, instance):
        require_task_writer(self.request.user)
        self._assert_project_role_writable(instance.project)
        self._assert_can_delete_task(instance)
        Task.all_objects.filter(pk=instance.pk).update(
            deleted_at=timezone.now(), deleted_by=self.request.user,
        )

    @action(detail=False, methods=['get'], url_path='deleted')
    def deleted(self, request):
        queryset = Task.all_objects.filter(
            deleted_at__isnull=False,
            project__in=projects_for(request.user),
        ).select_related('project', 'deleted_by').order_by('-deleted_at')
        project_id = request.query_params.get('project_id')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        data = [
            {
                'id': task.id,
                'key': task.key,
                'title': task.title,
                'project': task.project_id,
                'project_name': task.project.name,
                'deleted_at': task.deleted_at,
                'deleted_by': task.deleted_by_id,
                'deleted_by_name': deleted_by_name(task.deleted_by),
                'can_restore': can_restore_task(request.user, task),
            }
            for task in queryset
        ]
        return Response(data)

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        task = Task.all_objects.filter(
            pk=pk, deleted_at__isnull=False,
            project__in=projects_for(request.user),
        ).first()
        if task is None:
            return Response(
                {'error': 'Deleted task not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        require_task_writer(request.user)
        self._assert_project_role_writable(task.project)
        self._assert_can_delete_task(task)
        Task.all_objects.filter(pk=task.pk).update(
            deleted_at=None, deleted_by=None,
        )
        AuditLog.objects.create(
            user=request.user, action='RESTORE_TASK',
            content_object=task, details={'task': task.id, 'project': task.project_id},
        )
        return Response({'status': 'restored', 'id': task.id})

    @action(detail=True, methods=['post'])
    def archive(self, request, pk=None):
        require_task_writer(request.user)
        task = self.get_object()
        self._assert_project_role_writable(task.project)
        if not task.is_archived:
            task.is_archived = True
            task.save(update_fields=['is_archived', 'updated_at'])
        return Response({'status': 'archived', 'is_archived': True, 'id': task.id})

    @action(detail=True, methods=['post'])
    def unarchive(self, request, pk=None):
        require_task_writer(request.user)
        task = self.get_object()
        self._assert_project_role_writable(task.project)
        if task.is_archived:
            task.is_archived = False
            task.save(update_fields=['is_archived', 'updated_at'])
        return Response({'status': 'unarchived', 'is_archived': False, 'id': task.id})

    @action(detail=True, methods=['post'])
    def toggle_watch(self, request, pk=None):
        task = self.get_object()
        user = request.user
        if user in task.watchers.all():
            task.watchers.remove(user)
            return Response({'status': 'unwatched'})
        else:
            task.watchers.add(user)
            return Response({'status': 'watched'})

    def perform_update(self, serializer):
        from activity.models import AuditLog
        from django.contrib.contenttypes.models import ContentType

        require_task_writer(self.request.user)
        self._assert_project_role_writable(self.get_object().project)
        if 'project' in serializer.validated_data:
            self._assert_project_writable(serializer.validated_data['project'])
        self._assert_task_refs_writable(serializer)

        old_instance = self.get_object()
        new_instance = serializer.save()
        
        # Track changes for audit log
        changes = {}
        for field in serializer.validated_data:
            old_val = getattr(old_instance, field)
            new_val = getattr(new_instance, field)
            if old_val != new_val:
                changes[field] = {
                    'old': str(old_val),
                    'new': str(new_val)
                }
        
        if changes:
            AuditLog.objects.create(
                user=self.request.user,
                action='UPDATE_TASK',
                content_type=ContentType.objects.get_for_model(Task),
                object_id=new_instance.id,
                details=changes
            )
            
            # Populate TaskHistory for Agile reporting if status or story_points changed
            if 'status' in changes or 'story_points' in changes:
                TaskHistory.objects.create(
                    task=new_instance,
                    status=new_instance.status,
                    story_points=new_instance.story_points,
                    changed_by=self.request.user
                )
        
        # Handle Task Recurrence: a completed recurring card makes the next
        # card at once, and the old card stops recurring.
        new_status_name = changes.get('status', {}).get('new')
        moved_to_done = (
            new_status_name == 'DONE'
            or (
                new_status_name is not None
                and ProjectStatus.objects.filter(
                    project=new_instance.project, name=new_status_name, category='DONE',
                ).exists()
            )
        )
        if 'status' in changes and moved_to_done and new_instance.is_recurring:
            from .recurrence import create_follow_up
            create_follow_up(new_instance)

    @action(detail=False, methods=['post'])
    def bulk_operation(self, request):
        require_task_writer(request.user)
        ids = request.data.get('ids', [])
        operation = request.data.get('operation') # 'archive', 'delete', 'update_status'
        value = request.data.get('value')

        # Only reachable tasks may be touched, never another company's.
        queryset = self.get_queryset().filter(id__in=ids)
        project_ids = set(queryset.values_list('project_id', flat=True))
        for project in Project.objects.filter(id__in=project_ids):
            if not can_write_project_tasks(request.user, project):
                raise PermissionDenied('Your project role is read-only for tasks.')
        if operation == 'delete':
            for task in queryset.prefetch_related('assignees', 'project'):
                if not can_delete_task(request.user, task):
                    raise PermissionDenied(
                        'Only a project manager, a project admin or the task assignee can delete this task.'
                    )
        
        if operation == 'archive':
            queryset.update(is_archived=True)
        elif operation == 'delete':
            queryset.update(
                deleted_at=timezone.now(), deleted_by=request.user,
            )
        elif operation == 'update_fields':
            from datetime import datetime, time
            from decimal import Decimal, InvalidOperation
            from django.utils.dateparse import parse_date, parse_datetime
            from users.directory import people_you_can_reach

            fields = request.data.get('fields')
            if not isinstance(fields, dict) or not fields:
                return Response(
                    {'error': 'Choose at least one field to change.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            allowed = {
                'priority', 'issue_type', 'story_points', 'estimated_hours',
                'due_date', 'assignees', 'tags', 'add_tags', 'remove_tags',
            }
            unknown = sorted(set(fields) - allowed)
            if unknown:
                return Response(
                    {'error': f'These fields cannot be bulk edited: {", ".join(unknown)}.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            clean = {}
            if 'priority' in fields:
                if fields['priority'] not in Task.Priority.values:
                    return Response(
                        {'error': 'Choose LOW, MEDIUM, HIGH or CRITICAL.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                clean['priority'] = fields['priority']
            if 'issue_type' in fields:
                if fields['issue_type'] not in Task.IssueType.values:
                    return Response(
                        {'error': 'Choose a valid task type.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                clean['issue_type'] = fields['issue_type']
            if 'story_points' in fields:
                try:
                    points = int(fields['story_points'])
                except (TypeError, ValueError):
                    points = -1
                if points < 0:
                    return Response(
                        {'error': 'Story points must be 0 or more.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                clean['story_points'] = points
            if 'estimated_hours' in fields:
                try:
                    hours = Decimal(str(fields['estimated_hours']))
                except (InvalidOperation, TypeError, ValueError):
                    hours = Decimal('-1')
                if hours < 0:
                    return Response(
                        {'error': 'Estimated hours must be 0 or more.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                clean['estimated_hours'] = hours
            if 'due_date' in fields:
                if fields['due_date'] in (None, ''):
                    clean['due_date'] = None
                else:
                    parsed = parse_datetime(str(fields['due_date']))
                    if parsed is None:
                        day = parse_date(str(fields['due_date']))
                        if day is None:
                            return Response(
                                {'error': 'Use a valid due date.'},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        parsed = datetime.combine(day, time(12, 0))
                    if timezone.is_naive(parsed):
                        parsed = timezone.make_aware(parsed)
                    clean['due_date'] = parsed

            def id_list(key):
                raw = fields.get(key)
                if raw in (None, ''):
                    return []
                if not isinstance(raw, list):
                    return None
                try:
                    return [int(value) for value in raw]
                except (TypeError, ValueError):
                    return None

            assignee_ids = None
            if 'assignees' in fields:
                assignee_ids = id_list('assignees')
                if assignee_ids is None:
                    return Response(
                        {'error': 'Choose assignees from your company.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                assignee_ids = list(set(assignee_ids))
                allowed_people = set(
                    people_you_can_reach(request.user)
                    .filter(id__in=assignee_ids)
                    .values_list('id', flat=True)
                )
                if len(allowed_people) != len(assignee_ids):
                    return Response(
                        {'error': 'Choose assignees from your company.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            def tag_ids_for(key):
                ids = id_list(key)
                if ids is None:
                    return None
                allowed_tags = set(
                    enterprise_visible(Tag.objects.all(), request.user)
                    .filter(id__in=ids)
                    .values_list('id', flat=True)
                )
                if len(allowed_tags) != len(set(ids)):
                    return None
                return list(allowed_tags)

            tag_ids = add_tag_ids = remove_tag_ids = None
            if 'tags' in fields:
                tag_ids = tag_ids_for('tags')
                if tag_ids is None:
                    return Response(
                        {'error': 'Choose labels from your company.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            if 'add_tags' in fields:
                add_tag_ids = tag_ids_for('add_tags')
                if add_tag_ids is None:
                    return Response(
                        {'error': 'Choose labels from your company.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            if 'remove_tags' in fields:
                remove_tag_ids = tag_ids_for('remove_tags')
                if remove_tag_ids is None:
                    return Response(
                        {'error': 'Choose labels from your company.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            if clean:
                queryset.update(updated_at=timezone.now(), **clean)
            for task in queryset:
                if assignee_ids is not None:
                    task.assignees.set(assignee_ids)
                if tag_ids is not None:
                    task.tags.set(tag_ids)
                if add_tag_ids:
                    task.tags.add(*add_tag_ids)
                if remove_tag_ids:
                    task.tags.remove(*remove_tag_ids)

        elif operation == 'update_status':
            # Each task must get a status its own project has, so resolve the
            # value for every project before anything is written.
            if not value:
                return Response(
                    {'error': 'Choose a status.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            ids_by_status = {}
            for task in queryset.select_related('project'):
                stored_name = resolve_task_status(task.project, value)
                if stored_name is None:
                    return Response(
                        {
                            'error': (
                                f'"{value}" is not a status of project '
                                f'"{task.project.name}".'
                            ),
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                ids_by_status.setdefault(stored_name, []).append(task.id)
            from .recurrence import create_follow_up
            recurring_done = []
            for stored_name, task_ids in ids_by_status.items():
                Task.objects.filter(id__in=task_ids).update(status=stored_name)
                for task in queryset.filter(id__in=task_ids):
                    if task.is_recurring and stored_name in done_status_values(task.project):
                        recurring_done.append(task.pk)
            for task_id in recurring_done:
                task = Task.objects.get(pk=task_id)
                create_follow_up(task)
            
        return Response({'status': 'Bulk operation successful'})

    @action(detail=False, methods=['post'], url_path='import-csv')
    def import_csv(self, request):
        """Create tasks from a CSV file. A bad row is reported, never saved."""
        require_task_writer(request.user)

        try:
            project = Project.objects.filter(pk=int(request.data.get('project'))).first()
        except (TypeError, ValueError):
            project = None
        if project is None:
            return Response(
                {'error': 'Choose the project that receives the tasks.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not can_access_project(request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(request.user, project)

        upload = request.FILES.get('file')
        if upload is None:
            return Response(
                {'error': 'Attach a CSV file.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            result = import_tasks_from_csv(project, upload, request.user)
        except CsvImportError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            result,
            status=status.HTTP_201_CREATED if result['imported'] else status.HTTP_200_OK,
        )

    def _assert_task_editable(self, task):
        """Task actions must follow the same rules as a task edit."""
        require_task_writer(self.request.user)
        self._assert_project_role_writable(task.project)

    @action(detail=True, methods=['post'])
    def acknowledge(self, request, pk=None):
        task = self.get_object()
        self._assert_task_editable(task)
        AuditLog.objects.create(user=request.user, action='ACKNOWLEDGE_TASK', content_object=task, details={})
        return Response({'status': 'acknowledged'})

    @action(detail=True, methods=['post'])
    def snooze(self, request, pk=None):
        task = self.get_object()
        self._assert_task_editable(task)
        duration = request.data.get('duration', 1)
        unit = request.data.get('unit', 'days')
        try:
            dur = int(duration)
        except Exception:
            return Response({'error': 'invalid duration'}, status=400)
        from datetime import timedelta
        delta = timedelta(days=dur) if unit == 'days' else timedelta(hours=dur)
        if task.due_date:
            task.due_date = task.due_date + delta
        else:
            task.due_date = timezone.now() + delta
        task.save()
        TaskHistory.objects.create(task=task, status=task.status, story_points=task.story_points, changed_by=request.user)
        AuditLog.objects.create(user=request.user, action='SNOOZE_TASK', content_object=task, details={'duration': dur, 'unit': unit})
        return Response({'status': 'snoozed', 'due_date': task.due_date})

    @action(detail=True, methods=['post'])
    def mark_done(self, request, pk=None):
        task = self.get_object()
        self._assert_task_editable(task)
        resolved = resolve_task_status(task.project, 'DONE')
        if resolved is None:
            # No Done column on this board: keep the card where it is instead
            # of moving it to a status that no column shows.
            resolved = task.status
        task.status = resolved
        task.save()
        if task.is_recurring and resolved in done_status_values(task.project):
            from .recurrence import create_follow_up
            create_follow_up(task)
        TaskHistory.objects.create(task=task, status=task.status, story_points=task.story_points, changed_by=request.user)
        AuditLog.objects.create(user=request.user, action='MARK_DONE_TASK', content_object=task, details={})
        return Response({'status': 'marked_done'})

    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        task = self.get_object()
        self._assert_task_editable(task)
        new_task = Task.objects.create(
            project=task.project,
            title=f"{task.title} (Copy)",
            description=task.description,
            priority=task.priority,
            issue_type=task.issue_type,
            story_points=task.story_points,
            status=new_card_status(task.project),
            assigned_to=task.assigned_to,
            sprint=task.sprint,
            milestone=task.milestone,
            parent_task=task.parent_task,
        )
        # Copy tags
        new_task.tags.set(task.tags.all())
        from .serializers import TaskSerializer
        return Response(TaskSerializer(new_task, context={'request': request}).data, status=201)


class TaskChecklistItemViewSet(viewsets.ModelViewSet):
    queryset = TaskChecklistItem.objects.all()
    serializer_class = TaskChecklistItemSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = scoped_to_visible_projects(
            TaskChecklistItem.objects.all(), self.request.user, field='task__project',
            project_id=self.request.query_params.get('project_id'),
        )
        task_id = self.request.query_params.get('task_id')
        return qs.filter(task_id=task_id) if task_id else qs

    def perform_create(self, serializer):
        task = serializer.validated_data.get('task')
        if task is None or not can_access_project(self.request.user, task.project):
            raise PermissionDenied('You do not have access to that task\'s project.')
        _require_project_writer(self.request.user, task.project)
        serializer.save()

    def perform_update(self, serializer):
        item = self.get_object()
        _require_project_writer(self.request.user, item.task.project)
        task = serializer.validated_data.get('task')
        if task is not None and not can_access_project(self.request.user, task.project):
            raise PermissionDenied('You do not have access to that task\'s project.')
        if task is not None:
            _require_project_writer(self.request.user, task.project)
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.task.project)
        instance.delete()

    @action(detail=True, methods=['post', 'patch'], url_path='toggle')
    def toggle(self, request, pk=None):
        item = self.get_object()
        _require_project_writer(request.user, item.task.project)
        item.is_completed = not item.is_completed
        item.save()
        return Response(TaskChecklistItemSerializer(item).data)


class RemindersViewSet(viewsets.ViewSet):
    """Endpoint that aggregates critical reminders from Tasks and Tickets"""
    permission_classes = [permissions.IsAuthenticated]

    def list(self, request):
        window = request.query_params.get('window')
        try:
            window_days = int(window) if window else 1
        except Exception:
            window_days = 1

        from datetime import timedelta
        now = timezone.now()
        window_dt = now + timedelta(days=window_days)
        items = []

        # Tasks
        tasks_qs = Task.objects.filter(
            project__in=projects_for(request.user), is_archived=False
        ).filter(
            Q(priority='CRITICAL') | Q(due_date__lte=window_dt)
        ).exclude(
            Q(status='DONE') | Q(
                project__custom_statuses__category='DONE',
                project__custom_statuses__name=F('status'),
            )
        ).order_by('due_date')[:50]
        for t in tasks_qs:
            items.append({
                'id': t.id,
                'type': 'task',
                'title': t.title,
                'priority': t.priority,
                'due_date': t.due_date,
                'link': f"/projects/{t.project.id}/tasks/{t.id}" if t.project else f"/tasks/{t.id}",
                'assigned_to_details': t.assigned_to,
                'ticket_number': None,
                'is_overdue': bool(t.due_date and t.due_date < now)
            })

        # Tickets (if available), scoped the same way the ticket list is.
        if Ticket:
            tickets_qs = tickets_for(request.user).filter(
                Q(priority='CRITICAL') | Q(sla_due_date__lte=window_dt)
            ).exclude(status__in=[Ticket.Status.RESOLVED, Ticket.Status.CLOSED]).order_by('sla_due_date')[:50]
            for tk in tickets_qs:
                items.append({
                    'id': tk.id,
                    'type': 'ticket',
                    'title': tk.title,
                    'priority': tk.priority,
                    'due_date': tk.sla_due_date,
                    'link': f"/tickets/{tk.id}",
                    'assigned_to_details': tk.assigned_to,
                    'ticket_number': tk.ticket_number,
                    'is_overdue': bool(tk.sla_due_date and tk.sla_due_date < now)
                })

        serializer = ReminderSerializer(items, many=True, context={'request': request})
        return Response(serializer.data)

class ReleaseViewSet(ProjectContentSoftDeleteMixin, viewsets.ModelViewSet):
    queryset = Release.objects.all()
    serializer_class = ReleaseSerializer
    permission_classes = [permissions.IsAuthenticated]
    restore_audit_action = 'RESTORE_RELEASE'
    deleted_label = 'release'

    def deleted_row(self, obj, request):
        row = super().deleted_row(obj, request)
        row.update({
            'name': obj.name,
            'version': obj.version,
            'project': obj.project_id,
            'project_name': obj.project.name,
        })
        return row

    def get_queryset(self):
        return scoped_to_visible_projects(
            Release.objects.all(), self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().project)
        project = serializer.validated_data.get('project')
        if project is not None and not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        soft_delete(instance, self.request.user)

class SprintRetrospectiveViewSet(viewsets.ModelViewSet):
    queryset = SprintRetrospective.objects.all()
    serializer_class = SprintRetrospectiveSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = scoped_to_visible_projects(
            SprintRetrospective.objects.all(), self.request.user, field='sprint__project',
            project_id=self.request.query_params.get('project_id'),
        )
        sprint_id = self.request.query_params.get('sprint_id')
        return qs.filter(sprint_id=sprint_id) if sprint_id else qs

    def perform_create(self, serializer):
        sprint = serializer.validated_data.get('sprint')
        if sprint is None or not can_access_project(self.request.user, sprint.project):
            raise PermissionDenied('You do not have access to that sprint\'s project.')
        _require_project_writer(self.request.user, sprint.project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().sprint.project)
        sprint = serializer.validated_data.get('sprint')
        if sprint is not None and not can_access_project(self.request.user, sprint.project):
            raise PermissionDenied('You do not have access to that sprint\'s project.')
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.sprint.project)
        instance.delete()

class SprintCapacityViewSet(viewsets.ModelViewSet):
    queryset = SprintCapacity.objects.all()
    serializer_class = SprintCapacitySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = scoped_to_visible_projects(
            SprintCapacity.objects.all(), self.request.user, field='sprint__project',
            project_id=self.request.query_params.get('project_id'),
        )
        sprint_id = self.request.query_params.get('sprint_id')
        return qs.filter(sprint_id=sprint_id) if sprint_id else qs

    def perform_create(self, serializer):
        sprint = serializer.validated_data.get('sprint')
        if sprint is None or not can_access_project(self.request.user, sprint.project):
            raise PermissionDenied('You do not have access to that sprint\'s project.')
        _require_project_writer(self.request.user, sprint.project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().sprint.project)
        sprint = serializer.validated_data.get('sprint')
        if sprint is not None and not can_access_project(self.request.user, sprint.project):
            raise PermissionDenied('You do not have access to that sprint\'s project.')
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.sprint.project)
        instance.delete()


class CustomFieldDefinitionViewSet(viewsets.ModelViewSet):
    queryset = CustomFieldDefinition.objects.all()
    serializer_class = CustomFieldDefinitionSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return scoped_to_visible_projects(
            CustomFieldDefinition.objects.all(), self.request.user,
            project_id=self.request.query_params.get('project_id'),
        )

    def perform_create(self, serializer):
        project = serializer.validated_data.get('project')
        if not can_access_project(self.request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(self.request.user, project)
        serializer.save()

    def perform_update(self, serializer):
        _require_project_writer(self.request.user, self.get_object().project)
        project = serializer.validated_data.get('project')
        if project is not None:
            if not can_access_project(self.request.user, project):
                raise PermissionDenied('You do not have access to that project.')
            _require_project_writer(self.request.user, project)
        serializer.save()

    def perform_destroy(self, instance):
        _require_project_writer(self.request.user, instance.project)
        instance.delete()


class TaskTemplateViewSet(viewsets.ModelViewSet):
    queryset = TaskTemplate.objects.all().order_by('-created_at')
    serializer_class = TaskTemplateSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        # Templates are shared across your company, never with other companies.
        user = self.request.user
        qs = TaskTemplate.objects.all()
        if user.is_superuser:
            return qs.order_by('-created_at')
        if user.enterprise_id:
            qs = qs.filter(
                Q(created_by=user) | Q(created_by__enterprise=user.enterprise)
            )
        else:
            qs = qs.filter(created_by=user)
        return qs.distinct().order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def _can_manage(self, template):
        user = self.request.user
        return (
            user.is_superuser
            or template.created_by_id == user.id
            or user_has_role(user, 'ADMIN')
        )

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('Only the template author or an admin can change this template.')
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the template author or an admin can delete this template.')
        instance.delete()

    @action(detail=True, methods=['post'])
    def apply(self, request, pk=None):
        template = self.get_object()
        project_id = request.data.get('project')
        if not project_id:
            return Response({'error': 'project is required'}, status=400)
        from .models import Project
        project = Project.objects.filter(pk=project_id).first()
        if project is None or not can_access_project(request.user, project):
            raise PermissionDenied('You do not have access to that project.')
        _require_project_writer(request.user, project)
        task = Task.objects.create(
            project_id=project_id,
            title=request.data.get('title') or template.name,
            description=template.description,
            priority=template.priority,
            issue_type=template.issue_type,
            estimated_hours=template.estimated_hours,
            assigned_to=request.user,
            status=new_card_status(project),
        )
        for item in (template.checklist_items or []):
            text = item.get('text') if isinstance(item, dict) else str(item)
            if text:
                TaskChecklistItem.objects.create(task=task, text=text)
        return Response(TaskSerializer(task).data, status=201)


class ReportViewSet(viewsets.ModelViewSet):
    queryset = Report.objects.all().order_by('-created_at')
    serializer_class = ReportSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Report.objects.filter(created_by=self.request.user).order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class ScheduledReportViewSet(viewsets.ModelViewSet):
    queryset = ScheduledReport.objects.all().order_by('-created_at')
    serializer_class = ScheduledReportSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return ScheduledReport.objects.filter(created_by=self.request.user).order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='send_now')
    def send_now(self, request, pk=None):
        """Send this scheduled report now, even when it is not due yet."""
        from .report_delivery import deliver_report

        report = self.get_object()
        result = deliver_report(report, force=True)
        if not result.get('processed'):
            if result.get('reason') == 'no_recipients':
                message = 'Add at least one recipient before sending.'
            else:
                message = 'This scheduled report is inactive.'
            return Response({'error': message}, status=status.HTTP_400_BAD_REQUEST)
        message = f"Report queued for {result['queued']} recipient(s)."
        if result.get('failed'):
            message += f" {result['failed']} delivery attempt(s) failed and will retry."
        return Response({**result, 'message': message})


