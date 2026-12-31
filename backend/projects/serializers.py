from rest_framework import serializers
from .models import (
    Project, Task, TaskChecklistItem, Tag, Milestone, ProjectCategory, ProjectFolder, 
    Portfolio, Program, ProjectGoal, Deliverable, ProjectStatus, Sprint,
    Release, SprintRetrospective, SprintCapacity, TaskHistory, CustomFieldDefinition,
    Report, TaskTemplate, ScheduledReport, ProjectMember, RetiredProjectKey,
    ProjectRisk, ProjectPhase, ApprovalRequest, done_status_values, resolve_task_status,
    project_dependency_cycle, task_dependency_cycle,
)
from .recurrence import normalize_rule
from users.serializers import UserSerializer

class CustomFieldDefinitionSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomFieldDefinition
        fields = '__all__'

class ProjectCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectCategory
        fields = ['id', 'name', 'description', 'color', 'enterprise']
        read_only_fields = ['enterprise']


class ProjectFolderSerializer(serializers.ModelSerializer):
    parent_name = serializers.CharField(source='parent.name', read_only=True, default=None)
    workspace_name = serializers.CharField(source='workspace.name', read_only=True, default=None)
    project_count = serializers.SerializerMethodField()

    class Meta:
        model = ProjectFolder
        fields = [
            'id', 'name', 'parent', 'parent_name', 'workspace', 'workspace_name',
            'enterprise', 'created_by', 'created_at', 'project_count',
        ]
        read_only_fields = ['enterprise', 'created_by', 'created_at']

    def get_project_count(self, obj):
        return obj.projects.count()

    def validate_name(self, value):
        name = (value or '').strip()
        if not name:
            raise serializers.ValidationError('Enter a folder name.')
        if len(name) > 120:
            raise serializers.ValidationError('Use 120 characters or less.')
        return name

    def validate(self, attrs):
        instance = self.instance
        parent = attrs.get('parent', instance.parent if instance else None)
        if parent is not None and instance is not None:
            if parent.pk == instance.pk:
                raise serializers.ValidationError(
                    {'parent': 'A folder cannot be its own parent.'}
                )
            # Walk up from the chosen parent to block a loop in the tree.
            seen = set()
            node = parent
            while node is not None and node.pk not in seen:
                if node.pk == instance.pk:
                    raise serializers.ValidationError(
                        {'parent': 'This parent would create a folder loop.'}
                    )
                seen.add(node.pk)
                node = node.parent
        return attrs

class PortfolioSerializer(serializers.ModelSerializer):
    owner_details = UserSerializer(source='owner', read_only=True)
    projects = serializers.SerializerMethodField()
    
    class Meta:
        model = Portfolio
        fields = '__all__'
        
    def get_projects(self, obj):
        return [
            {
                "id": p.id, 
                "name": p.name, 
                "key": p.key,
                "status": p.status
            }
            for p in obj.projects.all()
        ]

class ProgramSerializer(serializers.ModelSerializer):
    owner_details = UserSerializer(source='owner', read_only=True)
    projects = serializers.SerializerMethodField()
    portfolio_name = serializers.CharField(source='portfolio.name', read_only=True, default=None)

    class Meta:
        model = Program
        fields = '__all__'

    def get_projects(self, obj):
        request = self.context.get('request')
        projects = obj.projects.all()
        if request and request.user.is_authenticated:
            from .access import projects_for
            projects = projects.filter(pk__in=projects_for(request.user))
        return [
            {
                'id': p.id,
                'name': p.name,
                'key': p.key,
                'status': p.status,
            }
            for p in projects
        ]

class ProjectRiskSerializer(serializers.ModelSerializer):
    owner_details = UserSerializer(source='owner', read_only=True)
    score = serializers.IntegerField(read_only=True)

    class Meta:
        model = ProjectRisk
        fields = '__all__'
        read_only_fields = [
            'created_by', 'created_at', 'updated_at', 'deleted_at', 'deleted_by',
        ]

    def validate_probability(self, value):
        if not 1 <= value <= 5:
            raise serializers.ValidationError('Probability must be between 1 and 5.')
        return value

    def validate_impact(self, value):
        if not 1 <= value <= 5:
            raise serializers.ValidationError('Impact must be between 1 and 5.')
        return value


class ProjectGoalSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectGoal
        fields = '__all__'
        read_only_fields = ['deleted_at', 'deleted_by']

class DeliverableSerializer(serializers.ModelSerializer):
    class Meta:
        model = Deliverable
        fields = '__all__'
        read_only_fields = ['deleted_at', 'deleted_by']

class ProjectMemberSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)

    class Meta:
        model = ProjectMember
        fields = ['id', 'user', 'username', 'role']


class ProjectStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectStatus
        fields = ['id', 'project', 'name', 'color', 'order', 'category']

class TagSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tag
        fields = ['id', 'name', 'color', 'enterprise']
        read_only_fields = ['enterprise']

class SprintSerializer(serializers.ModelSerializer):
    task_count = serializers.IntegerField(source='tasks.count', read_only=True)
    completed_tasks = serializers.SerializerMethodField()
    
    class Meta:
        model = Sprint
        fields = '__all__'
        read_only_fields = ['deleted_at', 'deleted_by']

    def get_completed_tasks(self, obj):
        return obj.tasks.filter(status__in=done_status_values(obj.project)).count()

class ProjectPhaseSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    task_count = serializers.SerializerMethodField()
    completed_tasks = serializers.SerializerMethodField()

    class Meta:
        model = ProjectPhase
        fields = '__all__'
        read_only_fields = ['deleted_at', 'deleted_by']

    def get_task_count(self, obj):
        return obj.tasks.count()

    def get_completed_tasks(self, obj):
        return obj.tasks.filter(status__in=done_status_values(obj.project)).count()

class ReleaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Release
        fields = '__all__'
        read_only_fields = ['deleted_at', 'deleted_by']

class SprintRetrospectiveSerializer(serializers.ModelSerializer):
    class Meta:
        model = SprintRetrospective
        fields = '__all__'

class SprintCapacitySerializer(serializers.ModelSerializer):
    user_details = UserSerializer(source='user', read_only=True)
    class Meta:
        model = SprintCapacity
        fields = '__all__'


class MilestoneSerializer(serializers.ModelSerializer):
    task_count = serializers.IntegerField(source='tasks.count', read_only=True)
    completed_tasks = serializers.SerializerMethodField()
    deliverables = DeliverableSerializer(many=True, read_only=True)
    
    class Meta:
        model = Milestone
        fields = '__all__'
        read_only_fields = ['deleted_at', 'deleted_by']

    def get_completed_tasks(self, obj):
        return obj.tasks.filter(status__in=done_status_values(obj.project)).count()

class SubTaskSerializer(serializers.ModelSerializer):
    """ Simplified serializer for subtasks/dependencies to avoid deep recursion overhead """
    assigned_to_details = UserSerializer(source='assigned_to', read_only=True)
    project_name = serializers.CharField(source='project.name', read_only=True)
    project_key = serializers.CharField(source='project.key', read_only=True)
    
    class Meta:
        model = Task
        fields = [
            'id', 'key', 'title', 'status', 'priority', 'assigned_to_details',
            'due_date', 'issue_type', 'project', 'project_name', 'project_key',
        ]

class TaskChecklistItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = TaskChecklistItem
        fields = ['id', 'task', 'text', 'is_completed', 'created_at']

class TaskSerializer(serializers.ModelSerializer):
    # A task may use a status of its own project, so the fixed choice list
    # cannot check the value here. validate() does the check.
    status = serializers.CharField(max_length=50, required=False)
    status_category = serializers.CharField(read_only=True)
    is_blocked = serializers.BooleanField(read_only=True)
    assigned_to_details = UserSerializer(source='assigned_to', read_only=True)
    assignees_details = UserSerializer(source='assignees', many=True, read_only=True)
    tags_details = TagSerializer(source='tags', many=True, read_only=True)
    subtasks = SubTaskSerializer(many=True, read_only=True)
    subtasks_count = serializers.IntegerField(source='subtasks.count', read_only=True)
    checklist_items = TaskChecklistItemSerializer(many=True, read_only=True)
    
    # Dependencies
    dependencies_details = SubTaskSerializer(source='dependencies', many=True, read_only=True)
    dependents_details = SubTaskSerializer(source='dependents', many=True, read_only=True)
    
    watchers_details = UserSerializer(source='watchers', many=True, read_only=True)
    is_watching = serializers.SerializerMethodField()

    class Meta:
        model = Task
        fields = '__all__'
        read_only_fields = ['key', 'next_recurrence', 'deleted_at', 'deleted_by']
        
    def get_is_watching(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return obj.watchers.filter(id=request.user.id).exists()
        return False

    def validate(self, attrs):
        """Accept a real status of the project and refuse a dependency loop."""
        value = attrs.get('status')
        if value is not None:
            project = attrs.get('project') or getattr(self.instance, 'project', None)
            # Use the stored name, so the board column matches exactly.
            stored_name = resolve_task_status(project, value)
            if not stored_name:
                raise serializers.ValidationError({
                    'status': f'"{value}" is not a status of this project.',
                })
            attrs['status'] = stored_name

        phase = attrs.get('phase')
        if phase is not None:
            project = attrs.get('project') or getattr(self.instance, 'project', None)
            if project is not None and phase.project_id != project.id:
                raise serializers.ValidationError({
                    'phase': 'Choose a phase from this project.',
                })

        if 'dependencies' in attrs and self.instance is not None:
            dependency_ids = [
                dep.pk for dep in attrs['dependencies'] if dep.pk is not None
            ]
            if task_dependency_cycle(self.instance, dependency_ids):
                raise serializers.ValidationError({
                    'dependencies': 'This dependency would create a loop. Choose another task.',
                })

        # A recurring task needs a rule the scheduler knows.
        is_recurring = attrs.get(
            'is_recurring', getattr(self.instance, 'is_recurring', False),
        )
        raw_rule = attrs.get(
            'recurrence_rule', getattr(self.instance, 'recurrence_rule', None),
        )
        rule = normalize_rule(raw_rule)
        if raw_rule and not rule:
            raise serializers.ValidationError({
                'recurrence_rule': 'Choose DAILY, WEEKLY or MONTHLY.',
            })
        if is_recurring and not rule:
            raise serializers.ValidationError({
                'recurrence_rule': 'Choose DAILY, WEEKLY or MONTHLY for a recurring task.',
            })
        if 'recurrence_rule' in attrs and rule:
            attrs['recurrence_rule'] = rule
        return attrs
        
    def to_representation(self, instance):
        rep = super().to_representation(instance)
        if instance.milestone:
            rep['milestone_details'] = MilestoneSerializer(instance.milestone).data
        if instance.sprint:
            rep['sprint_details'] = SprintSerializer(instance.sprint).data
        try:
            if hasattr(instance, 'source_ticket') and instance.source_ticket:
                rep['source_ticket_id'] = instance.source_ticket.id
                rep['source_ticket_number'] = instance.source_ticket.ticket_number
                rep['source_ticket_title'] = instance.source_ticket.title
        except Exception:
            pass
        return rep

class ApprovalRequestSerializer(serializers.ModelSerializer):
    project_name = serializers.CharField(source='project.name', read_only=True)
    project_key = serializers.CharField(source='project.key', read_only=True)
    task_title = serializers.SerializerMethodField()
    task_key = serializers.SerializerMethodField()
    requested_by_details = UserSerializer(source='requested_by', read_only=True)
    decided_by_details = UserSerializer(source='decided_by', read_only=True)
    can_decide = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()

    class Meta:
        model = ApprovalRequest
        fields = '__all__'
        read_only_fields = [
            'kind', 'status', 'requested_by', 'decided_by', 'decided_at',
            'created_at', 'updated_at',
        ]

    def get_task_title(self, obj):
        return obj.task.title if obj.task_id else None

    def get_task_key(self, obj):
        return obj.task.key if obj.task_id else None

    def _request_user(self):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return request.user
        return None

    def get_can_decide(self, obj):
        from .access import can_manage_project_members

        user = self._request_user()
        if user is None or obj.status != ApprovalRequest.Status.PENDING:
            return False
        return (
            obj.requested_by_id != user.id
            and can_manage_project_members(user, obj.project)
        )

    def get_can_cancel(self, obj):
        user = self._request_user()
        return bool(
            user is not None
            and obj.status == ApprovalRequest.Status.PENDING
            and obj.requested_by_id == user.id
        )

    def validate(self, attrs):
        project = attrs.get('project')
        task = attrs.get('task')
        if task is not None and project is not None and task.project_id != project.id:
            raise serializers.ValidationError({
                'task': 'The task must belong to the chosen project.',
            })
        if project is not None:
            existing = ApprovalRequest.objects.filter(
                project=project, task=task, status=ApprovalRequest.Status.PENDING,
            )
            if existing.exists():
                raise serializers.ValidationError(
                    'A pending approval request already exists for this item.'
                )
        return attrs


class ReminderSerializer(serializers.Serializer):
    """Serializer for reminder items (tasks and tickets) returned by the reminders endpoint"""
    id = serializers.IntegerField()
    type = serializers.CharField()  # 'task' or 'ticket'
    title = serializers.CharField()
    priority = serializers.CharField(allow_null=True)
    due_date = serializers.DateTimeField(allow_null=True)
    link = serializers.CharField(allow_null=True)
    assigned_to_details = UserSerializer(allow_null=True)
    ticket_number = serializers.CharField(allow_null=True)
    is_overdue = serializers.BooleanField(default=False)

class ProjectSerializer(serializers.ModelSerializer):
    tasks = TaskSerializer(many=True, read_only=True)
    milestones = MilestoneSerializer(many=True, read_only=True)
    sprints = SprintSerializer(many=True, read_only=True)
    goals = ProjectGoalSerializer(many=True, read_only=True)
    deliverables = DeliverableSerializer(many=True, read_only=True)
    custom_statuses = ProjectStatusSerializer(many=True, read_only=True)
    members_details = UserSerializer(source='members', many=True, read_only=True)
    member_roles = ProjectMemberSerializer(many=True, read_only=True)
    my_role = serializers.SerializerMethodField()
    created_by_details = UserSerializer(source='created_by', read_only=True)
    
    category_details = ProjectCategorySerializer(source='category', read_only=True)
    folder_details = ProjectFolderSerializer(source='folder', read_only=True)
    program_details = ProgramSerializer(source='program', read_only=True)
    portfolio_details = PortfolioSerializer(source='portfolio', read_only=True)
    parent_project_details = serializers.SerializerMethodField()
    workspace_name = serializers.CharField(
        source='workspace.name', read_only=True, default=None,
    )
    child_projects_details = serializers.SerializerMethodField()
    dependencies_details = serializers.SerializerMethodField()
    risks = ProjectRiskSerializer(many=True, read_only=True)
    time_cost = serializers.SerializerMethodField()
    total_actual_cost = serializers.SerializerMethodField()
    
    # Extra field for dashboard
    active_members = serializers.SerializerMethodField()
    task_stats = serializers.SerializerMethodField()
    is_watching = serializers.SerializerMethodField()
    is_starred = serializers.SerializerMethodField()
    
    start_date = serializers.DateField(required=False, allow_null=True)
    end_date = serializers.DateField(required=False, allow_null=True)

    class Meta:
        model = Project
        fields = '__all__'
        read_only_fields = [
            'created_by', 'members', 'watchers', 'starred_by',
            'deleted_at', 'deleted_by',
        ]

    def to_representation(self, instance):
        # Fix for 'Expected a date, but got a datetime' crash
        import datetime
        if instance.start_date and isinstance(instance.start_date, datetime.datetime):
            instance.start_date = instance.start_date.date()
        if instance.end_date and isinstance(instance.end_date, datetime.datetime):
            instance.end_date = instance.end_date.date()
            
        rep = super().to_representation(instance)
        request = self.context.get('request')
        if request and getattr(request.user, 'is_authenticated', False):
            from users.permissions import is_guest

            if is_guest(request.user):
                # Guests see project work, not money fields.
                for key in (
                    'budget', 'budget_currency', 'hourly_rate', 'actual_cost',
                    'time_cost', 'total_actual_cost',
                ):
                    rep.pop(key, None)
        return rep
        
    def get_parent_project_details(self, obj):
        if obj.parent_project:
            return {
                "id": obj.parent_project.id,
                "name": obj.parent_project.name,
                "key": obj.parent_project.key
            }
        return None

    def get_child_projects_details(self, obj):
        return [
            {"id": p.id, "name": p.name, "key": p.key}
            for p in obj.subprojects.all()
        ]

    def get_dependencies_details(self, obj):
        return [
            {"id": p.id, "name": p.name, "key": p.key}
            for p in obj.dependencies.all()
        ]

    def get_active_members(self, obj):
        return obj.members.count()

    def get_is_watching(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return obj.watchers.filter(id=request.user.id).exists()
        return False

    def get_is_starred(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return obj.starred_by.filter(id=request.user.id).exists()
        return False
        
    def get_my_role(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            from .access import project_role
            return project_role(request.user, obj)
        return None

    def get_task_stats(self, obj):
        tasks = obj.tasks.all()
        total = tasks.count()
        done = tasks.filter(status__in=done_status_values(obj)).count()
        percentage = (done / total * 100) if total > 0 else 0
        return {
            'total': total,
            'done': done,
            'percentage': round(percentage, 1),
            'todo': tasks.filter(status='TODO').count(),
            'in_progress': tasks.filter(status='IN_PROGRESS').count(),
        }

    def get_time_cost(self, obj):
        return str(obj.time_cost())

    def get_total_actual_cost(self, obj):
        return str(obj.total_actual_cost())

    def validate(self, attrs):
        """Refuse a dependency loop between projects."""
        if 'dependencies' in attrs and self.instance is not None:
            dependency_ids = [
                dep.pk for dep in attrs['dependencies'] if dep.pk is not None
            ]
            if project_dependency_cycle(self.instance, dependency_ids):
                raise serializers.ValidationError({
                    'dependencies': 'This dependency would create a loop. Choose another project.',
                })
        return attrs

    def validate_budget(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError('Budget cannot be negative.')
        return value

    def validate_hourly_rate(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError('Hourly rate cannot be negative.')
        return value

    def validate_actual_cost(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError('Actual cost cannot be negative.')
        return value

    def validate_key(self, value):
        if value and RetiredProjectKey.objects.filter(
            key=value.strip().upper()
        ).exists():
            raise serializers.ValidationError(
                'This project key belonged to a deleted project. Choose another key.'
            )
        return value

    def to_internal_value(self, data):
        # Clean empty strings for dates and money fields
        new_data = data.copy()
        for field in ('start_date', 'end_date', 'budget', 'actual_cost'):
            if new_data.get(field) == '':
                new_data.pop(field)
        return super().to_internal_value(new_data)


class TaskTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = TaskTemplate
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at']


DASHBOARD_PRESET_WIDGETS = {
    'task_status', 'sla_health', 'project_counts', 'time_summary',
}
DASHBOARD_METRICS = {
    'tasks_by_status', 'tasks_by_priority', 'tasks_by_assignee',
    'tickets_by_status', 'projects_by_status',
    'task_completion', 'open_tickets', 'logged_hours',
}
DASHBOARD_CHART_TYPES = {'number', 'bar', 'donut'}
DASHBOARD_COLORS = {'indigo', 'emerald', 'amber', 'rose', 'sky'}


class ReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at']

    def validate(self, attrs):
        report_type = attrs.get(
            'report_type', getattr(self.instance, 'report_type', ''),
        )
        config = attrs.get('config', getattr(self.instance, 'config', {}))
        if report_type != 'DASHBOARD':
            return attrs
        if not isinstance(config, dict):
            raise serializers.ValidationError(
                {'config': 'Dashboard config must be an object.'}
            )
        widgets = config.get('widgets', [])
        if not isinstance(widgets, list) or any(
            not isinstance(widget, str) or widget not in DASHBOARD_PRESET_WIDGETS
            for widget in widgets
        ):
            raise serializers.ValidationError(
                {'config': 'Dashboard widgets must be known preset IDs.'}
            )
        custom_widgets = config.get('custom_widgets', [])
        if not isinstance(custom_widgets, list):
            raise serializers.ValidationError(
                {'config': 'custom_widgets must be a list.'}
            )
        if len(custom_widgets) > 20:
            raise serializers.ValidationError(
                {'config': 'A dashboard can have at most 20 custom widgets.'}
            )
        for widget in custom_widgets:
            if not isinstance(widget, dict):
                raise serializers.ValidationError(
                    {'config': 'Each custom widget must be an object.'}
                )
            title = widget.get('title')
            if (
                not isinstance(title, str) or not title.strip()
                or len(title.strip()) > 120
            ):
                raise serializers.ValidationError(
                    {'config': 'Each custom widget needs a title of 1 to 120 characters.'}
                )
            metric = widget.get('metric')
            if metric not in DASHBOARD_METRICS:
                raise serializers.ValidationError(
                    {'config': f'Unknown dashboard metric: {metric}'}
                )
            chart_type = widget.get('chart_type', 'bar')
            if chart_type not in DASHBOARD_CHART_TYPES:
                raise serializers.ValidationError(
                    {'config': f'Unknown chart type: {chart_type}'}
                )
            color = widget.get('color', 'indigo')
            if color not in DASHBOARD_COLORS:
                raise serializers.ValidationError(
                    {'config': f'Unknown chart color: {color}'}
                )
        return attrs


class ScheduledReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = ScheduledReport
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'last_run_at']
