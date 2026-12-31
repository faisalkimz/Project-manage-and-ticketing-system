from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    AIStatusView,
    SummarizeView,
    SuggestTasksView,
    ProjectPlanView,
    MeetingActionItemsView,
    AutomationSuggestionsView,
    BreakdownTaskView,
    PrioritizeTicketView,
    AnalyzeRiskView,
    GenerateRetroView,
    BalanceWorkloadView,
    AIRequestLogViewSet,
    AIPromptTemplateViewSet,
    WorkspaceQuestionView,
    AIProposedActionViewSet,
    AIReportViewSet,
)

router = DefaultRouter()
router.register(r'logs', AIRequestLogViewSet, basename='ai-log')
router.register(r'templates', AIPromptTemplateViewSet, basename='ai-template')
router.register(r'actions', AIProposedActionViewSet, basename='ai-action')
router.register(r'reports', AIReportViewSet, basename='ai-report')

urlpatterns = [
    path('status/', AIStatusView.as_view(), name='ai-status'),
    path('summarize/', SummarizeView.as_view(), name='ai-summarize'),
    path('suggest-tasks/', SuggestTasksView.as_view(), name='ai-suggest-tasks'),
    path('project-plan/', ProjectPlanView.as_view(), name='ai-project-plan'),
    path('meeting-action-items/', MeetingActionItemsView.as_view(), name='ai-meeting-action-items'),
    path('automation-suggestions/', AutomationSuggestionsView.as_view(), name='ai-automation-suggestions'),
    path('breakdown/', BreakdownTaskView.as_view(), name='ai-breakdown'),
    path('prioritize-ticket/', PrioritizeTicketView.as_view(), name='ai-prioritize-ticket'),
    path('suggest-priority/', PrioritizeTicketView.as_view(), name='ai-suggest-priority'),
    path('analyze-risk/', AnalyzeRiskView.as_view(), name='ai-analyze-risk'),
    path('generate-retro/', GenerateRetroView.as_view(), name='ai-generate-retro'),
    path('balance-workload/', BalanceWorkloadView.as_view(), name='ai-balance-workload'),
    path('workspace/ask/', WorkspaceQuestionView.as_view(), name='ai-workspace-ask'),
    path('', include(router.urls)),
]

