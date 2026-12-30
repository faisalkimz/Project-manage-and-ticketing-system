import django.db.models.deletion
from django.db import migrations, models
from django.utils.text import slugify


def unique_slug(Workspace, base):
    base = slugify(base) or 'workspace'
    candidate = base
    suffix = 2
    while Workspace.objects.filter(slug=candidate).exists():
        candidate = f'{base}-{suffix}'
        suffix += 1
    return candidate


def assign_existing_projects(apps, schema_editor):
    """Put every existing project in a workspace, so no project is left out."""
    Project = apps.get_model('projects', 'Project')
    Workspace = apps.get_model('users', 'Workspace')
    User = apps.get_model('users', 'User')

    for project in Project.objects.filter(workspace__isnull=True).select_related('created_by'):
        user = project.created_by
        if user is None:
            continue
        if user.enterprise_id:
            workspace = Workspace.objects.filter(
                enterprise_id=user.enterprise_id,
            ).order_by('id').first()
            if workspace is None:
                enterprise = user.enterprise
                workspace = Workspace.objects.create(
                    name=f'{enterprise.name} Workspace',
                    slug=unique_slug(Workspace, enterprise.name),
                    owner=user,
                    enterprise_id=user.enterprise_id,
                )
                workspace.members.add(
                    *User.objects.filter(enterprise_id=user.enterprise_id)
                )
        else:
            workspace = Workspace.objects.filter(
                owner_id=user.id, enterprise__isnull=True,
            ).order_by('id').first()
            if workspace is None:
                workspace = Workspace.objects.create(
                    name=f"{user.username}'s Workspace",
                    slug=unique_slug(Workspace, f"{user.username} workspace"),
                    owner=user,
                )
                workspace.members.add(user)
        Project.objects.filter(pk=project.pk).update(workspace=workspace)


def clear_workspaces(apps, schema_editor):
    Project = apps.get_model('projects', 'Project')
    Project.objects.update(workspace=None)


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0034_projectbaseline_baselinetask'),
        ('users', '0012_workspace_archive'),
    ]

    operations = [
        migrations.AddField(
            model_name='project',
            name='workspace',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='projects',
                to='users.workspace',
            ),
        ),
        migrations.RunPython(assign_existing_projects, clear_workspaces),
    ]
