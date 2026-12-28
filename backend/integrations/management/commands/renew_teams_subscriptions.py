from django.core.management.base import BaseCommand

from integrations.teams_sync import renew_due_subscriptions


class Command(BaseCommand):
    help = 'Create or renew Microsoft Teams Graph change-notification subscriptions that are due.'

    def handle(self, *args, **options):
        result = renew_due_subscriptions()
        self.stdout.write(
            f"Teams subscriptions: {result['created']} created, "
            f"{result['renewed']} renewed, {result['removed']} removed, "
            f"{result['failed']} failed."
        )
