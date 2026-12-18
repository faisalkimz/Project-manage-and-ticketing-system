from django.conf import settings
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from .models import WorkflowRule, WorkflowExecution, Webhook, WebhookLog, BackgroundJob, AutomationTemplate
from .net import validate_outbound_url
from django.contrib.auth import get_user_model

User = get_user_model()

class WorkflowRuleSerializer(serializers.ModelSerializer):
    created_by_details = serializers.SerializerMethodField()
    target_model = serializers.SerializerMethodField()
    
    class Meta:
        model = WorkflowRule
        fields = '__all__'
        read_only_fields = ['created_by', 'execution_count', 'last_executed', 'created_at', 'updated_at']
    
    def to_internal_value(self, data):
        data = data.copy()
        if 'target_model' in data and not data.get('target_content_type'):
            from django.contrib.contenttypes.models import ContentType
            model_name = data.get('target_model', '').lower()
            ct = ContentType.objects.filter(model=model_name).first()
            if ct:
                data['target_content_type'] = ct.id
        elif not data.get('target_content_type'):
            from django.contrib.contenttypes.models import ContentType
            ct = ContentType.objects.filter(model='task').first()
            if ct:
                data['target_content_type'] = ct.id
        return super().to_internal_value(data)
    
    def get_created_by_details(self, obj):
        if obj.created_by:
            return {'id': obj.created_by.id, 'username': obj.created_by.username}
        return None
    
    def get_target_model(self, obj):
        return obj.target_content_type.model if obj.target_content_type else None

    def validate_actions(self, value):
        """Keep a rule small: an action list with a cap and a type on each."""
        limit = int(getattr(settings, 'AUTOMATION_RULE_ACTIONS_LIMIT', 10))
        if not isinstance(value, list):
            raise serializers.ValidationError('Actions must be a list.')
        if len(value) > limit:
            raise serializers.ValidationError(
                f'A rule can have at most {limit} actions.'
            )
        for index, action in enumerate(value):
            if not isinstance(action, dict) or not action.get('type'):
                raise serializers.ValidationError(
                    f'Action {index + 1} needs a type.'
                )
        return value

class WorkflowExecutionSerializer(serializers.ModelSerializer):
    rule_name = serializers.CharField(source='rule.name', read_only=True)
    triggered_by_details = serializers.SerializerMethodField()
    
    class Meta:
        model = WorkflowExecution
        fields = '__all__'
        read_only_fields = ['executed_at']
    
    def get_triggered_by_details(self, obj):
        if obj.triggered_by_user:
            return {'id': obj.triggered_by_user.id, 'username': obj.triggered_by_user.username}
        return None

class WebhookSerializer(serializers.ModelSerializer):
    created_by_details = serializers.SerializerMethodField()
    
    class Meta:
        model = Webhook
        fields = '__all__'
        read_only_fields = ['created_by', 'success_count', 'failure_count', 'last_triggered', 'created_at']

    def validate_url(self, value):
        # Refuse internal targets at registration time so an obviously bad URL is
        # never stored. This is the offline check only: a host that is slow or
        # not live yet must not block saving. Delivery resolves the name again.
        try:
            return validate_outbound_url(value)
        except ValidationError as exc:
            detail = exc.detail[0] if isinstance(exc.detail, (list, tuple)) else exc.detail
            raise serializers.ValidationError(str(detail))
    
    def get_created_by_details(self, obj):
        if obj.created_by:
            return {'id': obj.created_by.id, 'username': obj.created_by.username}
        return None

class WebhookLogSerializer(serializers.ModelSerializer):
    webhook_name = serializers.CharField(source='webhook.name', read_only=True)
    
    class Meta:
        model = WebhookLog
        fields = '__all__'
        read_only_fields = ['created_at']

class BackgroundJobSerializer(serializers.ModelSerializer):
    created_by_details = serializers.SerializerMethodField()
    duration_seconds = serializers.SerializerMethodField()
    
    class Meta:
        model = BackgroundJob
        fields = '__all__'
        read_only_fields = ['created_by', 'started_at', 'completed_at', 'created_at']
    
    def get_created_by_details(self, obj):
        if obj.created_by:
            return {'id': obj.created_by.id, 'username': obj.created_by.username}
        return None
    
    def get_duration_seconds(self, obj):
        if obj.started_at and obj.completed_at:
            return (obj.completed_at - obj.started_at).total_seconds()
        return None

class AutomationTemplateSerializer(serializers.ModelSerializer):
    created_by_details = serializers.SerializerMethodField()
    
    class Meta:
        model = AutomationTemplate
        fields = '__all__'
        read_only_fields = ['created_by', 'enterprise', 'usage_count', 'created_at']
    
    def get_created_by_details(self, obj):
        if obj.created_by:
            return {'id': obj.created_by.id, 'username': obj.created_by.username}
        return None
