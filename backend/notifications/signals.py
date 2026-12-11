from django.conf import settings
from django.db import transaction
from django.db.models.signals import post_save
from django.dispatch import receiver
from projects.models import Task
from tickets.emails import send_ticket_reply_email
from tickets.models import Ticket
from activity.models import Comment
from datetime import timedelta
from django.utils import timezone
from .utils import create_notification
from .models import EmailAlert

@receiver(post_save, sender=Task)
def task_notification(sender, instance, created, **kwargs):
    if instance.assigned_to:
        now = timezone.now()
        # US-002: Debounce rapid reassignments within 5 minutes
        recent_alert = EmailAlert.objects.filter(
            recipient=instance.assigned_to,
            object_id=instance.id,
            subject__startswith="Task Assigned:",
            created_at__gte=now - timedelta(minutes=5)
        ).exists()

        if not recent_alert:
            due_str = instance.due_date.strftime('%b %d, %Y') if instance.due_date else 'No due date set'
            create_notification(
                recipient=instance.assigned_to,
                event='TASK_ASSIGNED',
                title=f"Task Assigned: {instance.title}",
                body=f"You have been assigned to task '{instance.title}' in project '{instance.project.name}'.\n\nPriority: {instance.priority}\nDue Date: {due_str}\nStatus: {instance.status}\nLink: {settings.FRONTEND_URL}/projects/{instance.project.id}/tasks/{instance.id}",
                related_object=instance
            )
    elif not created and instance.assigned_to:
        create_notification(
            recipient=instance.assigned_to,
            event='TASK_UPDATED',
            title=f"Task Updated: {instance.title}",
            body=f"The task {instance.title} has been updated. Current status: {instance.status}",
            related_object=instance
        )

@receiver(post_save, sender=Ticket)
def ticket_notification(sender, instance, created, **kwargs):
    if created and instance.assigned_to:
        create_notification(
            recipient=instance.assigned_to,
            event='TICKET_ASSIGNED',
            title=f"New Ticket Assigned: {instance.ticket_number}",
            body=f"You have been assigned to ticket {instance.title}",
            related_object=instance
        )
    elif instance.status in ['RESOLVED', 'CLOSED'] and instance.submitted_by:
        create_notification(
            recipient=instance.submitted_by,
            event='TICKET_RESOLVED' if instance.status == 'RESOLVED' else 'TICKET_CLOSED',
            title=f"Ticket {instance.status.title()}: {instance.ticket_number}",
            body=f"Your ticket {instance.title} has been {instance.status.lower()}.",
            related_object=instance
        )

def reply_needs_direct_email(ticket, author, notified):
    """True when the comment notification does not email the requester.

    ``notified`` is the user that the comment notification goes to. A guest
    has no notification path at all, and the assignee can take the place of
    the account owner. Do not email the author, and do not override a user
    who turned email off.
    """
    owner = ticket.submitted_by
    if owner is None:
        return True
    if owner == author or not owner.email_notifications:
        return False
    return notified is None or notified.pk != owner.pk


@receiver(post_save, sender=Comment)
def comment_notification(sender, instance, created, **kwargs):
    if created:
        # Simplistic logic: notify owner of related object
        # In a real app, logic would be complex (all followers, etc.)
        related_obj = instance.content_object
        recipient = None
        
        if hasattr(related_obj, 'assigned_to') and related_obj.assigned_to and related_obj.assigned_to != instance.user:
            recipient = related_obj.assigned_to
        elif hasattr(related_obj, 'submitted_by') and related_obj.submitted_by != instance.user:
            recipient = related_obj.submitted_by
            
        if recipient:
            # A comment may arrive by email, so it has no user account.
            author = instance.user.username if instance.user else (instance.author_email or 'Guest')
            create_notification(
                recipient=recipient,
                event='COMMENT_ADDED',
                title="New Comment",
                body=f"{author} commented: {instance.text[:50]}...",
                related_object=related_obj
            )

        # An agent's public reply on a ticket must reach the customer. A guest
        # comment has no user, so it is never mailed back to its author.
        if not (
            isinstance(related_obj, Ticket)
            and instance.user_id
            and not instance.is_internal
        ):
            return
        if reply_needs_direct_email(related_obj, instance.user, recipient):
            author_name = instance.user.get_full_name() or instance.user.username
            transaction.on_commit(
                lambda: send_ticket_reply_email(related_obj, author_name, instance.text)
            )
