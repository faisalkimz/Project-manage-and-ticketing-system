from django.db import migrations

BUILT_IN_STATUSES = ('TODO', 'IN_PROGRESS', 'REVIEW', 'DONE')


def put_old_statuses_on_the_board(apps, schema_editor):
    """Name a board column on every card, so no card hides from its board.

    A card stores its column name. A card with an old value, such as ``todo``
    or the name of a deleted column, matches no column and would not show.
    This step moves each such card to the column it belongs to.
    """
    Project = apps.get_model('projects', 'Project')
    ProjectStatus = apps.get_model('projects', 'ProjectStatus')
    Task = apps.get_model('projects', 'Task')

    for project in Project.objects.all().iterator():
        columns = list(
            ProjectStatus.objects.filter(project=project)
            .order_by('order', 'id')
            .values_list('name', 'category')
        )

        if not columns:
            # Built-in board: keep the four built-in values, in upper case.
            for task in Task.objects.filter(project=project).iterator():
                if task.status in BUILT_IN_STATUSES:
                    continue
                value = (task.status or '').strip().upper()
                task.status = value if value in BUILT_IN_STATUSES else 'TODO'
                task.save(update_fields=['status'])
            continue

        names = {name for name, _ in columns}
        names_by_lower = {name.lower(): name for name, _ in columns}
        names_by_category = {}
        for name, category in columns:
            names_by_category.setdefault(category, name)
        fallback = columns[0][0]

        for task in Task.objects.filter(project=project).iterator():
            if task.status in names:
                continue
            old = (task.status or '').strip()
            task.status = (
                names_by_lower.get(old.lower())
                or names_by_category.get(old)
                or fallback
            )
            task.save(update_fields=['status'])


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0023_projectmember'),
    ]

    operations = [
        migrations.RunPython(
            put_old_statuses_on_the_board, migrations.RunPython.noop
        ),
    ]
