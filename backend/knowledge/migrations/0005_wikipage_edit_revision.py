from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('knowledge', '0004_soft_delete_main_models'),
    ]

    operations = [
        migrations.AddField(
            model_name='wikipage',
            name='edit_revision',
            field=models.PositiveIntegerField(default=1),
        ),
    ]
