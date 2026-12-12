from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('projects', '0022_projectstatus_category_task_status_length'),
    ]

    operations = [
        migrations.CreateModel(
            name='ProjectMember',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('role', models.CharField(
                    choices=[
                        ('VIEWER', 'Viewer'),
                        ('MEMBER', 'Member'),
                        ('MANAGER', 'Manager'),
                        ('ADMIN', 'Admin'),
                    ],
                    default='MEMBER',
                    max_length=20,
                )),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('project', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='member_roles',
                    to='projects.project',
                )),
                ('user', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='project_roles',
                    to=settings.AUTH_USER_MODEL,
                )),
            ],
            options={
                'unique_together': {('project', 'user')},
            },
        ),
    ]
