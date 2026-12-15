from django.db import migrations, models


def backfill_task_keys(apps, schema_editor):
    """Give every project a key and every task a human key such as PRJ-12."""
    Project = apps.get_model('projects', 'Project')
    Task = apps.get_model('projects', 'Task')

    for project in Project.objects.order_by('id').iterator():
        if not project.key:
            base = ''.join(c for c in (project.name or '') if c.isalnum())[:4].upper() or 'PRJ'
            key = base
            count = 1
            while Project.objects.filter(key=key).exclude(pk=project.pk).exists():
                key = f'{base[:3]}{count}'
                count += 1
            project.key = key
            project.save(update_fields=['key'])

        prefix = project.key.strip().upper()
        number = 0
        for task in Task.objects.filter(project=project).order_by('id').iterator():
            number += 1
            task.key = f'{prefix}-{number}'
            task.save(update_fields=['key'])
        project.task_sequence = number
        project.save(update_fields=['task_sequence'])


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0024_put_old_task_statuses_on_the_board'),
    ]

    operations = [
        migrations.AddField(
            model_name='project',
            name='task_sequence',
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name='task',
            name='key',
            field=models.CharField(blank=True, max_length=32, null=True, unique=True),
        ),
        migrations.RunPython(backfill_task_keys, migrations.RunPython.noop),
    ]
