from django.db.models.signals import post_delete, post_save, pre_save
from django.dispatch import receiver
from .models import Task, Project, RetiredProjectKey
from collaboration.utils import create_notification


@receiver(post_delete, sender=Project)
def project_post_delete(sender, instance, **kwargs):
    """Reserve the key of a deleted project, so task keys are not reused."""
    if instance.key:
        RetiredProjectKey.objects.get_or_create(key=instance.key.strip().upper())


@receiver(post_save, sender=Task)
def task_post_save(sender, instance, created, **kwargs):
    # 1. Collaboration Notifications
    task_actor = getattr(instance, 'created_by', None) or instance.project.created_by
    if created:
        if instance.assigned_to:
            create_notification(
                user=instance.assigned_to,
                actor=task_actor,
                verb='assigned you to',
                target=instance,
                description=f'Task: {instance.title}'
            )
    else:
        # If updated and assignee exists
        if instance.assigned_to:
            create_notification(
                user=instance.assigned_to,
                actor=task_actor,
                verb='updated task assigned to you',
                target=instance,
                description=f'Task: {instance.title}'
            )

    # 2. Automation workflow rules are evaluated by automation.signals, which
    # owns every trigger type. Calling it here too would run CREATE and UPDATE
    # rules twice for the same save.

    # 3. Ticket->Task Pipeline Auto-Resolve (US-015)
    # When task moves to DONE, linked source ticket is automatically moved to RESOLVED
    if instance.status_category == 'DONE':
        try:
            if hasattr(instance, 'source_ticket') and instance.source_ticket:
                ticket = instance.source_ticket
                if ticket.status not in ['RESOLVED', 'CLOSED']:
                    ticket.status = 'RESOLVED'
                    ticket.save(update_fields=['status'])
        except Exception as e:
            print(f"Error auto-resolving source ticket for task {instance.id}: {e}")


@receiver(pre_save, sender=Task)
def task_pre_save(sender, instance, **kwargs):
    if instance.id:
        try:
            old_instance = Task.objects.get(id=instance.id)
            if old_instance.status != instance.status:
                instance._status_changed = True
        except Task.DoesNotExist:
            pass
