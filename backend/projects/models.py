from django.db import models
from django.conf import settings
from django.utils import timezone

from core_api.soft_delete import SoftDeleteModel


class LiveManager(models.Manager):
    """Hide soft-deleted rows from normal queries."""

    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)

class ProjectCategory(models.Model):
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    color = models.CharField(max_length=7, default='#6366F1')
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='project_categories',
    )

    def __str__(self):
        return self.name

    class Meta:
        verbose_name_plural = "Project Categories"

class ProjectFolder(models.Model):
    """A named folder that groups projects inside one workspace.

    A folder can hold other folders, so a workspace can show a folder tree.
    Projects keep their own visibility rules; a folder only groups them.
    """
    name = models.CharField(max_length=120)
    parent = models.ForeignKey(
        'self', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='children',
    )
    workspace = models.ForeignKey(
        'users.Workspace', on_delete=models.CASCADE, null=True, blank=True,
        related_name='project_folders',
    )
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='project_folders',
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='project_folders',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name', 'id']

    def __str__(self):
        return self.name

class Portfolio(models.Model):
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='portfolios')
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

class Program(models.Model):
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    portfolio = models.ForeignKey(Portfolio, on_delete=models.CASCADE, related_name='programs', null=True, blank=True)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='programs')
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

class Project(models.Model):
    class Status(models.TextChoices):
        PLANNING = 'PLANNING', 'Planning'
        ACTIVE = 'ACTIVE', 'Active'
        ON_HOLD = 'ON_HOLD', 'On Hold'
        COMPLETED = 'COMPLETED', 'Completed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    class Visibility(models.TextChoices):
        PRIVATE = 'PRIVATE', 'Private'
        PUBLIC = 'PUBLIC', 'Public'
        TEAM_ONLY = 'TEAM_ONLY', 'Team Only'

    class Health(models.TextChoices):
        HEALTHY = 'HEALTHY', 'Healthy'
        AT_RISK = 'AT_RISK', 'At Risk'
        OFF_TRACK = 'OFF_TRACK', 'Off Track'

    name = models.CharField(max_length=255)
    key = models.CharField(max_length=10, unique=True, blank=True, null=True)
    task_sequence = models.PositiveIntegerField(default=0)
    description = models.TextField(blank=True)
    start_date = models.DateField(default=timezone.now) # Django handles datetime -> date conversion
    end_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PLANNING)
    visibility = models.CharField(max_length=20, choices=Visibility.choices, default=Visibility.TEAM_ONLY)
    health_status = models.CharField(max_length=20, choices=Health.choices, default=Health.HEALTHY)
    
    background_color = models.CharField(max_length=20, default='#0079BF')
    budget = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    budget_currency = models.CharField(max_length=3, default='USD')
    hourly_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    actual_cost = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    is_template = models.BooleanField(default=False)
    is_archived = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='deleted_projects',
    )
    
    # Ownership & Hierarchies
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='created_projects')
    members = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name='projects', blank=True)
    watchers = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name='watched_projects', blank=True)
    team = models.ForeignKey('users.Team', on_delete=models.SET_NULL, null=True, blank=True, related_name='projects')
    workspace = models.ForeignKey(
        'users.Workspace', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='projects',
    )
    
    parent_project = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='subprojects')
    category = models.ForeignKey(ProjectCategory, on_delete=models.SET_NULL, null=True, blank=True, related_name='projects')
    folder = models.ForeignKey(ProjectFolder, on_delete=models.SET_NULL, null=True, blank=True, related_name='projects')
    program = models.ForeignKey(Program, on_delete=models.SET_NULL, null=True, blank=True, related_name='projects')
    portfolio = models.ForeignKey(Portfolio, on_delete=models.SET_NULL, null=True, blank=True, related_name='projects')
    
    dependencies = models.ManyToManyField('self', symmetrical=False, blank=True, related_name='dependent_projects')
    starred_by = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name='starred_projects', blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = LiveManager()
    all_objects = models.Manager()

    def save(self, *args, **kwargs):
        if not self.key:
            self.key = next_project_key(self.name, exclude_pk=self.pk)
        super().save(*args, **kwargs)

    def time_cost(self):
        """Cost of billable time entries, using the entry rate or project rate."""
        from decimal import Decimal

        total = Decimal('0')
        entries = self.time_entries.filter(is_billable=True).exclude(
            approval_status='REJECTED',
        )
        for entry in entries:
            rate = entry.hourly_rate if entry.hourly_rate is not None else self.hourly_rate
            if rate is None:
                continue
            total += Decimal(entry.duration_minutes or 0) / Decimal(60) * rate
        return total.quantize(Decimal('0.01'))

    def total_actual_cost(self):
        """Actual cost: billable time cost plus any other entered cost."""
        from decimal import Decimal

        other = self.actual_cost or Decimal('0')
        return (self.time_cost() + other).quantize(Decimal('0.01'))

    def __str__(self):
        return self.name


class RetiredProjectKey(models.Model):
    """A project key that belonged to a deleted project.

    Task keys start with the key of their project. If a new project gets the
    key of a deleted project, its tasks get task keys that were used before,
    such as OLD-1. An old link would then open a different task. So a deleted
    project key stays reserved.
    """
    key = models.CharField(max_length=10, unique=True)
    retired_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.key


def project_key_is_free(key, exclude_pk=None):
    key = (key or '').strip()
    if not key:
        return False
    qs = Project.all_objects.filter(key__iexact=key)
    if exclude_pk:
        qs = qs.exclude(pk=exclude_pk)
    if qs.exists():
        return False
    return not RetiredProjectKey.objects.filter(key=key.upper()).exists()


def next_project_key(name, exclude_pk=None):
    """Return a project key that no live or deleted project has used."""
    base = ''.join(c for c in (name or '') if c.isalnum())[:4].upper() or 'PRJ'
    key = base
    count = 1
    while not project_key_is_free(key, exclude_pk=exclude_pk):
        key = f'{base[:3]}{count}'
        count += 1
    return key

class ProjectRisk(SoftDeleteModel):
    """One stored risk in a project's risk register."""
    class Status(models.TextChoices):
        OPEN = 'OPEN', 'Open'
        MITIGATING = 'MITIGATING', 'Mitigating'
        ACCEPTED = 'ACCEPTED', 'Accepted'
        CLOSED = 'CLOSED', 'Closed'

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='risks')
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    probability = models.PositiveSmallIntegerField(default=3)
    impact = models.PositiveSmallIntegerField(default=3)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='owned_risks',
    )
    mitigation_plan = models.TextField(blank=True)
    due_date = models.DateField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='created_risks',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def score(self):
        return self.probability * self.impact

    def __str__(self):
        return f"{self.project.name} - {self.title}"


class ProjectGoal(SoftDeleteModel):
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='goals')
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    target_date = models.DateField(null=True, blank=True)
    is_achieved = models.BooleanField(default=False)

    def __str__(self):
        return f"{self.project.name} - {self.title}"

class Tag(models.Model):
    name = models.CharField(max_length=50)
    color = models.CharField(max_length=7, default='#6366F1') # Hex color
    enterprise = models.ForeignKey(
        'users.Enterprise', on_delete=models.CASCADE, null=True, blank=True,
        related_name='tags',
    )

    def __str__(self):
        return self.name

class Milestone(SoftDeleteModel):
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='milestones')
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    due_date = models.DateField()
    is_completed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.project.name} - {self.name}"

class Deliverable(SoftDeleteModel):
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='deliverables')
    milestone = models.ForeignKey(Milestone, on_delete=models.SET_NULL, null=True, blank=True, related_name='deliverables')
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    due_date = models.DateField(null=True, blank=True)
    is_completed = models.BooleanField(default=False)

    def __str__(self):
        return self.name

class ProjectMember(models.Model):
    """The role one person holds inside one project.

    A person on ``Project.members`` with no row here is a MEMBER, which keeps
    the older membership data working.
    """
    class Role(models.TextChoices):
        VIEWER = 'VIEWER', 'Viewer'
        MEMBER = 'MEMBER', 'Member'
        MANAGER = 'MANAGER', 'Manager'
        ADMIN = 'ADMIN', 'Admin'

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='member_roles')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='project_roles')
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.MEMBER)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ['project', 'user']

    def __str__(self):
        return f"{self.project.name} - {self.user.username} ({self.role})"


class ProjectStatus(models.Model):
    """A status column a project defines for its own tasks.

    ``category`` says what the column means to reports: a task in a DONE
    column counts as finished, even when the column has its own name.
    """
    class Category(models.TextChoices):
        TODO = 'TODO', 'To Do'
        IN_PROGRESS = 'IN_PROGRESS', 'In Progress'
        REVIEW = 'REVIEW', 'Review'
        DONE = 'DONE', 'Done'

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='custom_statuses')
    name = models.CharField(max_length=50)
    color = models.CharField(max_length=20, default='#DFE1E6')
    order = models.IntegerField(default=0)
    category = models.CharField(
        max_length=20, choices=Category.choices, default=Category.TODO,
    )
    
    class Meta:
        ordering = ['order']
        unique_together = ['project', 'name']

    def __str__(self):
        return f"{self.project.name} - {self.name}"

class Sprint(SoftDeleteModel):
    class Status(models.TextChoices):
        PLANNED = 'PLANNED', 'Planned'
        ACTIVE = 'ACTIVE', 'Active'
        COMPLETED = 'COMPLETED', 'Completed'

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='sprints')
    name = models.CharField(max_length=100)
    goal = models.TextField(blank=True)
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PLANNED)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.project.name} - {self.name}"

class ProjectPhase(SoftDeleteModel):
    """One stage of a project plan, such as Discovery or Delivery."""
    class Status(models.TextChoices):
        PLANNED = 'PLANNED', 'Planned'
        ACTIVE = 'ACTIVE', 'Active'
        COMPLETED = 'COMPLETED', 'Completed'

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='phases')
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PLANNED,
    )
    order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self):
        return f"{self.project.name} - {self.name}"

class Task(models.Model):
    class Priority(models.TextChoices):
        LOW = 'LOW', 'Low'
        MEDIUM = 'MEDIUM', 'Medium'
        HIGH = 'HIGH', 'High'
        CRITICAL = 'CRITICAL', 'Critical'

    class Status(models.TextChoices):
        TODO = 'TODO', 'To Do'
        IN_PROGRESS = 'IN_PROGRESS', 'In Progress'
        REVIEW = 'REVIEW', 'Review'
        DONE = 'DONE', 'Done'

    class IssueType(models.TextChoices):
        EPIC = 'EPIC', 'Epic'
        STORY = 'STORY', 'User Story'
        TASK = 'TASK', 'Task'
        BUG = 'BUG', 'Bug'
        FEATURE = 'FEATURE', 'Feature Request'

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='tasks')
    key = models.CharField(max_length=32, unique=True, null=True, blank=True)
    issue_type = models.CharField(max_length=20, choices=IssueType.choices, default=IssueType.TASK)
    story_points = models.IntegerField(default=0, blank=True)
    estimated_hours = models.DecimalField(max_digits=6, decimal_places=2, default=0.0, blank=True, null=True)
    
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    assigned_to = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='assigned_tasks')
    assignees = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name='multi_assigned_tasks', blank=True)
    watchers = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name='watched_tasks', blank=True)
    priority = models.CharField(max_length=20, choices=Priority.choices, default=Priority.MEDIUM)
    # Holds one of Status, or the name of a ProjectStatus of this task's
    # project. max_length matches ProjectStatus.name.
    status = models.CharField(max_length=50, choices=Status.choices, default=Status.TODO)
    start_date = models.DateTimeField(null=True, blank=True)
    due_date = models.DateTimeField(null=True, blank=True)
    tags = models.ManyToManyField(Tag, blank=True, related_name='tasks')
    dependencies = models.ManyToManyField('self', symmetrical=False, blank=True, related_name='dependents')
    parent_task = models.ForeignKey('self', on_delete=models.CASCADE, null=True, blank=True, related_name='subtasks')
    milestone = models.ForeignKey(Milestone, on_delete=models.SET_NULL, null=True, blank=True, related_name='tasks')
    sprint = models.ForeignKey(Sprint, on_delete=models.SET_NULL, null=True, blank=True, related_name='tasks')
    phase = models.ForeignKey(ProjectPhase, on_delete=models.SET_NULL, null=True, blank=True, related_name='tasks')
    is_archived = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='deleted_tasks',
    )
    custom_fields = models.JSONField(default=dict, blank=True)
    
    # Recurrence fields
    is_recurring = models.BooleanField(default=False)
    recurrence_rule = models.CharField(max_length=100, blank=True, null=True) # e.g., 'DAILY', 'WEEKLY', 'MONTHLY'
    # Due date of the next card in the series. The scheduler creates it when
    # this date arrives. It is computed from recurrence_rule and due_date.
    next_recurrence = models.DateTimeField(null=True, blank=True, db_index=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = LiveManager()
    all_objects = models.Manager()

    def save(self, *args, **kwargs):
        if not self.key:
            self.key = allocate_task_key(self.project)
        from .recurrence import apply_schedule
        apply_schedule(self)
        super().save(*args, **kwargs)

    @property
    def status_category(self):
        """The report category of the current status.

        A custom status takes the category its project gave it. A built-in
        status is its own category.
        """
        if self.status in self.Status.values:
            return self.status
        if self.project_id:
            category = self.project.custom_statuses.filter(
                name=self.status
            ).values_list('category', flat=True).first()
            if category:
                return category
        return self.Status.TODO

    @property
    def is_blocked(self):
        """True when at least one dependency is not in a done status.

        A dependency in a custom column marked as done counts as finished.
        """
        for dep in self.dependencies.all():
            if dep.status == self.Status.DONE:
                continue
            done_names = {
                status.name
                for status in dep.project.custom_statuses.all()
                if status.category == ProjectStatus.Category.DONE
            }
            if dep.status not in done_names:
                return True
        return False

    def __str__(self):
        return self.title


class ProjectBaseline(models.Model):
    """A saved schedule snapshot for one project."""
    project = models.ForeignKey(
        Project, on_delete=models.CASCADE, related_name='baselines',
    )
    name = models.CharField(max_length=255)
    note = models.TextField(blank=True)
    project_start_date = models.DateField(null=True, blank=True)
    project_end_date = models.DateField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name='created_baselines',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'{self.project.name} - {self.name}'


class BaselineTask(models.Model):
    """One task row saved inside a project baseline."""
    baseline = models.ForeignKey(
        ProjectBaseline, on_delete=models.CASCADE, related_name='tasks',
    )
    task = models.ForeignKey(
        Task, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='baseline_entries',
    )
    task_key = models.CharField(max_length=32, blank=True)
    title = models.CharField(max_length=255)
    start_date = models.DateTimeField(null=True, blank=True)
    due_date = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=50, blank=True)
    estimated_hours = models.DecimalField(
        max_digits=6, decimal_places=2, null=True, blank=True,
    )

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f'{self.baseline.name} - {self.title}'


class ApprovalRequest(models.Model):
    """A request to approve a project or one of its tasks."""

    class Kind(models.TextChoices):
        PROJECT = 'PROJECT', 'Project'
        TASK = 'TASK', 'Task'

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'
        CANCELLED = 'CANCELLED', 'Cancelled'

    project = models.ForeignKey(
        Project, on_delete=models.CASCADE, related_name='approval_requests',
    )
    task = models.ForeignKey(
        Task, on_delete=models.CASCADE, null=True, blank=True,
        related_name='approval_requests',
    )
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.PROJECT)
    title = models.CharField(max_length=255)
    note = models.TextField(blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING,
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name='requested_approvals',
    )
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='decided_approvals',
    )
    decision_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.project.name} - {self.title} ({self.status})'

class TaskChecklistItem(models.Model):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='checklist_items')
    text = models.CharField(max_length=255)
    is_completed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f"{self.task.title} - {self.text}"

class Release(SoftDeleteModel):
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='releases')
    name = models.CharField(max_length=100)
    version = models.CharField(max_length=20, blank=True)
    description = models.TextField(blank=True)
    release_date = models.DateField()
    is_released = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.project.name} - {self.name}"

class SprintRetrospective(models.Model):
    sprint = models.OneToOneField(Sprint, on_delete=models.CASCADE, related_name='retrospective')
    went_well = models.TextField(help_text="What went well during the sprint?")
    could_be_improved = models.TextField(help_text="What could be improved?")
    action_items = models.TextField(help_text="Actions for the next sprint.")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Retrospective for {self.sprint.name}"

class SprintCapacity(models.Model):
    sprint = models.ForeignKey(Sprint, on_delete=models.CASCADE, related_name='capacities')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    hours_per_day = models.DecimalField(max_digits=4, decimal_places=1, default=8.0)
    days_off = models.IntegerField(default=0)
    
    class Meta:
        unique_together = ['sprint', 'user']

    def __str__(self):
        return f"{self.user.username} - {self.sprint.name} Capacity"

def allocate_task_key(project):
    """Return the next task key for a project, such as PRJ-12."""
    from django.db import transaction

    if project is None:
        return None
    with transaction.atomic():
        locked = Project.objects.select_for_update().get(pk=project.pk)
        prefix = (locked.key or f'PRJ{locked.id}').strip().upper()
        number = locked.task_sequence or 0
        while True:
            number += 1
            candidate = f'{prefix}-{number}'
            if not Task.all_objects.filter(key=candidate).exists():
                break
        locked.task_sequence = number
        locked.save(update_fields=['task_sequence'])
        return candidate


def resolve_task_status(project, value):
    """The status name to store for a task in ``project``, or None.

    A built-in status is taken as it is. Any other value must be a custom
    status of the project, and the stored name is returned.
    """
    if not value:
        return None
    value = value.strip()
    columns = project.custom_statuses.all() if project is not None else None
    if columns is not None and columns.exists():
        # The board shows only the project's own columns, so a built-in value
        # must become the column of the same kind. Otherwise the card would
        # be saved with a status that no column shows.
        for lookup in (
            columns.filter(name=value),
            columns.filter(name__iexact=value),
            columns.filter(category=value),
        ):
            name = lookup.values_list('name', flat=True).first()
            if name:
                return name
        return None
    if value in Task.Status.values:
        return value
    return None


def new_card_status(project):
    """The status to store for a new card on the project's board.

    Uses the To Do column when the board has one, else the first column, so
    a new card never keeps a status that no column shows.
    """
    name = resolve_task_status(project, Task.Status.TODO)
    if name:
        return name
    if project is not None:
        first = project.custom_statuses.order_by('order', 'id').values_list(
            'name', flat=True
        ).first()
        if first:
            return first
    return Task.Status.TODO


def done_status_values(project):
    """The status values that mean finished for a project.

    Always DONE, plus the name of every custom column the project marked as
    a done column.
    """
    values = [Task.Status.DONE]
    if project is not None:
        values += list(
            project.custom_statuses.filter(category=ProjectStatus.Category.DONE)
            .values_list('name', flat=True)
        )
    return values


def annotate_task_done(queryset):
    """Add a boolean ``is_done_status`` column to a Task queryset.

    True when the task sits in the built-in DONE status or in a custom column
    its project marked as done. Reports use this instead of comparing only
    with the built-in status names.
    """
    from django.db.models import BooleanField, Case, Exists, OuterRef, Q, Value, When

    custom_done = ProjectStatus.objects.filter(
        project_id=OuterRef('project_id'),
        name=OuterRef('status'),
        category=ProjectStatus.Category.DONE,
    )
    return queryset.annotate(is_custom_done=Exists(custom_done)).annotate(
        is_done_status=Case(
            When(Q(status=Task.Status.DONE) | Q(is_custom_done=True), then=Value(True)),
            default=Value(False),
            output_field=BooleanField(),
        )
    )


def project_dependency_cycle(project, dependency_ids):
    """True when making ``project`` depend on these projects would close a loop."""
    target_id = getattr(project, 'pk', None)
    if target_id is None:
        return False
    through = Project.dependencies.through
    pending = [int(pk) for pk in dependency_ids if pk is not None]
    seen = set()
    while pending:
        current = pending.pop()
        if current == target_id:
            return True
        if current in seen:
            continue
        seen.add(current)
        pending.extend(
            through.objects.filter(from_project_id=current)
            .values_list('to_project_id', flat=True)
        )
    return False


def task_dependency_cycle(task, dependency_ids):
    """True when making ``task`` depend on these tasks would close a loop."""
    target_id = getattr(task, 'pk', None)
    if target_id is None:
        return False
    through = Task.dependencies.through
    pending = [int(pk) for pk in dependency_ids if pk is not None]
    seen = set()
    while pending:
        current = pending.pop()
        if current == target_id:
            return True
        if current in seen:
            continue
        seen.add(current)
        pending.extend(
            through.objects.filter(from_task_id=current)
            .values_list('to_task_id', flat=True)
        )
    return False


class TaskHistory(models.Model):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='history')
    status = models.CharField(max_length=20)
    story_points = models.IntegerField(null=True)
    changed_at = models.DateTimeField(auto_now_add=True)
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)

    def __str__(self):
        return f"{self.task.title} changed at {self.changed_at}"

class CustomFieldDefinition(models.Model):
    FIELD_TYPES = [
        ('TEXT', 'Text'),
        ('NUMBER', 'Number'),
        ('DATE', 'Date'),
        ('BOOLEAN', 'Checkbox'),
        ('SELECT', 'Dropdown'),
    ]
    
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='custom_field_definitions')
    name = models.CharField(max_length=100)
    field_type = models.CharField(max_length=20, choices=FIELD_TYPES)
    options = models.JSONField(default=list, blank=True, help_text="List of options for dropdown")
    is_required = models.BooleanField(default=False)
    
    def __str__(self):
        return f"{self.project.name} - {self.name}"

class Report(models.Model):
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    report_type = models.CharField(max_length=50) # AI, Custom
    config = models.JSONField(default=dict)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)
    
    def __str__(self):
        return self.name


class TaskTemplate(models.Model):
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    priority = models.CharField(max_length=20, default='MEDIUM')
    issue_type = models.CharField(max_length=20, default='TASK')
    estimated_hours = models.DecimalField(max_digits=6, decimal_places=2, default=0.0)
    checklist_items = models.JSONField(default=list, blank=True)
    custom_fields = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='task_templates')
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class ScheduledReport(models.Model):
    FREQUENCY_CHOICES = [
        ('DAILY', 'Daily'),
        ('WEEKLY', 'Weekly'),
        ('MONTHLY', 'Monthly'),
    ]
    name = models.CharField(max_length=255)
    report_config = models.JSONField(default=dict)
    frequency = models.CharField(max_length=20, choices=FREQUENCY_CHOICES, default='WEEKLY')
    recipients = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    last_run_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='scheduled_reports')
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.name} ({self.frequency})"


class Whiteboard(models.Model):
    """One saved drawing board for a project."""

    project = models.OneToOneField(
        Project, on_delete=models.CASCADE, related_name='whiteboard',
    )
    shapes = models.JSONField(default=list, blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='updated_whiteboards',
    )
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Whiteboard for {self.project.name}'
