from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('knowledge', '0005_wikipage_edit_revision'),
    ]

    operations = [
        migrations.AddField(
            model_name='document',
            name='version_note',
            field=models.CharField(blank=True, max_length=255),
        ),
    ]
