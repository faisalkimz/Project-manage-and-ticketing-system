from django.core.management.base import BaseCommand
from django.utils import timezone
from datetime import timedelta
from notifications.mail_queue import enqueue
from users.models import User
from collaboration.models import Notification


class Command(BaseCommand):
    help = (
        'Queue daily digest emails of unread notifications to users who enabled '
        'digest_enabled. send_queued_mail delivers them.'
    )

    def handle(self, *args, **options):
        since = timezone.now() - timedelta(hours=24)
        users = User.objects.filter(is_active=True, digest_enabled=True)
        queued_count = 0
        for user in users:
            if not user.email:
                continue
            notifs = Notification.objects.filter(user=user, is_read=False, created_at__gte=since)
            if not notifs.exists():
                continue
            lines = [f"- {n.verb}: {n.description or ''}".strip() for n in notifs[:20]]
            body = (
                f"Hi {user.first_name or user.username},\n\n"
                f"Here is your Kimz-PMS daily digest ({notifs.count()} unread notifications):\n\n"
                + "\n".join(lines)
                + "\n\nLog in to view all updates."
            )
            enqueue(
                user.email,
                f"Kimz-PMS Daily Digest ({notifs.count()} unread)",
                body,
            )
            queued_count += 1
        self.stdout.write(self.style.SUCCESS(f"Queued {queued_count} digest email(s)."))
