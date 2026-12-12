from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0021_enterprise_taxonomy_scoping'),
    ]

    operations = [
        migrations.AddField(
            model_name='projectstatus',
            name='category',
            field=models.CharField(
                choices=[
                    ('TODO', 'To Do'),
                    ('IN_PROGRESS', 'In Progress'),
                    ('REVIEW', 'Review'),
                    ('DONE', 'Done'),
                ],
                default='TODO',
                max_length=20,
            ),
        ),
        migrations.AlterField(
            model_name='task',
            name='status',
            field=models.CharField(
                choices=[
                    ('TODO', 'To Do'),
                    ('IN_PROGRESS', 'In Progress'),
                    ('REVIEW', 'Review'),
                    ('DONE', 'Done'),
                ],
                default='TODO',
                max_length=50,
            ),
        ),
    ]
