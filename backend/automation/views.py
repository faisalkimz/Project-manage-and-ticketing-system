import requests
from urllib.parse import urlsplit

from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from users.utils import user_role_in
from users.models import OAuthConnection
from django.utils import timezone
from django.db.models import Q
from .models import WorkflowRule, WorkflowExecution, Webhook, WebhookLog, BackgroundJob, AutomationTemplate
from .serializers import (
    WorkflowRuleSerializer, WorkflowExecutionSerializer, WebhookSerializer,
    WebhookLogSerializer, BackgroundJobSerializer, AutomationTemplateSerializer
)
from .net import delivery_target
from .utils import execute_workflow_rule, send_webhook, is_success_status

SLACK_WEBHOOK_HOST = 'hooks.slack.com'
TEAMS_WEBHOOK_HOSTS = ('outlook.office.com',)
TEAMS_WEBHOOK_SUFFIXES = ('.webhook.office.com', '.logic.azure.com')


def _is_slack_webhook(url):
    """True for a Slack incoming webhook, judged by host and not by substring."""
    try:
        return (urlsplit(url).hostname or '').lower() == SLACK_WEBHOOK_HOST
    except ValueError:
        return False


def _is_teams_webhook(url):
    """True for a Microsoft Teams incoming webhook, judged by host."""
    try:
        host = (urlsplit(url).hostname or '').lower()
    except ValueError:
        return False
    if host in TEAMS_WEBHOOK_HOSTS:
        return True
    return any(host.endswith(suffix) for suffix in TEAMS_WEBHOOK_SUFFIXES)

class WorkflowRuleViewSet(viewsets.ModelViewSet):
    queryset = WorkflowRule.objects.all()
    serializer_class = WorkflowRuleSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        if user.is_superuser:
            return WorkflowRule.objects.all()
        # Admins and managers see their own company's rules, never another's.
        if user_role_in(user, ['ADMIN', 'PROJECT_MANAGER']) and user.enterprise_id:
            return WorkflowRule.objects.filter(
                Q(created_by__enterprise_id=user.enterprise_id) | Q(created_by=user)
            ).distinct()
        return WorkflowRule.objects.filter(created_by=user)
    
    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)
    
    @action(detail=True, methods=['post'])
    def test_execution(self, request, pk=None):
        """Run this rule for real on one item so the result is the real result."""
        from activity.access import visible_ids_for_model
        from .scheduled_scan import latest_visible_target, run_rule

        rule = self.get_object()
        raw_id = request.data.get('test_object_id')
        if raw_id not in (None, ''):
            model = (
                rule.target_content_type.model_class()
                if rule.target_content_type else None
            )
            try:
                object_id = int(raw_id)
            except (TypeError, ValueError):
                return Response(
                    {'error': 'test_object_id must be a number.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            target = (
                model.objects.filter(pk=object_id).first() if model else None
            )
            if target is None:
                return Response(
                    {'error': 'Test item not found.'},
                    status=status.HTTP_404_NOT_FOUND,
                )
            allowed_ids = visible_ids_for_model(
                request.user, rule.target_content_type.model,
            )
            if allowed_ids is not None and not allowed_ids.filter(
                pk=object_id,
            ).exists():
                raise PermissionDenied('You do not have access to that item.')
        else:
            target = latest_visible_target(
                request.user, rule.target_content_type,
            )
            if target is None:
                return Response(
                    {
                        'error': (
                            'This rule has no item of its target type to test '
                            'on. Create one first.'
                        ),
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
        execution = run_rule(rule, target, triggered_by=request.user)
        return Response({
            'message': f'Test run {execution.status.lower()}.',
            'status': execution.status,
            'execution': WorkflowExecutionSerializer(
                execution, context={'request': request},
            ).data,
        })
    
    @action(detail=True, methods=['post'])
    def toggle_active(self, request, pk=None):
        """Activate or deactivate a rule"""
        rule = self.get_object()
        rule.is_active = not rule.is_active
        rule.save()
        return Response({
            'is_active': rule.is_active,
            'message': f'Rule {"activated" if rule.is_active else "deactivated"}'
        })
    
    @action(detail=True, methods=['get'])
    def executions(self, request, pk=None):
        """Get execution history for a rule"""
        rule = self.get_object()
        executions = rule.executions.all()[:50]  # Last 50 executions
        serializer = WorkflowExecutionSerializer(executions, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['post'], url_path='run-scheduled')
    def run_scheduled(self, request):
        """Run the caller's active scheduled workflow rules now, for real."""
        from .scheduled_scan import run_scheduled_rules

        scheduled_rules = list(
            self.get_queryset().filter(is_active=True)
            .filter(Q(is_scheduled=True) | Q(trigger_type='SCHEDULED'))
            .select_related('target_content_type', 'created_by')
            .order_by('id')
        )
        results = run_scheduled_rules(
            rules=scheduled_rules,
            viewer=request.user,
            triggered_by=request.user,
            respect_schedule=False,
        )
        executed = [
            {
                'rule_id': item['rule'].id,
                'rule_name': item['rule'].name,
                'execution_id': item['execution'].id,
                'status': item['execution'].status,
            }
            for item in results
        ]
        return Response({
            'executed_count': len(executed),
            'executed': executed,
        })

class WorkflowExecutionViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = WorkflowExecution.objects.all()
    serializer_class = WorkflowExecutionSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        if user.is_superuser:
            return WorkflowExecution.objects.all()
        if user_role_in(user, ['ADMIN', 'PROJECT_MANAGER']) and user.enterprise_id:
            return WorkflowExecution.objects.filter(
                Q(rule__created_by__enterprise_id=user.enterprise_id) | Q(rule__created_by=user)
            ).distinct()
        return WorkflowExecution.objects.filter(rule__created_by=user)

class WebhookViewSet(viewsets.ModelViewSet):
    queryset = Webhook.objects.all()
    serializer_class = WebhookSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        # Webhook URLs and secrets belong to whoever registered them, and an
        # admin only sees the ones registered inside their own company.
        user = self.request.user
        if user.is_superuser:
            return Webhook.objects.all()
        if user_role_in(user, ['ADMIN']) and user.enterprise_id:
            return Webhook.objects.filter(
                Q(created_by__enterprise_id=user.enterprise_id) | Q(created_by=user)
            ).distinct()
        return Webhook.objects.filter(created_by=user)

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)
    
    @action(detail=True, methods=['post'])
    def test(self, request, pk=None):
        """Test webhook delivery"""
        webhook = self.get_object()

        test_payload = {
            'event': webhook.event,
            'test': True,
            'timestamp': timezone.now().isoformat(),
            'data': request.data.get('test_data', {'message': 'Test webhook'})
        }
        
        try:
            # send_webhook screens the stored URL; let a refusal surface as a 400
            # instead of being swallowed by the generic handler below.
            response = send_webhook(webhook, test_payload)
            
            # Log the test
            ok = is_success_status(response.status_code)
            log = WebhookLog.objects.create(
                webhook=webhook,
                status='SUCCESS' if ok else 'FAILED',
                status_code=response.status_code,
                request_payload=test_payload,
                response_body=response.text[:1000],  # Truncate long responses
                attempt_number=1
            )
            
            if ok:
                webhook.success_count += 1
            else:
                webhook.failure_count += 1
            webhook.last_triggered = timezone.now()
            webhook.save()
            
            return Response({
                'success': ok,
                'status_code': response.status_code,
                'response': response.text[:500]
            })
            
        except ValidationError:
            raise
        except Exception as e:
            return Response({
                'success': False,
                'error': str(e)
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    
    @action(detail=True, methods=['get'])
    def logs(self, request, pk=None):
        """Get webhook delivery logs"""
        webhook = self.get_object()
        logs = webhook.logs.all()[:100]
        serializer = WebhookLogSerializer(logs, many=True)
        return Response(serializer.data)

    def _send_slack_app_message(self, request, channel, message):
        connection = OAuthConnection.objects.filter(
            user=request.user, provider='slack'
        ).first()
        if not connection:
            return Response(
                {'error': 'Connect a Slack app token first.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            resp = requests.post(
                'https://slack.com/api/chat.postMessage',
                headers={'Authorization': f'Bearer {connection.access_token}'},
                json={'channel': channel, 'text': message},
                timeout=10,
            )
            body = resp.json() if resp.content else {}
            ok = resp.ok and body.get('ok') is True
            return Response(
                {'success': ok, 'channel': channel, 'response': body},
                status=status.HTTP_200_OK if ok else status.HTTP_502_BAD_GATEWAY,
            )
        except Exception as exc:
            return Response(
                {'success': False, 'error': str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

    @action(detail=False, methods=['post'], url_path='send-slack')
    def send_slack(self, request):
        """Send a Slack message by incoming webhook or saved app token."""
        webhook_url = request.data.get('webhook_url', '').strip()
        channel = request.data.get('channel', '').strip()
        message = request.data.get('message', '').strip() or 'Hello from Kimz PMS!'
        # Send through a saved Slack app token when no webhook URL is given.
        if channel and not webhook_url:
            return self._send_slack_app_message(request, channel, message)
        if not webhook_url:
            # Fall back to a Slack webhook the caller is allowed to see, never to
            # another company's registered URL.
            slack_wh = self.get_queryset().filter(
                is_active=True, url__icontains='hooks.slack.com'
            ).first()
            if slack_wh:
                webhook_url = slack_wh.url
        if not webhook_url:
            return Response({'error': 'Slack webhook_url is required.'}, status=status.HTTP_400_BAD_REQUEST)
        # The server must not act as an HTTP client for any URL a caller names:
        # the target is either Slack itself or a webhook the caller can already
        # see, so this endpoint reaches no further than the caller does.
        if not _is_slack_webhook(webhook_url) and not self.get_queryset().filter(url=webhook_url).exists():
            return Response(
                {'error': 'The webhook_url must be a Slack incoming webhook or a webhook you have registered.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            target = delivery_target(webhook_url)
        except ValidationError as exc:
            detail = exc.detail[0] if isinstance(exc.detail, (list, tuple)) else exc.detail
            return Response({'error': str(detail)}, status=status.HTTP_400_BAD_REQUEST)
        try:
            # As in send_webhook, the redirect target would be a second URL we
            # have not screened, so it is never followed, and the connection
            # goes only to the address the check approved.
            resp = target.post(json={'text': message}, timeout=10)
            ok = is_success_status(resp.status_code)
            return Response({
                'success': ok,
                'status_code': resp.status_code,
                'response': resp.text[:300],
            }, status=status.HTTP_200_OK if ok else status.HTTP_502_BAD_GATEWAY)
        except Exception as e:
            return Response({'success': False, 'error': str(e)}, status=status.HTTP_502_BAD_GATEWAY)

    @action(detail=False, methods=['post'], url_path='send-teams')
    def send_teams(self, request):
        """Send a Microsoft Teams message by incoming webhook URL."""
        webhook_url = request.data.get('webhook_url', '').strip()
        message = request.data.get('message', '').strip() or 'Hello from Kimz PMS!'
        if not webhook_url:
            teams_wh = self.get_queryset().filter(
                Q(is_active=True) & (
                    Q(url__icontains='office.com') | Q(url__icontains='logic.azure.com')
                )
            ).first()
            if teams_wh:
                webhook_url = teams_wh.url
        if not webhook_url:
            return Response({'error': 'Teams webhook_url is required.'}, status=status.HTTP_400_BAD_REQUEST)
        if not _is_teams_webhook(webhook_url) and not self.get_queryset().filter(url=webhook_url).exists():
            return Response(
                {'error': 'The webhook_url must be a Teams incoming webhook or a webhook you have registered.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            target = delivery_target(webhook_url)
        except ValidationError as exc:
            detail = exc.detail[0] if isinstance(exc.detail, (list, tuple)) else exc.detail
            return Response({'error': str(detail)}, status=status.HTTP_400_BAD_REQUEST)
        try:
            payload = {
                'type': 'message',
                'attachments': [
                    {
                        'contentType': 'application/vnd.microsoft.card.adaptive',
                        'contentUrl': None,
                        'content': {
                            '$schema': 'http://adaptivecards.io/schemas/adaptive-card.json',
                            'type': 'AdaptiveCard',
                            'version': '1.4',
                            'body': [
                                {'type': 'TextBlock', 'text': message, 'wrap': True},
                            ],
                        },
                    }
                ],
            }
            resp = target.post(json=payload, timeout=10)
            ok = is_success_status(resp.status_code)
            return Response({
                'success': ok,
                'status_code': resp.status_code,
                'response': resp.text[:300],
            }, status=status.HTTP_200_OK if ok else status.HTTP_502_BAD_GATEWAY)
        except Exception as e:
            return Response({'success': False, 'error': str(e)}, status=status.HTTP_502_BAD_GATEWAY)

class BackgroundJobViewSet(viewsets.ModelViewSet):
    queryset = BackgroundJob.objects.all()
    serializer_class = BackgroundJobSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        # Jobs carry parameters and results, so an admin only sees their own
        # company's queue and never another company's job payloads.
        user = self.request.user
        if user.is_superuser:
            return BackgroundJob.objects.all()
        if user_role_in(user, ['ADMIN']) and user.enterprise_id:
            return BackgroundJob.objects.filter(
                Q(created_by__enterprise_id=user.enterprise_id) | Q(created_by=user)
            ).distinct()
        return BackgroundJob.objects.filter(created_by=user)
    
    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)
    
    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        """Cancel a pending or running job"""
        job = self.get_object()
        
        if job.status in ['PENDING', 'RUNNING']:
            job.status = 'CANCELLED'
            job.completed_at = timezone.now()
            job.save()
            return Response({'message': 'Job cancelled successfully'})
        else:
            return Response(
                {'error': 'Can only cancel pending or running jobs'},
                status=status.HTTP_400_BAD_REQUEST
            )
    
    @action(detail=True, methods=['get'])
    def status(self, request, pk=None):
        """Get detailed job status"""
        job = self.get_object()
        return Response({
            'job_name': job.job_name,
            'status': job.status,
            'progress': job.progress_percentage,
            'started_at': job.started_at,
            'completed_at': job.completed_at,
            'error': job.error_message if job.status == 'FAILED' else None
        })

class AutomationTemplateViewSet(viewsets.ModelViewSet):
    queryset = AutomationTemplate.objects.all()
    serializer_class = AutomationTemplateSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        # System templates and the company's own templates are visible; another
        # company's templates are not.
        user = self.request.user
        if user.is_superuser:
            return AutomationTemplate.objects.all()
        return AutomationTemplate.objects.filter(
            Q(is_system=True)
            | Q(created_by=user)
            | Q(enterprise_id=user.enterprise_id)
        )

    def _can_manage(self, template):
        """System templates are shipped read-only; a company admin moderates
        only their own company's templates."""
        user = self.request.user
        if user.is_superuser:
            return True
        if template.is_system:
            return False
        if template.created_by_id == user.id:
            return True
        # Cross-company trust: an admin may only moderate templates that
        # belong to their own company AND were created inside it. Shared
        # (null-enterprise) templates are superuser-managed only.
        if template.enterprise_id is None or user.enterprise_id is None:
            return False
        if template.enterprise_id != user.enterprise_id:
            return False
        if template.created_by is not None and template.created_by.enterprise_id != user.enterprise_id:
            return False
        return bool(user_role_in(user, ['ADMIN']))

    def perform_update(self, serializer):
        if not self._can_manage(self.get_object()):
            raise PermissionDenied('You cannot change this automation template.')
        serializer.save()

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('You cannot delete this automation template.')
        instance.delete()
    
    def perform_create(self, serializer):
        serializer.save(
            created_by=self.request.user, enterprise=self.request.user.enterprise
        )
    
    @action(detail=True, methods=['post'])
    def use_template(self, request, pk=None):
        """Create a workflow rule from this template"""
        template = self.get_object()
        
        # Increment usage count
        template.usage_count += 1
        template.save()
        
        # Create rule from template
        config = template.config_template.copy()
        config['name'] = request.data.get('name', f"{template.name} - Instance")
        config['is_active'] = request.data.get('is_active', True)
        
        rule_serializer = WorkflowRuleSerializer(data=config, context={'request': request})
        if rule_serializer.is_valid():
            rule_serializer.save(created_by=request.user)
            return Response(rule_serializer.data, status=status.HTTP_201_CREATED)
        else:
            return Response(rule_serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=False, methods=['get'])
    def by_category(self, request):
        """Get templates grouped by category"""
        category = request.query_params.get('category')
        if category:
            templates = self.get_queryset().filter(category=category)
        else:
            templates = self.get_queryset()
        
        serializer = self.get_serializer(templates, many=True)
        return Response(serializer.data)
