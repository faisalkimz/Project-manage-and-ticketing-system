import secrets

from django.conf import settings
from django.db import models


class Form(models.Model):
    """A form that turns each submission into a task or a ticket."""

    class TargetType(models.TextChoices):
        TASK = 'TASK', 'Task'
        TICKET = 'TICKET', 'Ticket'

    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='intake_forms',
    )
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    target_type = models.CharField(
        max_length=10, choices=TargetType.choices, default=TargetType.TICKET,
    )
    project = models.ForeignKey(
        'projects.Project', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='intake_forms',
    )
    priority = models.CharField(max_length=20, default='MEDIUM')
    # Default person for new tasks and tickets. A category can override it.
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='assigned_intake_forms',
    )
    # Optional routing choices: {id, label, target_type, project, priority, assignee}.
    categories = models.JSONField(default=list, blank=True)
    requires_approval = models.BooleanField(default=False)
    # Each entry: {id, label, type, required, options?}
    # The first field is the title of the created task or ticket.
    fields = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name='created_forms',
    )
    public_token = models.CharField(max_length=64, unique=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        if not self.public_token:
            self.public_token = secrets.token_urlsafe(24)
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class FormSubmission(models.Model):
    """One set of answers, with the task or ticket it created."""

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    form = models.ForeignKey(Form, on_delete=models.CASCADE, related_name='submissions')
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='form_submissions',
    )
    submitter_name = models.CharField(max_length=150, blank=True)
    submitter_email = models.EmailField(blank=True)
    data = models.JSONField(default=dict, blank=True)
    category = models.CharField(max_length=120, blank=True)
    # Saved route at submit time: {target_type, project, priority, assignee}.
    route = models.JSONField(default=dict, blank=True)
    task = models.ForeignKey(
        'projects.Task', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='form_submissions',
    )
    ticket = models.ForeignKey(
        'tickets.Ticket', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='form_submissions',
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.APPROVED,
    )
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='decided_form_submissions',
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Submission to {self.form.name}'


class FormUpload(models.Model):
    """One file attached to a form submission."""

    form = models.ForeignKey(
        Form, on_delete=models.CASCADE, related_name='uploads',
    )
    submission = models.ForeignKey(
        FormSubmission, on_delete=models.CASCADE, related_name='uploads',
    )
    field_id = models.CharField(max_length=40)
    file = models.FileField(upload_to='form_uploads/%Y/%m/')
    original_name = models.CharField(max_length=255)
    file_size = models.BigIntegerField(default=0)
    content_type = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f'{self.original_name} ({self.form.name})'
