from django.contrib import admin

from .models import Form, FormSubmission


@admin.register(Form)
class FormAdmin(admin.ModelAdmin):
    list_display = ['name', 'target_type', 'project', 'is_active', 'created_by', 'created_at']
    list_filter = ['target_type', 'is_active']
    search_fields = ['name']


@admin.register(FormSubmission)
class FormSubmissionAdmin(admin.ModelAdmin):
    list_display = ['form', 'submitted_by', 'task', 'ticket', 'created_at']
    list_filter = ['form']
