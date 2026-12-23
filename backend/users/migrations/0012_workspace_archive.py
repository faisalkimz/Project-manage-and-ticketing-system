from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('users', '0011_apitoken'),
    ]

    operations = [
        migrations.AddField(
            model_name='workspace',
            name='is_archived',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='workspace',
            name='archived_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
