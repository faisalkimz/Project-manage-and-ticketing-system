from django.core.management.base import BaseCommand

from projects.recurrence import process_due_recurring_tasks


class Command(BaseCommand):
    help = 'Create the next card for each recurring task whose next_recurrence is due.'

    def handle(self, *args, **options):
        created = process_due_recurring_tasks()
        self.stdout.write(f'Created {created} recurring task card(s).')
