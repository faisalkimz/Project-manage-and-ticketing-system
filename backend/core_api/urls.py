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
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from rest_framework import permissions
from drf_yasg.views import get_schema_view
from drf_yasg import openapi

schema_view = get_schema_view(
    openapi.Info(
        title="Omni-PMS API",
        default_version='v1.0.0',
        description="""
# Omni-PMS Project Management & Ticketing System API

A comprehensive REST API for project management, ticketing, time tracking, and team collaboration.

## Features

### 🔐 Authentication & Users
- JWT-based authentication with refresh tokens
- Two-Factor Authentication (2FA) with TOTP
- User management, teams, roles, and permissions
- Session management and security features

### 📊 Projects & Tasks
- Project creation and management
- Agile boards (Kanban, Scrum)
- Sprint planning and execution
- Task management with sub-tasks
- Milestones and releases
- Dependencies and watchers
- Custom fields and tags

### 🎫 Ticketing System
- Ticket creation and tracking
- Priority levels and status workflows
- SLA policies and escalation
- Assignment and routing
- Ticket resolution tracking

### 💬 Activity & Collaboration
- Comments with threading and reactions
- File attachments
- Real-time notifications
- Team chat and announcements
- Audit logs and activity tracking

### ⏱️ Time Tracking
- Time entry logging
- Billable hours tracking
- Time reports and analytics

### 📈 Reports & Analytics
- Dashboard statistics
- Project analytics
- Sprint burndown/burnup charts
- Velocity tracking
- Custom reports with PDF export

### ⚡ Automation
- Workflow rules and triggers
- Webhooks for external integrations
- Background job processing
- Automation templates

### 📚 Knowledge Base
- Document management
- Wiki pages with versioning
- Folder organization
- Saved views

### 🔍 Search
- Full-text search across all entities
- Advanced filtering
- Quick search

### 🤖 AI Assistant
- AI-powered features (optional)
- Smart suggestions

## Authentication

Most endpoints require JWT authentication. Include the access token in the Authorization header:

```
Authorization: Bearer <your_access_token>
```

To obtain tokens, use the `/api/users/auth/login/` endpoint.

## Rate Limiting

API requests may be rate-limited. Check response headers for rate limit information.

## Pagination

List endpoints support pagination with `page` and `page_size` query parameters.

## Filtering & Sorting

Many endpoints support filtering via query parameters and sorting via the `ordering` parameter.

---

**Base URL:** `http://localhost:8000` (development)

**Documentation:** 
- Swagger UI: `/api/docs/`
- ReDoc: `/api/redoc/`
        """,
        terms_of_service="https://github.com/faisalkimz/Project-manage-and-ticketing-system",
        contact=openapi.Contact(email="support@omni-pms.local"),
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
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
