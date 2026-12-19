from django.db import models
from django.conf import settings
from django.utils import timezone
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType

from core_api.soft_delete import SoftDeleteModel

class Comment(SoftDeleteModel):
    # Null when the comment arrives by email from someone without an account.
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True,
    )
    # Set for an email comment, so the ticket shows who wrote it.
    author_email = models.EmailField(blank=True, default='')
    text = models.TextField()
    
    # Generic Foreign Key to support both Tasks and Tickets
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')
    
    # Support for threaded discussions
    parent = models.ForeignKey('self', on_delete=models.CASCADE, null=True, blank=True, related_name='replies')
    
    is_internal = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        author = self.user.username if self.user else (self.author_email or 'Unknown')
        return f"Comment by {author} on {self.content_object}"

class Reaction(models.Model):
    REACTION_TYPES = [
        ('LIKE', 'Like'),
        ('CELEBRATE', 'Celebrate'),
        ('EYES', 'Eyes'),
        ('ROCKET', 'Rocket'),
        ('THUMBS_DOWN', 'Thumbs Down'),
    ]
    
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    emoji = models.CharField(max_length=20, choices=REACTION_TYPES)
    
    # Generic Foreign Key to support reactions on Comments and Messages
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')

    class Meta:
        unique_together = ['user', 'content_type', 'object_id', 'emoji']

    def __str__(self):
        return f"{self.user.username} reacted {self.emoji} to {self.content_object}"

class Attachment(models.Model):
    file = models.FileField(upload_to='attachments/')
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    
    # Generic Foreign Key
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')
    
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Attachment for {self.content_object}"

class RecentItem(models.Model):
    """An item a user opened recently, shown in the search palette."""

    class ItemType(models.TextChoices):
        PROJECT = 'PROJECT', 'Project'
        TASK = 'TASK', 'Task'
        TICKET = 'TICKET', 'Ticket'
        DOCUMENT = 'DOCUMENT', 'Document'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='recent_items',
    )
    item_type = models.CharField(max_length=20, choices=ItemType.choices)
    object_id = models.PositiveIntegerField()
    title = models.CharField(max_length=255)
    url = models.CharField(max_length=500)
    viewed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ['-viewed_at']
        unique_together = ['user', 'item_type', 'object_id']

    def __str__(self):
        return f'{self.user} - {self.item_type} {self.object_id}'


class AuditLog(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=100)
    
    # Generic Foreign Key
    content_type = models.ForeignKey(ContentType, on_delete=models.SET_NULL, null=True)
    object_id = models.PositiveIntegerField(null=True)
    content_object = GenericForeignKey('content_type', 'object_id')
    
    details = models.JSONField(default=dict)
    timestamp = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username if self.user else 'System'} - {self.action} at {self.timestamp}"
