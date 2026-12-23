"""Queue rule events so automation runs outside the web request.

A signal only records that something happened. The scheduler command
``run_automation_jobs`` reads the queue and runs the matching rules, so a slow
rule (for example a webhook with retries) cannot slow the save that started it.

The queue has volume limits. Extra events are dropped with a log line instead
of growing without bound.
"""
import logging

from django.conf import settings
from django.utils import timezone

logger = logging.getLogger('automation')


def _limit(name, default):
    try:
        return max(1, int(getattr(settings, name, default)))
    except (TypeError, ValueError):
        return default


def enqueue_rule_event(obj, trigger_type):
    """Record one rule event for ``obj``. Returns the new job, or None.

    No job is created when no active rule matches the event, when the same
    event is already waiting, or when a queue limit is reached.
    """
    if obj is None or getattr(obj, 'pk', None) is None:
        return None
    from django.contrib.contenttypes.models import ContentType

    from .models import AutomationJob, WorkflowRule
    from .utils import is_executing_actions, object_enterprise_id

    # A save made by a rule action must not queue another round of rules.
    if is_executing_actions():
        return None

    content_type = ContentType.objects.get_for_model(obj)
    company_id = object_enterprise_id(obj)
    if not WorkflowRule.objects.filter(
        is_active=True,
        trigger_type=trigger_type,
        target_content_type=content_type,
        created_by__enterprise_id=company_id,
    ).exists():
        return None

    # The same event is already waiting: one run will see the latest state.
    if AutomationJob.objects.filter(
        status=AutomationJob.Status.PENDING,
        target_content_type=content_type,
        target_object_id=obj.pk,
        trigger_type=trigger_type,
    ).exists():
        return None

    pending = AutomationJob.objects.filter(status=AutomationJob.Status.PENDING)
    queue_limit = _limit('AUTOMATION_QUEUE_LIMIT', 1000)
    if pending.count() >= queue_limit:
        logger.warning(
            'Automation queue limit reached (%s); dropped %s for %s %s',
            queue_limit, trigger_type, content_type.model, obj.pk,
        )
        return None

    company_limit = _limit('AUTOMATION_COMPANY_QUEUE_LIMIT', 200)
    if pending.filter(enterprise_id=company_id).count() >= company_limit:
        logger.warning(
            'Automation queue limit for company %s reached (%s); dropped %s for %s %s',
            company_id, company_limit, trigger_type, content_type.model, obj.pk,
        )
        return None

    return AutomationJob.objects.create(
        target_content_type=content_type,
        target_object_id=obj.pk,
        trigger_type=trigger_type,
        enterprise_id=company_id,
    )


def fire_automation_trigger(obj, trigger_type):
    """Queue a rule event without ever failing the caller's save or request."""
    if obj is None or getattr(obj, 'pk', None) is None:
        return None
    try:
        return enqueue_rule_event(obj, trigger_type)
    except Exception:
        logger.exception(
            'Automation trigger error (%s %s %s)',
            trigger_type, obj.__class__.__name__, obj.pk,
        )
        return None


def _finish(job, status, note):
    job.status = status
    job.note = note[:1000]
    job.processed_at = timezone.now()
    job.save(update_fields=['status', 'note', 'processed_at'])


def process_pending_jobs(limit=100):
    """Run waiting rule events. Returns counts of done, skipped and failed."""
    from .models import AutomationJob
    from .utils import evaluate_rules_for_object, object_enterprise_id

    batch = _limit('AUTOMATION_JOB_BATCH', limit)
    summary = {'processed': 0, 'skipped': 0, 'failed': 0}
    job_ids = list(
        AutomationJob.objects.filter(status=AutomationJob.Status.PENDING)
        .order_by('created_at', 'id')
        .values_list('id', flat=True)[:batch]
    )
    for job_id in job_ids:
        # Claim the job, so two workers do not run the same event twice.
        claimed = AutomationJob.objects.filter(
            pk=job_id, status=AutomationJob.Status.PENDING,
        ).update(status=AutomationJob.Status.RUNNING)
        if not claimed:
            continue
        job = AutomationJob.objects.select_related('target_content_type').get(pk=job_id)
        try:
            model = job.target_content_type.model_class()
            obj = (
                model.objects.filter(pk=job.target_object_id).first()
                if model is not None else None
            )
            if obj is None:
                _finish(job, AutomationJob.Status.SKIPPED, 'The item no longer exists.')
                summary['skipped'] += 1
                continue
            # A job only runs on the company recorded when it was queued.
            if object_enterprise_id(obj) != job.enterprise_id:
                _finish(
                    job, AutomationJob.Status.SKIPPED,
                    'The item is no longer in the same company.',
                )
                summary['skipped'] += 1
                continue
            executions = evaluate_rules_for_object(obj, job.trigger_type)
            _finish(
                job, AutomationJob.Status.DONE,
                f'{len(executions)} rule run(s) checked.',
            )
            summary['processed'] += 1
        except Exception as exc:
            logger.exception('Automation job %s failed', job.pk)
            _finish(job, AutomationJob.Status.FAILED, str(exc))
            summary['failed'] += 1
    return summary
