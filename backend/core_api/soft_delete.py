"""Shared soft-delete fields and helpers.

A soft-deleted row stays in the database with ``deleted_at`` set. The default
manager hides it from normal queries and API lists. ``all_objects`` reaches the
row again for restore.
"""
from django.conf import settings
from django.db import models
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response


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


class SoftDeleteRestoreMixin:
    """Add ``deleted/`` and ``<pk>/restore/`` actions to a viewset.

    The viewset model must use ``SoftDeleteModel``. A subclass sets
    ``restore_audit_action`` and ``deleted_label``, and overrides
    ``deleted_queryset``, ``can_restore_row`` and optionally ``deleted_row``.
    """
    restore_audit_action = 'RESTORE_ITEM'
    deleted_label = 'item'

    def deleted_queryset(self, request):
        raise NotImplementedError

    def can_restore_row(self, request, obj):
        return True

    def deleted_row(self, obj, request):
        return {
            'id': obj.id,
            'deleted_at': obj.deleted_at,
            'deleted_by': obj.deleted_by_id,
            'deleted_by_name': deleted_by_name(obj.deleted_by),
            'can_restore': self.can_restore_row(request, obj),
        }

    @action(detail=False, methods=['get'], url_path='deleted')
    def deleted(self, request):
        rows = [
            self.deleted_row(obj, request)
            for obj in self.deleted_queryset(request).order_by('-deleted_at')
        ]
        return Response(rows)

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        from activity.models import AuditLog

        obj = self.deleted_queryset(request).filter(pk=pk).first()
        if obj is None:
            return Response(
                {'error': f'Deleted {self.deleted_label} not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not self.can_restore_row(request, obj):
            raise PermissionDenied(
                f'You do not have permission to restore this {self.deleted_label}.'
            )
        restore(obj)
        AuditLog.objects.create(
            user=request.user, action=self.restore_audit_action,
            content_object=obj,
            details={'id': obj.id, 'project': getattr(obj, 'project_id', None)},
        )
        return Response({'status': 'restored', 'id': obj.id})
