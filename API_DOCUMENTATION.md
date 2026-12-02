# Omni-PMS API Documentation

Complete API documentation for the Omni-PMS Project Management & Ticketing System.

## 📍 Base URLs

- **Development:** `http://127.0.0.1:8000`
- **Production:** `https://your-domain.com`

## 🔗 Interactive Documentation

### Swagger UI
**URL:** `http://127.0.0.1:8000/api/docs/`

Interactive API explorer with:
- Try out endpoints directly
- See request/response schemas
- Test authentication
- Download OpenAPI spec

### ReDoc
**URL:** `http://127.0.0.1:8000/api/redoc/`

Beautiful API documentation with:
- Clean interface
- Searchable endpoints
- Code samples
- Detailed schemas

---

## 🔐 Authentication

### JWT Authentication

The API uses JWT (JSON Web Tokens) for authentication.

#### Obtaining Tokens

**Endpoint:** `POST /api/users/auth/login/`

**Request:**
```json
{
  "username": "your_username",
  "password": "your_password"
}
```

**Response:**
```json
{
  "access": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "refresh": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "user": {
    "id": 1,
    "username": "your_username",
    "email": "user@example.com",
    "first_name": "John",
    "last_name": "Doe"
  }
}
```

#### Using Tokens

Include the access token in the Authorization header:

```http
Authorization: Bearer eyJ0eXAiOiJKV1QiLCJhbGc...
```

#### Refreshing Tokens

**Endpoint:** `POST /api/users/auth/refresh/`

**Request:**
```json
{
  "refresh": "eyJ0eXAiOiJKV1QiLCJhbGc..."
}
```

**Response:**
```json
{
  "access": "new_access_token_here"
}
```

### Two-Factor Authentication (2FA)

Enable 2FA for enhanced security.

#### Enable 2FA

**Endpoint:** `POST /api/users/auth/2fa/enable/`

Returns a QR code and secret key for setup with authenticator apps.

#### Verify 2FA

**Endpoint:** `POST /api/users/auth/2fa/verify/`

**Request:**
```json
{
  "token": "123456"
}
```

---

## 📚 API Endpoints Overview

### 👥 Users & Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/users/auth/register/` | Register new user |
| POST | `/api/users/auth/login/` | Login and get JWT tokens |
| POST | `/api/users/auth/logout/` | Logout (blacklist token) |
| POST | `/api/users/auth/refresh/` | Refresh access token |
| GET | `/api/users/auth/me/` | Get current user profile |
| PUT | `/api/users/auth/me/` | Update current user profile |
| POST | `/api/users/auth/change-password/` | Change password |
| POST | `/api/users/auth/reset-password/` | Request password reset |
| POST | `/api/users/auth/2fa/enable/` | Enable 2FA |
| POST | `/api/users/auth/2fa/verify/` | Verify 2FA token |
| GET | `/api/users/teams/` | List teams |
| POST | `/api/users/teams/` | Create team |
| GET | `/api/users/roles/` | List roles |
| POST | `/api/users/invites/` | Send team invite |

### 📊 Projects

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/projects/` | List all projects |
| POST | `/api/projects/` | Create new project |
| GET | `/api/projects/{id}/` | Get project details |
| PUT | `/api/projects/{id}/` | Update project |
| DELETE | `/api/projects/{id}/` | Delete project |
| GET | `/api/projects/{id}/tasks/` | List project tasks |
| POST | `/api/projects/{id}/tasks/` | Create task |
| GET | `/api/projects/{id}/board/` | Get project board (Kanban/Scrum) |
| GET | `/api/projects/{id}/sprints/` | List sprints |
| POST | `/api/projects/{id}/sprints/` | Create sprint |
| GET | `/api/projects/{id}/milestones/` | List milestones |
| POST | `/api/projects/{id}/archive/` | Archive project |
| POST | `/api/projects/{id}/star/` | Star/unstar project |

### ✅ Tasks

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/projects/tasks/` | List all tasks |
| GET | `/api/projects/tasks/{id}/` | Get task details |
| PUT | `/api/projects/tasks/{id}/` | Update task |
| DELETE | `/api/projects/tasks/{id}/` | Delete task |
| POST | `/api/projects/tasks/{id}/assign/` | Assign task |
| POST | `/api/projects/tasks/{id}/status/` | Update task status |
| POST | `/api/projects/tasks/{id}/watch/` | Watch/unwatch task |
| GET | `/api/projects/tasks/{id}/history/` | Get task history |
| POST | `/api/projects/tasks/{id}/subtasks/` | Add subtask |

### 🎫 Tickets

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/tickets/` | List all tickets |
| POST | `/api/tickets/` | Create ticket |
| GET | `/api/tickets/{id}/` | Get ticket details |
| PUT | `/api/tickets/{id}/` | Update ticket |
| DELETE | `/api/tickets/{id}/` | Delete ticket |
| POST | `/api/tickets/{id}/assign/` | Assign ticket |
| POST | `/api/tickets/{id}/escalate/` | Escalate ticket |
| POST | `/api/tickets/{id}/resolve/` | Resolve ticket |
| GET | `/api/tickets/sla-policies/` | List SLA policies |
| POST | `/api/tickets/sla-policies/` | Create SLA policy |

### 💬 Activity & Comments

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/activity/comments/` | List comments |
| POST | `/api/activity/comments/` | Create comment |
| PUT | `/api/activity/comments/{id}/` | Update comment |
| DELETE | `/api/activity/comments/{id}/` | Delete comment |
| POST | `/api/activity/comments/{id}/react/` | Add reaction |
| GET | `/api/activity/attachments/` | List attachments |
| POST | `/api/activity/attachments/` | Upload attachment |
| GET | `/api/activity/audit-logs/` | List audit logs |

### ⏱️ Time Tracking

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/timetracking/entries/` | List time entries |
| POST | `/api/timetracking/entries/` | Create time entry |
| PUT | `/api/timetracking/entries/{id}/` | Update time entry |
| DELETE | `/api/timetracking/entries/{id}/` | Delete time entry |
| POST | `/api/timetracking/entries/{id}/start/` | Start timer |
| POST | `/api/timetracking/entries/{id}/stop/` | Stop timer |
| GET | `/api/timetracking/reports/` | Time reports |

### 📈 Reports & Analytics

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/reports/dashboard-stats/` | Dashboard statistics |
| GET | `/api/reports/project-analytics/` | Project analytics |
| GET | `/api/reports/sprint-burndown/` | Sprint burndown chart |
| GET | `/api/reports/velocity/` | Team velocity metrics |
| GET | `/api/reports/workload/` | Team workload analysis |
| POST | `/api/reports/export-pdf/` | Export report as PDF |
| GET | `/api/reports/custom/` | Custom reports |

### 🔔 Notifications

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/notifications/` | List notifications |
| PUT | `/api/notifications/{id}/read/` | Mark as read |
| POST | `/api/notifications/mark-all-read/` | Mark all as read |
| DELETE | `/api/notifications/{id}/` | Delete notification |
| GET | `/api/notifications/unread-count/` | Get unread count |

### 🤝 Collaboration

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/collaboration/announcements/` | List announcements |
| POST | `/api/collaboration/announcements/` | Create announcement |
| GET | `/api/collaboration/chat/` | List chat messages |
| POST | `/api/collaboration/chat/` | Send message |

### 📚 Knowledge Base

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/knowledge/documents/` | List documents |
| POST | `/api/knowledge/documents/` | Upload document |
| GET | `/api/knowledge/documents/{id}/` | Get document |
| DELETE | `/api/knowledge/documents/{id}/` | Delete document |
| GET | `/api/knowledge/wiki/` | List wiki pages |
| POST | `/api/knowledge/wiki/` | Create wiki page |
| GET | `/api/knowledge/wiki/{id}/versions/` | Page version history |
| GET | `/api/knowledge/folders/` | List folders |

### ⚡ Automation

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/automation/workflows/` | List workflow rules |
| POST | `/api/automation/workflows/` | Create workflow |
| PUT | `/api/automation/workflows/{id}/` | Update workflow |
| POST | `/api/automation/workflows/{id}/execute/` | Execute workflow |
| GET | `/api/automation/webhooks/` | List webhooks |
| POST | `/api/automation/webhooks/` | Create webhook |
| GET | `/api/automation/jobs/` | List background jobs |

### 🔍 Search

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/search/?q={query}` | Search all entities |
| GET | `/api/search/projects/?q={query}` | Search projects |
| GET | `/api/search/tasks/?q={query}` | Search tasks |
| GET | `/api/search/tickets/?q={query}` | Search tickets |
| GET | `/api/search/documents/?q={query}` | Search documents |

### 🤖 AI Assistant

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/ai/suggest/` | Get AI suggestions |
| POST | `/api/ai/analyze/` | Analyze text/data |
| GET | `/api/ai/history/` | AI interaction history |

---

## 📝 Common Request/Response Patterns

### Pagination

**Request:**
```http
GET /api/projects/?page=1&page_size=10
```

**Response:**
```json
{
  "count": 42,
  "next": "http://api.example.com/api/projects/?page=2",
  "previous": null,
  "results": [...]
}
```

### Filtering

**Request:**
```http
GET /api/projects/?status=active&team_id=5
```

### Sorting

**Request:**
```http
GET /api/projects/?ordering=-created_at
```

Use `-` prefix for descending order.

### Error Responses

**4xx Client Errors:**
```json
{
  "detail": "Authentication credentials were not provided."
}
```

**Validation Errors:**
```json
{
  "field_name": [
    "This field is required."
  ]
}
```

**5xx Server Errors:**
```json
{
  "detail": "Internal server error. Please try again later."
}
```

---

## 🔧 Examples

### Create a Project

```bash
curl -X POST http://127.0.0.1:8000/api/projects/ \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "New Project",
    "description": "Project description",
    "status": "active",
    "start_date": "2026-01-01"
  }'
```

### Create a Task

```bash
curl -X POST http://127.0.0.1:8000/api/projects/1/tasks/ \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Implement feature",
    "description": "Task description",
    "status": "todo",
    "priority": "high",
    "assigned_to": 2
  }'
```

### Add a Comment

```bash
curl -X POST http://127.0.0.1:8000/api/activity/comments/ \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "content_type": "task",
    "object_id": 1,
    "text": "Great work!"
  }'
```

### Upload a File

```bash
curl -X POST http://127.0.0.1:8000/api/activity/attachments/ \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "file=@/path/to/file.pdf" \
  -F "content_type=task" \
  -F "object_id=1"
```

---

## 🚀 Client SDKs

### JavaScript/TypeScript

```javascript
// Using axios
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://127.0.0.1:8000',
  headers: {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  }
});

// Get projects
const projects = await api.get('/api/projects/');

// Create task
const task = await api.post('/api/projects/1/tasks/', {
  title: 'New task',
  status: 'todo'
});
```

### Python

```python
import requests

API_URL = "http://127.0.0.1:8000"
headers = {
    "Authorization": f"Bearer {access_token}",
    "Content-Type": "application/json"
}

# Get projects
response = requests.get(f"{API_URL}/api/projects/", headers=headers)
projects = response.json()

# Create task
task_data = {
    "title": "New task",
    "status": "todo"
}
response = requests.post(
    f"{API_URL}/api/projects/1/tasks/",
    headers=headers,
    json=task_data
)
task = response.json()
```

---

## 🔒 Security Best Practices

1. **Always use HTTPS** in production
2. **Never expose your SECRET_KEY**
3. **Rotate JWT tokens regularly**
4. **Enable 2FA** for sensitive accounts
5. **Implement rate limiting**
6. **Validate all input data**
7. **Use environment variables** for secrets
8. **Keep dependencies updated**
9. **Monitor API usage** and audit logs
10. **Implement proper CORS** policies

---

## 📊 Rate Limits

- **Anonymous requests:** 100/hour
- **Authenticated requests:** 1000/hour
- **Premium users:** 5000/hour

Rate limit headers:
```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 999
X-RateLimit-Reset: 1640000000
```

---

## 🐛 Troubleshooting

### Common Issues

**401 Unauthorized**
- Check your access token is valid
- Ensure token is not expired
- Verify Authorization header format

**403 Forbidden**
- Check user permissions
- Verify team membership for private resources

**404 Not Found**
- Verify endpoint URL is correct
- Check resource ID exists

**422 Validation Error**
- Review request body structure
- Check required fields are provided
- Validate field data types

**500 Internal Server Error**
- Check server logs: `backend/error.log`
- Verify database is running
- Check all services are started

---

## 📞 Support

- **Documentation:** `/api/docs/` and `/api/redoc/`
- **Issues:** https://github.com/faisalkimz/Project-manage-and-ticketing-system/issues
- **API Status:** Check `/api/health/` (if implemented)

---

## 📄 License

MIT License - see LICENSE file for details

---

**Version:** 1.0.0  
**Last Updated:** January 2026
