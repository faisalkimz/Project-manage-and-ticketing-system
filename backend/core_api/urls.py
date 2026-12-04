"""
URL configuration for core_api project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.0/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.contrib.auth import views as auth_views
from django.urls import path, re_path, include
from core_api.media import protected_media
from rest_framework import permissions
from drf_yasg.views import get_schema_view
from drf_yasg import openapi

schema_view = get_schema_view(
    openapi.Info(
        title="Kimz-PMS API",
        default_version='v1.0.0',
        description="""
Kimz-PMS is a comprehensive project management and ticketing platform with RESTful API architecture.

## Overview

This API provides endpoints for managing projects, tasks, tickets, time tracking, and team collaboration. 
Built with Django REST Framework, it follows REST principles and returns JSON-encoded responses.

## Authentication

API endpoints require JWT (JSON Web Token) authentication. Include the token in request headers:

    Authorization: Bearer {access_token}

Obtain tokens via POST /api/users/auth/login/ with valid credentials.

## Pagination

List endpoints return paginated results. Control pagination using query parameters:
- `page`: Page number (default: 1)
- `page_size`: Items per page (default: 20, max: 100)

Response includes `count`, `next`, `previous`, and `results` fields.

## Filtering and Ordering

Filter results using field-specific query parameters. Order results using `ordering`:

    GET /api/projects/?status=active&ordering=-created_at

Prefix field names with `-` for descending order.

## Error Handling

The API uses conventional HTTP response codes:
- 2xx: Success
- 4xx: Client errors (invalid requests, authentication failures)
- 5xx: Server errors

Error responses include descriptive messages in JSON format.

## Rate Limits

Authenticated requests: 1000 requests/hour
Anonymous requests: 100 requests/hour

Rate limit information is included in response headers.

## Versioning

Current API version: v1.0.0
Version is specified in the base URL and may be updated for breaking changes.
        """,
        terms_of_service="https://github.com/faisalkimz/Project-manage-and-ticketing-system",
        contact=openapi.Contact(email="support@kimz-pms.local"),
        license=openapi.License(name="MIT License"),
    ),
    public=True,
    permission_classes=(permissions.AllowAny,),
)

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/docs/', schema_view.with_ui('swagger', cache_timeout=0), name='schema-swagger-ui'),
    path('api/redoc/', schema_view.with_ui('redoc', cache_timeout=0), name='schema-redoc'),
    path('api/users/', include('users.urls')),
    path('api/projects/', include('projects.urls')),
    path('api/tickets/', include('tickets.urls')),
    path('api/activity/', include('activity.urls')),
    path('api/timetracking/', include('timetracking.urls')),
    path('api/reports/', include('reports.urls')),
    path('api/collaboration/', include('collaboration.urls')),
    path('api/knowledge/', include('knowledge.urls')),
    path('api/automation/', include('automation.urls')),
    path('api/search/', include('search.urls')),
    path('api/notifications/', include('notifications.urls')),
    path('api/ai/', include('ai_assistant.urls')),
    path('api/users/password-reset/', auth_views.PasswordResetView.as_view(), name='password_reset'),
    path('api/users/password-reset/done/', auth_views.PasswordResetDoneView.as_view(), name='password_reset_done'),
    path('api/users/password-reset/confirm/<uidb64>/<token>/', auth_views.PasswordResetConfirmView.as_view(), name='password_reset_confirm'),
    path('api/users/password-reset/complete/', auth_views.PasswordResetCompleteView.as_view(), name='password_reset_complete'),
]

# Uploaded files are not served publicly: protected_media checks that the
# viewer may see the attachment/document/chat message the file belongs to.
urlpatterns += [re_path(r'^media/(?P<path>.*)$', protected_media)]
