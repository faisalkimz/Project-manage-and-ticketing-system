from rest_framework.views import APIView
from rest_framework import viewsets, permissions, status
from rest_framework.response import Response
from django.db.models import Q
from .services import AIService
from .models import AIRequestLog, AIPromptTemplate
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
                    'completion_rate': f"{round((done_tasks / total_tasks * 100), 1) if total_tasks > 0 else 0}%"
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
        if user.is_superuser:
            return AIRequestLog.objects.all().order_by('-created_at')
        if (
            getattr(user, 'role', '') in ['ADMIN', 'SUPERADMIN']
            or user.is_staff
        ) and user.enterprise_id:
            return AIRequestLog.objects.filter(
                user__enterprise_id=user.enterprise_id
            ).order_by('-created_at')
        return AIRequestLog.objects.filter(user=user).order_by('-created_at')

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
