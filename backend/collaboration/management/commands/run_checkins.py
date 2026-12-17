import logging

from django.core.management.base import BaseCommand

from collaboration.checkins import generate_check_ins
from collaboration.models import CheckInSchedule

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = 'Create pending check-ins for all active check-in schedules.'

    def handle(self, *args, **options):
        total = 0
        schedules = CheckInSchedule.objects.filter(is_active=True).select_related(
            'project', 'created_by'
        )
        for schedule in schedules:
            try:
                created = generate_check_ins(schedule)
            except Exception:
                logger.exception('Check-in schedule %s failed', schedule.pk)
                self.stderr.write(f'Check-in schedule {schedule.pk} failed. See the log.')
                continue
            total += len(created)
        self.stdout.write(f'Created {total} check-in(s).')
