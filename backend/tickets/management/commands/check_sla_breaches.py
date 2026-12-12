"""Mark tickets that passed their SLA due date and warn the assignee.

The app used to set this flag only when someone listed the tickets, so a
breach could pass unseen. This command finds the breach without a visitor.
"""
from django.core.management.base import BaseCommand
from django.utils import timezone

from notifications.utils import create_notification
from tickets.models import Ticket


class Command(BaseCommand):
    help = 'Mark overdue tickets as SLA breached and email the assignee.'

    def handle(self, *args, **options):
        overdue = list(
            Ticket.objects.filter(
                sla_breached=False,
                sla_due_date__lt=timezone.now(),
            )
            .exclude(status__in=[Ticket.Status.RESOLVED, Ticket.Status.CLOSED])
            .select_related('assigned_to', 'escalated_to')
        )

        # One update for all rows. A full save() per ticket would write every
        # column from a stale copy and could overwrite a concurrent edit.
        Ticket.objects.filter(pk__in=[ticket.pk for ticket in overdue]).update(
            sla_breached=True, updated_at=timezone.now(),
        )

        warned = 0
        for ticket in overdue:
            # Warn the person who must act. A ticket with no assignee and no
            # known escalation contact has nobody to mail.
            recipient = ticket.assigned_to or ticket.escalated_to
            if recipient is None:
                continue
            create_notification(
                recipient=recipient,
                event='SLA_BREACH',
                title=f'SLA breached: {ticket.ticket_number}',
                body=(
                    f'Ticket {ticket.ticket_number} passed its SLA due date.\n\n'
                    f'{ticket.title}\n'
                    f'Priority: {ticket.priority}\n'
                    f'Status: {ticket.status}\n'
                ),
                related_object=ticket,
            )
            warned += 1

        self.stdout.write(self.style.SUCCESS(
            f'Marked {len(overdue)} ticket(s) as breached and warned {warned} assignee(s).'
        ))
