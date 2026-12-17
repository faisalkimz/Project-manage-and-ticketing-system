from django.contrib import admin

from .models import Form, FormSubmission, FormUpload


@admin.register(Form)
class FormAdmin(admin.ModelAdmin):
    list_display = ('name', 'target_type', 'project', 'priority', 'is_active')


@admin.register(FormSubmission)
class FormSubmissionAdmin(admin.ModelAdmin):
    list_display = ('form', 'submitter_name', 'submitter_email', 'task', 'ticket', 'created_at')


@admin.register(FormUpload)
class FormUploadAdmin(admin.ModelAdmin):
    list_display = ('form', 'submission', 'field_id', 'original_name', 'file_size', 'created_at')
