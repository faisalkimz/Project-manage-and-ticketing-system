from django.db import models
from django.contrib.auth import get_user_model

User = get_user_model()


class AIPromptTemplate(models.Model):
    # Null marks a shared/platform prompt; a company's administrators manage
    # only their own company's prompts.
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='ai_prompt_templates',
    )
    name = models.CharField(max_length=100, unique=True)
    template_text = models.TextField(help_text="Use {{variable}} for dynamic content")
    description = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class AIRequestLog(models.Model):
    REQUEST_TYPES = [
        ('SUMMARIZE', 'Summarize'),
        ('PRIORITIZE', 'Auto Prioritize'),
        ('SUGGEST', 'Task Suggestion'),
        ('RISK', 'Risk Analysis'),
        ('GENERATE', 'Content Generation'),
        ('QA', 'Workspace Question Answering'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='ai_requests')
    request_type = models.CharField(max_length=20, choices=REQUEST_TYPES)
    input_text = models.TextField()
    output_text = models.TextField()
    status = models.CharField(max_length=20, default='SUCCESS')
    tokens_used = models.IntegerField(default=0)
    processing_time_ms = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.request_type} by {self.user}"


class AIProposedAction(models.Model):
    """A requested AI write that waits for the user's confirmation."""

    class Action(models.TextChoices):
        CREATE_TASK = 'CREATE_TASK', 'Create task'
        UPDATE_TASK_STATUS = 'UPDATE_TASK_STATUS', 'Update task status'
        CREATE_TICKET = 'CREATE_TICKET', 'Create ticket'
        CREATE_SUBTASKS = 'CREATE_SUBTASKS', 'Create subtasks'

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Waiting for confirmation'
        EXECUTED = 'EXECUTED', 'Executed'
        CANCELLED = 'CANCELLED', 'Cancelled'
        FAILED = 'FAILED', 'Failed'

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='ai_proposed_actions')
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='ai_proposed_actions',
    )
    action = models.CharField(max_length=30, choices=Action.choices)
    payload = models.JSONField(default=dict)
    summary = models.TextField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    result = models.JSONField(default=dict, blank=True)
    error = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.action} by {self.user} ({self.status})'


class AIReport(models.Model):
    """A saved AI answer or report that the user chose to keep."""

    class ReportType(models.TextChoices):
        ANSWER = 'ANSWER', 'Workspace answer'
        RISK = 'RISK', 'Risk review'
        RETRO = 'RETRO', 'Sprint retrospective'
        WORKLOAD = 'WORKLOAD', 'Workload plan'
        PROJECT_PLAN = 'PROJECT_PLAN', 'Project plan'
        SUMMARY = 'SUMMARY', 'Summary'

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='ai_reports')
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='ai_reports',
    )
    project = models.ForeignKey(
        'projects.Project', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='ai_reports',
    )
    title = models.CharField(max_length=200)
    report_type = models.CharField(
        max_length=20, choices=ReportType.choices, default=ReportType.ANSWER,
    )
    question = models.TextField(blank=True)
    summary = models.TextField(blank=True)
    content = models.JSONField(default=dict, blank=True)
    is_shared = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} ({self.report_type})'
