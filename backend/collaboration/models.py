from django.db import models
from django.conf import settings
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.utils import timezone

from core_api.soft_delete import SoftDeleteModel

class Notification(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notifications')
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='notifications_triggered')
    verb = models.CharField(max_length=255) # e.g., "assigned you to", "commented on"
    
    # Target object (Task, Project, Ticket, etc.)
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    target = GenericForeignKey('content_type', 'object_id')
    
    description = models.TextField(blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.user.username} - {self.verb}"

class Announcement(SoftDeleteModel):
    project = models.ForeignKey('projects.Project', on_delete=models.CASCADE, related_name='announcements')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    title = models.CharField(max_length=255)
    content = models.TextField()
    is_pinned = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title

class ChatMessage(models.Model):
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    
    # GFK to support Project chat, Team chat, or even Task-specific temporary chat
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    room = GenericForeignKey('content_type', 'object_id')
    
    text = models.TextField()
    file = models.FileField(upload_to='chat_files/', null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f"{self.sender.username}: {self.text[:20]}"


class DirectMessage(models.Model):
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='sent_dms')
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='received_dms')
    text = models.TextField()
    file = models.FileField(upload_to='dm_files/', null=True, blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f"{self.sender.username} -> {self.recipient.username}: {self.text[:20]}"


class MeetingNote(SoftDeleteModel):
    """Notes, agenda and action items from one project meeting."""
    project = models.ForeignKey(
        'projects.Project', on_delete=models.CASCADE, related_name='meeting_notes',
    )
    title = models.CharField(max_length=255)
    meeting_date = models.DateTimeField(default=timezone.now)
    attendees = models.ManyToManyField(
        settings.AUTH_USER_MODEL, related_name='meeting_notes_attended', blank=True,
    )
    agenda = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    action_items = models.TextField(blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True,
        related_name='created_meeting_notes',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-meeting_date', '-created_at']

    def __str__(self):
        return f'{self.project.name} - {self.title}'


class CheckInSchedule(models.Model):
    """A recurring automatic check-in question for a project's members."""
    class Frequency(models.TextChoices):
        DAILY = 'DAILY', 'Daily'
        WEEKLY = 'WEEKLY', 'Weekly'

    project = models.ForeignKey(
        'projects.Project', on_delete=models.CASCADE, related_name='check_in_schedules',
    )
    title = models.CharField(max_length=255)
    question = models.TextField(blank=True)
    frequency = models.CharField(
        max_length=20, choices=Frequency.choices, default=Frequency.WEEKLY,
    )
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True,
        related_name='created_check_in_schedules',
    )
    last_run_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.project.name} - {self.title} ({self.frequency})'


class CheckIn(models.Model):
    """One check-in request sent to one project member for one period."""
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        RESPONDED = 'RESPONDED', 'Responded'

    schedule = models.ForeignKey(
        CheckInSchedule, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='check_ins',
    )
    project = models.ForeignKey(
        'projects.Project', on_delete=models.CASCADE, related_name='check_ins',
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='check_ins',
    )
    question = models.TextField()
    due_date = models.DateField()
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING,
    )
    response = models.TextField(blank=True)
    blockers = models.TextField(blank=True)
    responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-due_date', '-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['schedule', 'user', 'due_date'],
                name='unique_check_in_per_period',
            ),
        ]

    def __str__(self):
        return f'{self.user.username} - {self.project.name} check-in ({self.due_date})'


class UserPresence(models.Model):
    """Last heartbeat, current page and room context for a signed-in user."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='presence'
    )
    last_seen = models.DateTimeField(default=timezone.now, db_index=True)
    current_page = models.CharField(max_length=200, blank=True)
    context_type = models.CharField(max_length=20, blank=True)
    context_id = models.PositiveIntegerField(null=True, blank=True)
    typing_until = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-last_seen']

    def __str__(self):
        return f"{self.user.username} @ {self.current_page or 'workspace'}"
