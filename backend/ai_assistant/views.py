from rest_framework.views import APIView
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db.models import Q
from .services import AIService
from .models import AIProposedAction, AIRequestLog, AIReport, AIPromptTemplate
from rest_framework import serializers

class AIRequestLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AIRequestLog
        fields = '__all__'

class AIPromptTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = AIPromptTemplate
        fields = '__all__'
        read_only_fields = ['enterprise']


class AIProposedActionSerializer(serializers.ModelSerializer):
    class Meta:
        model = AIProposedAction
        fields = [
            'id', 'action', 'payload', 'summary', 'status', 'result', 'error',
            'created_at', 'expires_at', 'resolved_at',
        ]
        read_only_fields = [
            'action', 'payload', 'summary', 'status', 'result', 'error',
            'created_at', 'expires_at', 'resolved_at',
        ]

class AIReportSerializer(serializers.ModelSerializer):
    project_name = serializers.SerializerMethodField()
    report_type_label = serializers.CharField(source='get_report_type_display', read_only=True)

    class Meta:
        model = AIReport
        fields = [
            'id', 'title', 'report_type', 'report_type_label', 'project', 'project_name',
            'question', 'summary', 'content', 'is_shared', 'created_at', 'updated_at',
        ]
        read_only_fields = ['project_name', 'report_type_label', 'created_at', 'updated_at']

    def get_project_name(self, obj):
        return obj.project.name if obj.project_id else ''

    def validate_title(self, value):
        title = str(value or '').strip()
        if not title:
            raise serializers.ValidationError('Add a title for the report.')
        return title[:200]

    def validate_content(self, value):
        if value in (None, ''):
            return {}
        if not isinstance(value, (dict, list)):
            raise serializers.ValidationError('content must be a JSON object or list.')
        return value

    def validate_project(self, value):
        if value is None:
            return None
        from projects.access import projects_for
        user = self.context['request'].user
        if not projects_for(user).filter(pk=value.pk).exists():
            raise serializers.ValidationError('Project not found.')
        return value


class AIStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(AIService.get_status())


class SummarizeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        text = request.data.get('text', '')
        if not text:
            return Response({'error': 'text field is required'}, status=status.HTTP_400_BAD_REQUEST)
        max_length = int(request.data.get('max_length', 150))
        summary = AIService.generate_summary(text, user=request.user, max_length=max_length)
        return Response({'summary': summary})

class SuggestTasksView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        project_name = request.data.get('project_name', '')
        current_tasks = request.data.get('current_tasks', [])
        suggestions = AIService.suggest_next_tasks(project_name, current_tasks, user=request.user)
        return Response({'suggestions': suggestions})

class ProjectPlanView(APIView):
    """Generate a full project plan from a project description."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from projects.access import projects_for

        description = str(request.data.get('description') or '').strip()
        project = None
        project_id = request.data.get('project_id')
        if project_id not in (None, ''):
            try:
                project = projects_for(request.user).filter(pk=project_id).first()
            except (TypeError, ValueError):
                project = None
            if project is None:
                return Response(
                    {'error': 'Project not found'},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if not description:
                description = (project.description or '').strip()
        project_name = str(
            request.data.get('project_name') or (project.name if project else '') or ''
        ).strip()
        if not description:
            return Response(
                {'error': 'description field is required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(description) > 4000:
            return Response(
                {'error': 'Keep the project description under 4000 characters.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        existing_tasks = []
        if project is not None:
            existing_tasks = [
                {'title': title} for title in project.tasks.values_list('title', flat=True)[:50]
            ]
        plan = AIService.generate_project_plan(
            description, project_name, existing_tasks, user=request.user
        )
        plan['project_id'] = project.id if project else None
        plan['project_name'] = project_name or plan.get('project_name', 'New Project')
        plan['description'] = description
        return Response(plan)


class MeetingActionItemsView(APIView):
    """Extract action items from a meeting note or supplied notes."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from collaboration.models import MeetingNote
        from projects.access import projects_for

        meeting = None
        meeting_id = request.data.get('meeting_id')
        if meeting_id not in (None, ''):
            try:
                meeting = MeetingNote.objects.select_related('project').filter(
                    pk=meeting_id, project__in=projects_for(request.user)
                ).first()
            except (TypeError, ValueError):
                meeting = None
            if meeting is None:
                return Response(
                    {'error': 'Meeting note not found'},
                    status=status.HTTP_404_NOT_FOUND,
                )

        title = str(
            request.data.get('title') or (meeting.title if meeting else '') or ''
        ).strip()
        text = str(request.data.get('text') or request.data.get('notes') or '').strip()
        attendees = []
        if meeting is not None:
            attendees = list(meeting.attendees.values_list('username', flat=True)[:30])
            if not text:
                parts = [
                    part.strip() for part in (meeting.agenda, meeting.notes)
                    if part and part.strip()
                ]
                text = '\n\n'.join(parts) or (meeting.action_items or '').strip()
        if not text:
            return Response(
                {'error': 'meeting_id or text field is required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(text) > 8000:
            return Response(
                {'error': 'Keep the meeting notes under 8000 characters.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        result = AIService.extract_meeting_action_items(
            text, title, attendees, user=request.user
        )
        result['meeting_id'] = meeting.id if meeting else None
        return Response(result)


class AutomationSuggestionsView(APIView):
    """Turn a plain-English workflow request into rule suggestions."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        prompt = str(
            request.data.get('prompt') or request.data.get('description')
            or request.data.get('text') or ''
        ).strip()
        if not prompt:
            return Response(
                {'error': 'prompt field is required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(prompt) > 1000:
            return Response(
                {'error': 'Keep the rule description under 1000 characters.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(AIService.suggest_automation_rules(prompt, user=request.user))


class BreakdownTaskView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        title = request.data.get('title', '')
        if not title:
            return Response({'error': 'title field is required'}, status=status.HTTP_400_BAD_REQUEST)
        description = request.data.get('description', '')
        subtasks = AIService.breakdown_task(title, description, user=request.user)
        return Response({'subtasks': subtasks})

class PrioritizeTicketView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        title = request.data.get('title', '')
        if not title:
            return Response({'error': 'title field is required'}, status=status.HTTP_400_BAD_REQUEST)
        description = request.data.get('description', '')
        customer_tier = request.data.get('customer_tier', 'STANDARD')
        result = AIService.prioritize_ticket(title, description, customer_tier, user=request.user)
        return Response(result)

class AnalyzeRiskView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        project_data = request.data.get('project_data', {})
        project_id = request.data.get('project_id')
        if project_id and not project_data:
            from projects.access import projects_for
            from django.utils import timezone
            from .trends import build_project_trend
            proj = projects_for(request.user).filter(id=project_id).first()
            if proj is None:
                return Response({'error': 'Project not found'}, status=status.HTTP_404_NOT_FOUND)
            try:
                total_tasks = proj.tasks.count()
                from projects.models import done_status_values
                done_statuses = done_status_values(proj)
                done_tasks = proj.tasks.filter(status__in=done_statuses).count()
                overdue = proj.tasks.filter(due_date__lt=timezone.now()).exclude(status__in=done_statuses).count()
                critical = proj.tasks.filter(priority='CRITICAL').exclude(status__in=done_statuses).count()
                project_data = {
                    'project_name': proj.name,
                    'total_tasks': total_tasks,
                    'completed_tasks': done_tasks,
                    'overdue_tasks': overdue,
                    'critical_unresolved': critical,
                    'health_status': proj.health_status,
                    'progress': round((done_tasks / total_tasks * 100), 1) if total_tasks > 0 else 0,
                    'completion_rate': f"{round((done_tasks / total_tasks * 100), 1) if total_tasks > 0 else 0}%",
                    'trend': build_project_trend(proj),
                }
            except Exception:
                pass
        result = AIService.analyze_project_risk(project_data, user=request.user)
        return Response(result)

class AIRequestLogViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AIRequestLogSerializer

    def get_queryset(self):
        # Logs contain prompt text, so an admin only sees their own company's
        # requests; other companies' prompts never appear.
        user = self.request.user
        if self.request.query_params.get('mine') in ('1', 'true', 'yes'):
            queryset = AIRequestLog.objects.filter(user=user).order_by('-created_at')
        elif user.is_superuser:
            queryset = AIRequestLog.objects.all().order_by('-created_at')
        elif (
            getattr(user, 'role', '') in ['ADMIN', 'SUPERADMIN']
            or user.is_staff
        ) and user.enterprise_id:
            queryset = AIRequestLog.objects.filter(
                user__enterprise_id=user.enterprise_id
            ).order_by('-created_at')
        else:
            queryset = AIRequestLog.objects.filter(user=user).order_by('-created_at')
        request_type = self.request.query_params.get('request_type')
        if request_type:
            queryset = queryset.filter(request_type=request_type.upper())
        return queryset


class AIReportViewSet(viewsets.ModelViewSet):
    """Saved AI reports. Users see their own reports and shared company reports."""

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AIReportSerializer

    def get_queryset(self):
        from django.db.models import Q

        user = self.request.user
        queryset = AIReport.objects.select_related('project').order_by('-created_at')
        if user.is_superuser:
            return queryset
        if user.enterprise_id:
            return queryset.filter(
                Q(user=user) | Q(is_shared=True, enterprise_id=user.enterprise_id)
            )
        return queryset.filter(user=user)

    def _assert_owner(self, report):
        from rest_framework.exceptions import PermissionDenied

        user = self.request.user
        if user.is_superuser or report.user_id == user.id:
            return
        raise PermissionDenied('Only the report owner can change or delete it.')

    def perform_create(self, serializer):
        serializer.save(
            user=self.request.user,
            enterprise=self.request.user.enterprise,
        )

    def perform_update(self, serializer):
        self._assert_owner(self.get_object())
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_owner(instance)
        instance.delete()

class AIPromptTemplateViewSet(viewsets.ModelViewSet):
    """Prompt templates are shared config: everyone reads, admins change."""

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AIPromptTemplateSerializer
    queryset = AIPromptTemplate.objects.filter(is_active=True)

    def get_queryset(self):
        user = self.request.user
        if user.is_superuser:
            return AIPromptTemplate.objects.filter(is_active=True)
        # Another company's prompts are neither listed nor editable.
        return AIPromptTemplate.objects.filter(is_active=True).filter(
            Q(enterprise__isnull=True) | Q(enterprise_id=user.enterprise_id)
        )

    def _assert_can_manage(self, template=None):
        from rest_framework.exceptions import PermissionDenied

        user = self.request.user
        if not (
            user.is_superuser
            or user.is_staff
            or getattr(user, 'role', '') in ['ADMIN', 'SUPERADMIN']
        ):
            raise PermissionDenied('Only an administrator can change AI prompt templates.')
        if template is not None and not user.is_superuser:
            # Shared (null-enterprise) templates are platform-managed only.
            if template.enterprise_id is None or user.enterprise_id is None:
                raise PermissionDenied("You can only change your own company's prompt templates.")
            if template.enterprise_id != user.enterprise_id:
                raise PermissionDenied("You can only change your own company's prompt templates.")

    def perform_create(self, serializer):
        self._assert_can_manage()
        serializer.save(enterprise=self.request.user.enterprise)

    def perform_update(self, serializer):
        self._assert_can_manage(self.get_object())
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_manage(instance)
        instance.delete()


class GenerateRetroView(APIView):
    """AI Sprint Retrospective Generator."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        sprint_id = request.data.get('sprint_id')
        sprint_name = request.data.get('sprint_name', 'Sprint')
        sprint_tasks = request.data.get('tasks', [])
        if sprint_id and not sprint_tasks:
            from projects.models import Sprint
            from projects.access import projects_for
            try:
                sprint = Sprint.objects.filter(
                    id=sprint_id, project__in=projects_for(request.user)
                ).get()
                sprint_name = sprint.name
                sprint_tasks = [
                    {'id': t.id, 'title': t.title, 'status': t.status, 'priority': t.priority}
                    for t in sprint.tasks.all()
                ]
                from projects.models import done_status_values
                done_statuses = done_status_values(sprint.project)
            except Sprint.DoesNotExist:
                return Response({'error': 'Sprint not found'}, status=status.HTTP_404_NOT_FOUND)
        result = AIService.generate_retrospective(
            sprint_name, sprint_tasks, user=request.user,
            done_statuses=done_statuses if 'done_statuses' in locals() else None,
        )
        return Response(result)


class BalanceWorkloadView(APIView):
    """Predictive Workload Balancing recommendations for a project."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        project_id = request.data.get('project_id')
        project_name = request.data.get('project_name', 'Project')
        tasks_data = request.data.get('tasks', [])
        members_data = request.data.get('members', [])
        if project_id:
            from projects.access import projects_for
            from projects.models import Project
            try:
                proj = projects_for(request.user).get(id=project_id)
                project_name = proj.name
                if not tasks_data:
                    tasks_data = [
                        {
                            'id': t.id,
                            'title': t.title,
                            'status': t.status,
                            'priority': t.priority,
                            'assigned_to': t.assigned_to_id,
                        }
                        for t in proj.tasks.all()
                    ]
                from projects.models import done_status_values
                done_statuses = done_status_values(proj)
                if not members_data:
                    member_objs = list(proj.members.all())
                    if proj.created_by and proj.created_by not in member_objs:
                        member_objs.append(proj.created_by)
                    members_data = [{'id': u.id, 'username': u.username} for u in member_objs]
            except Project.DoesNotExist:
                return Response({'error': 'Project not found'}, status=status.HTTP_404_NOT_FOUND)
        result = AIService.balance_workload(
            project_name, tasks_data, members_data, user=request.user,
            done_statuses=done_statuses if 'done_statuses' in locals() else None,
        )
        return Response(result)


class WorkspaceQuestionView(APIView):
    """Answer a question from the caller's real workspace data."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from rest_framework.exceptions import ValidationError
        from .workspace import ask_workspace

        question = request.data.get('question') or request.data.get('text') or ''
        try:
            result = ask_workspace(question, request.user)
        except ValidationError as exc:
            return Response({'error': str(exc.detail if hasattr(exc, 'detail') else exc)},
                            status=status.HTTP_400_BAD_REQUEST)
        proposal = result.pop('proposed_action', None)
        result['proposed_action'] = (
            AIProposedActionSerializer(proposal).data if proposal is not None else None
        )
        return Response(result)


class AIProposedActionViewSet(viewsets.ReadOnlyModelViewSet):
    """List the caller's AI write proposals, propose one, or confirm/cancel it."""

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AIProposedActionSerializer

    def get_queryset(self):
        qs = AIProposedAction.objects.filter(user=self.request.user).order_by('-created_at')
        status_filter = self.request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter.upper())
        return qs

    @action(detail=False, methods=['post'])
    def propose(self, request):
        from rest_framework.exceptions import PermissionDenied, ValidationError
        from .workspace import create_proposal

        action = str(request.data.get('action') or '').upper()
        payload = request.data.get('payload') or {}
        try:
            proposal = create_proposal(request.user, action, payload)
        except PermissionDenied:
            raise
        except ValidationError as exc:
            return Response({'error': exc.detail}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self.get_serializer(proposal).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def confirm(self, request, pk=None):
        from rest_framework.exceptions import ValidationError
        from .workspace import execute_proposal

        proposal = self.get_object()
        if proposal.status != AIProposedAction.Status.PENDING:
            return Response(
                {'error': 'This action was already handled.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            proposal = execute_proposal(proposal, request.user)
        except ValidationError as exc:
            return Response({'error': exc.detail}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self.get_serializer(proposal).data)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        from rest_framework.exceptions import ValidationError
        from .workspace import cancel_proposal

        proposal = self.get_object()
        try:
            proposal = cancel_proposal(proposal)
        except ValidationError as exc:
            return Response({'error': exc.detail}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self.get_serializer(proposal).data)
