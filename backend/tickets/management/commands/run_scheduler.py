"""Run the small recurring jobs in one long-lived process.

The project has no worker, so this loop calls the management commands on a
timer. Use Windows Task Scheduler to start it at login. The ``--once`` flag
runs both jobs one time, which suits an external scheduler.
"""
import logging
import time
from datetime import timedelta

from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.utils import timezone

logger = logging.getLogger(__name__)

SLA_EVERY = timedelta(minutes=15)
PRUNE_EVERY = timedelta(days=1)
MAIL_EVERY = timedelta(minutes=1)
PUSH_EVERY = timedelta(minutes=1)
DUE_EVERY = timedelta(minutes=15)
REPORTS_EVERY = timedelta(minutes=15)
CHECKINS_EVERY = timedelta(minutes=15)
AUTOMATION_EVERY = timedelta(seconds=30)
SCHEDULED_RULES_EVERY = timedelta(minutes=1)
RECURRING_EVERY = timedelta(minutes=15)
TEAMS_EVERY = timedelta(minutes=5)
DIGEST_EVERY = timedelta(days=1)


class Command(BaseCommand):
    help = (
        'Run check_sla_breaches every 15 minutes, send_queued_mail and '
        'send_queued_push every minute, '
        'run_automation_jobs every 30 seconds, run_scheduled_automations every '
        'minute, run_due_date_automations and '
        'run_overdue_automations every 15 minutes, run_recurring_tasks every 15 '
        'minutes, renew_teams_subscriptions every 5 minutes, send_scheduled_reports '
        'and run_checkins every 15 minutes, send_digest_emails and '
        'prune_inbound_emails daily.'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--once', action='store_true',
            help='Run both jobs one time and exit.',
        )

    def run_job(self, name):
        """Run one job. A failure is logged and must not stop the loop."""
        try:
            call_command(name)
        except Exception:
            logger.exception('Scheduler job %s failed', name)
            self.stderr.write(self.style.ERROR(f'Job {name} failed. See the log.'))

    def handle(self, *args, **options):
        if options['once']:
            self.run_job('check_sla_breaches')
            self.run_job('prune_inbound_emails')
            self.run_job('send_queued_mail')
            self.run_job('send_queued_push')
            self.run_job('send_digest_emails')
            self.run_job('run_due_date_automations')
            self.run_job('run_overdue_automations')
            self.run_job('send_scheduled_reports')
            self.run_job('run_checkins')
            self.run_job('run_automation_jobs')
            self.run_job('run_scheduled_automations')
            self.run_job('run_recurring_tasks')
            self.run_job('renew_teams_subscriptions')
            return

        next_sla = timezone.now()
        next_prune = timezone.now()
        next_mail = timezone.now()
        next_push = timezone.now()
        next_due = timezone.now()
        next_reports = timezone.now()
        next_checkins = timezone.now()
        next_automation = timezone.now()
        next_scheduled_rules = timezone.now()
        next_recurring = timezone.now()
        next_teams = timezone.now()
        next_digest = timezone.now()
        try:
            while True:
                now = timezone.now()
                # Move the clock on even after a failure, so a broken job is
                # not retried every 30 seconds.
                if now >= next_sla:
                    self.run_job('check_sla_breaches')
                    next_sla = now + SLA_EVERY
                if now >= next_prune:
                    self.run_job('prune_inbound_emails')
                    next_prune = now + PRUNE_EVERY
                if now >= next_mail:
                    self.run_job('send_queued_mail')
                    next_mail = now + MAIL_EVERY
                if now >= next_push:
                    self.run_job('send_queued_push')
                    next_push = now + PUSH_EVERY
                if now >= next_digest:
                    self.run_job('send_digest_emails')
                    next_digest = now + DIGEST_EVERY
                if now >= next_due:
                    self.run_job('run_due_date_automations')
                    self.run_job('run_overdue_automations')
                    next_due = now + DUE_EVERY
                if now >= next_reports:
                    self.run_job('send_scheduled_reports')
                    next_reports = now + REPORTS_EVERY
                if now >= next_checkins:
                    self.run_job('run_checkins')
                    next_checkins = now + CHECKINS_EVERY
                if now >= next_automation:
                    self.run_job('run_automation_jobs')
                    next_automation = now + AUTOMATION_EVERY
                if now >= next_scheduled_rules:
                    self.run_job('run_scheduled_automations')
                    next_scheduled_rules = now + SCHEDULED_RULES_EVERY
                if now >= next_recurring:
                    self.run_job('run_recurring_tasks')
                    next_recurring = now + RECURRING_EVERY
                if now >= next_teams:
                    self.run_job('renew_teams_subscriptions')
                    next_teams = now + TEAMS_EVERY
                time.sleep(30)
        except KeyboardInterrupt:
            self.stdout.write('Scheduler stopped.')
