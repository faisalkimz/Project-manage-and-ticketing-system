from rest_framework import serializers
from .models import Ticket, TicketNote, TicketQueue, TicketCategory
from users.serializers import UserSerializer
from projects.serializers import TaskSerializer, TagSerializer
from activity.serializers import CommentSerializer, AttachmentSerializer, AuditLogSerializer
from django.utils import timezone


class TicketQueueSerializer(serializers.ModelSerializer):
    assigned_users_details = UserSerializer(source='assigned_users', many=True, read_only=True)
    ticket_count = serializers.SerializerMethodField()

    class Meta:
        model = TicketQueue
        fields = ['id', 'name', 'description', 'is_default', 'auto_assign', 'assigned_users', 'assigned_users_details', 'ticket_count', 'created_at']
        read_only_fields = ['created_at']

    def get_ticket_count(self, obj):
        # A company queue only ever holds that company's tickets, but a shared
        # queue aggregates every company's, so count only what this caller can
        # already see rather than leaking another company's totals.
        if obj.enterprise_id is not None:
            return obj.tickets.count()
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user is None or not user.is_authenticated:
            return 0
        from .access import tickets_for

        return tickets_for(user).filter(queue=obj).count()

class TicketCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = TicketCategory
        fields = [
            'id', 'name', 'description', 'parent_category',
            'default_sla_hours', 'enterprise',
        ]
        read_only_fields = ['enterprise']

class TicketNoteSerializer(serializers.ModelSerializer):
    author_username = serializers.CharField(source='author.username', read_only=True)
    author_details = UserSerializer(source='author', read_only=True)

    class Meta:
        model = TicketNote
        fields = ['id', 'ticket', 'author', 'author_username', 'author_details', 'note', 'created_at']
        read_only_fields = ['author', 'created_at']

class TicketSerializer(serializers.ModelSerializer):
    submitted_by_username = serializers.CharField(source='submitted_by.username', read_only=True)
    assigned_to_username = serializers.CharField(source='assigned_to.username', read_only=True)
    submitted_by_details = UserSerializer(source='submitted_by', read_only=True)
    assigned_to_details = UserSerializer(source='assigned_to', read_only=True)
    project_task_details = TaskSerializer(source='project_task', read_only=True)
    tags_details = TagSerializer(source='tags', many=True, read_only=True)
    audit_logs_details = AuditLogSerializer(source='audit_logs', many=True, read_only=True)
    attachments_details = AttachmentSerializer(source='attachments', many=True, read_only=True)
    comments_details = CommentSerializer(source='comments', many=True, read_only=True)
    internal_notes_details = TicketNoteSerializer(source='internal_notes', many=True, read_only=True)
    time_remaining_hours = serializers.SerializerMethodField()
    sla_status = serializers.SerializerMethodField()
    queue_name = serializers.CharField(source='queue.name', read_only=True)
    
    class Meta:
        model = Ticket
        fields = '__all__'
        read_only_fields = [
            'ticket_number', 'submitted_by', 'sla_due_date', 'resolved_at',
            'deleted_at', 'deleted_by',
        ]

    def get_time_remaining_hours(self, obj):
        if not obj.sla_due_date:
            return None
        
        # If resolved, time stops
        end_time = obj.resolved_at if obj.resolved_at else timezone.now()
        
        # Calculate diff
        diff = obj.sla_due_date - end_time
        return round(diff.total_seconds() / 3600, 1)

    def validate_title(self, value):
        if not value or not str(value).strip():
            raise serializers.ValidationError('Enter a title for the ticket.')
        return str(value).strip()

    def get_sla_status(self, obj):
        if not obj.sla_due_date:
            return 'NO_SLA'
            
        remaining = self.get_time_remaining_hours(obj)
        
        if obj.status in ['RESOLVED', 'CLOSED']:
            return 'MET' if remaining >= 0 else 'MISSED'
            
        if remaining < 0:
            return 'BREACHED'
        elif remaining < 4:
            return 'AT_RISK'
        else:
            return 'ON_TRACK'
