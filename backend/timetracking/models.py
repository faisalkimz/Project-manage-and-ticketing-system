from django.db import models
from django.conf import settings
from projects.models import Task, Project

class TimeEntry(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='time_entries')
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='time_entries', null=True, blank=True)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='time_entries', null=True, blank=True)
    
    start_time = models.DateTimeField(null=True, blank=True)
    end_time = models.DateTimeField(null=True, blank=True)
    duration_minutes = models.IntegerField(default=0, help_text="Duration in minutes")
    
    description = models.TextField(blank=True)
    is_running = models.BooleanField(default=False)
    is_billable = models.BooleanField(default=True)
    hourly_rate = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True,
        help_text='Rate per hour for this entry. Uses the project rate when empty.',
    )
    is_manual = models.BooleanField(default=False)
    approval_status = models.CharField(
        max_length=20,
        choices=[('PENDING', 'Pending'), ('APPROVED', 'Approved'), ('REJECTED', 'Rejected')],
        default='PENDING'
    )
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='approved_time_entries')
    approved_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        # Auto-calculate duration or end_time appropriately
        import datetime
        if self.start_time and self.end_time and not self.is_running and not self.duration_minutes:
            delta = self.end_time - self.start_time
            self.duration_minutes = max(1, int(delta.total_seconds() / 60))
        elif self.start_time and self.duration_minutes and not self.is_running:
            self.end_time = self.start_time + datetime.timedelta(minutes=self.duration_minutes)
        
        # Ensure project is set if task is set
        if self.task and not self.project:
            self.project = self.task.project
            
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.user.username} - {self.task.title if self.task else 'Misc'} ({self.duration_minutes}m)"

class Timesheet(models.Model):
    """A person's time for one week, sent to a manager for approval."""

    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        SUBMITTED = 'SUBMITTED', 'Submitted'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='timesheets')
    week_start = models.DateField(help_text='Monday that starts the week.')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    submitted_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='reviewed_timesheets',
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-week_start']
        constraints = [
            models.UniqueConstraint(fields=['user', 'week_start'], name='unique_timesheet_per_week'),
        ]

    @property
    def week_end(self):
        import datetime
        return self.week_start + datetime.timedelta(days=6)

    def __str__(self):
        return f"{self.user.username} - week {self.week_start} ({self.status})"

class ResourceHoliday(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='holidays')
    name = models.CharField(max_length=100)
    start_date = models.DateField()
    end_date = models.DateField()
    
    def __str__(self):
        return f"{self.user.username} - {self.name}"

class WorkSchedule(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='work_schedule')
    daily_capacity_hours = models.DecimalField(max_digits=4, decimal_places=1, default=8.0)
    work_days = models.CharField(max_length=50, default='1,2,3,4,5', help_text="Comma separated day indices (0=Mon, 6=Sun)")

    def __str__(self):
        return f"{self.user.username} Schedule"
