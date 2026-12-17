"""
Django signal handlers that wire WorkflowRules to real events on Task and Ticket.

Supported trigger types:
  - CREATED            — a Task or Ticket is newly created
  - UPDATED            — any later save
  - STATUS_CHANGE      — .status has a new value
  - ASSIGNMENT         — the single assignee changes, or the assignee list changes
  - COMMENT_ADDED      — a comment is added to a Task or Ticket
  - PRIORITY_CHANGE    — .priority has a new value
  - DUE_DATE_CHANGED   — .due_date (or .sla_due_date) has a new value
  - DUE_DATE_APPROACHING — run by the ``run_due_date_automations`` command

The heavy lifting (condition evaluation + action dispatch) lives in utils.py
(evaluate_rules_for_object → execute_workflow_rule → execute_action).
Signals here are intentionally thin: capture old state, detect the trigger
type, delegate to utils.
"""
from django.db.models.signals import m2m_changed, pre_save, post_save
from django.dispatch import receiver

TASK_LIKE = ('Task', 'Ticket')


# ---------------------------------------------------------------------------
# pre_save: snapshot old field values before the write happens
# ---------------------------------------------------------------------------

@receiver(pre_save)
def _capture_old_values(sender, instance, **kwargs):
    """Stash pre-save field values on the instance for change detection."""
    if sender.__name__ not in TASK_LIKE or not instance.pk:
        return
    try:
        old = sender.objects.get(pk=instance.pk)
        instance._pre_save_status = old.status
        instance._pre_save_assigned = getattr(old, 'assigned_to_id', None)
        instance._pre_save_priority = getattr(old, 'priority', None)
        if hasattr(old, 'due_date'):
            due_field = 'due_date'
        elif hasattr(old, 'sla_due_date'):
            due_field = 'sla_due_date'
        else:
            due_field = None
        instance._pre_save_due_field = due_field
        instance._pre_save_due = getattr(old, due_field, None) if due_field else None
    except sender.DoesNotExist:
        instance._pre_save_status = None
        instance._pre_save_assigned = None
        instance._pre_save_priority = None
        instance._pre_save_due_field = None
        instance._pre_save_due = None


# ---------------------------------------------------------------------------
# Shared helper: run the matching rules without breaking the save
# ---------------------------------------------------------------------------

def _evaluate(obj, trigger_type):
    """Evaluate rules for ``obj``. An automation error never fails the save."""
    if obj is None:
        return
    try:
        from .utils import evaluate_rules_for_object, is_executing_actions

        # A save made by a rule action must not start another round of rules.
        if is_executing_actions():
            return
        evaluate_rules_for_object(obj, trigger_type)
    except Exception as exc:
        import logging
        logging.getLogger('automation').warning(
            'Automation signal error (trigger=%s pk=%s): %s',
            trigger_type, getattr(obj, 'pk', None), exc
        )


# ---------------------------------------------------------------------------
# post_save: evaluate rules after the write has succeeded
# ---------------------------------------------------------------------------

@receiver(post_save)
def _trigger_automation_rules(sender, instance, created, **kwargs):
    """Evaluate the rules that apply to this save."""
    name = sender.__name__

    # A comment fires the rules of the task or ticket it belongs to.
    if name == 'Comment':
        if created:
            _evaluate(instance.content_object, 'COMMENT_ADDED')
        return

    if name not in TASK_LIKE:
        return

    if created:
        _evaluate(instance, 'CREATED')
        # A task created with an assignee already is also an assignment.
        if getattr(instance, 'assigned_to_id', None):
            _evaluate(instance, 'ASSIGNMENT')
        return

    _evaluate(instance, 'UPDATED')

    old_status = getattr(instance, '_pre_save_status', None)
    if old_status is not None and old_status != instance.status:
        _evaluate(instance, 'STATUS_CHANGE')

    old_assigned = getattr(instance, '_pre_save_assigned', None)
    if old_assigned != getattr(instance, 'assigned_to_id', None):
        _evaluate(instance, 'ASSIGNMENT')

    old_priority = getattr(instance, '_pre_save_priority', None)
    if old_priority != getattr(instance, 'priority', old_priority):
        _evaluate(instance, 'PRIORITY_CHANGE')

    due_field = getattr(instance, '_pre_save_due_field', None)
    if due_field is not None:
        old_due = getattr(instance, '_pre_save_due', None)
        if old_due != getattr(instance, due_field, old_due):
            _evaluate(instance, 'DUE_DATE_CHANGED')


# ---------------------------------------------------------------------------
# M2M: the second assignee list on a task
# ---------------------------------------------------------------------------

@receiver(m2m_changed)
def _trigger_assignment_on_assignees(sender, instance, action, reverse, **kwargs):
    """The assignee list is ManyToMany, so it needs its own signal."""
    if reverse or action not in ('post_add', 'post_remove', 'post_clear'):
        return
    if instance.__class__.__name__ != 'Task':
        return
    _evaluate(instance, 'ASSIGNMENT')
