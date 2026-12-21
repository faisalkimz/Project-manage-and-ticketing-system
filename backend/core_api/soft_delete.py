"""Shared soft-delete fields and helpers.

A soft-deleted row stays in the database with ``deleted_at`` set. The default
manager hides it from normal queries and API lists. ``all_objects`` reaches the
row again for restore.
"""
from django.conf import settings
from django.db import models
from django.utils import timezone


class LiveManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class SoftDeleteModel(models.Model):
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='deleted_%(class)s_set',
    )

    objects = LiveManager()
    all_objects = models.Manager()

    class Meta:
        abstract = True


def soft_delete(instance, user):
    """Mark one row deleted and remember who did it."""
    deleted_by_id = getattr(user, 'pk', None)
    type(instance).all_objects.filter(pk=instance.pk).update(
        deleted_at=timezone.now(), deleted_by_id=deleted_by_id,
    )


def restore(instance):
    """Make a soft-deleted row active again."""
    type(instance).all_objects.filter(pk=instance.pk).update(
        deleted_at=None, deleted_by=None,
    )


def deleted_by_name(user):
    """Display name of the person who deleted a row, or None."""
    if user is None:
        return None
    return (user.get_full_name() or '').strip() or user.username
