# Omni-PMS API Reference

## Table of Contents

- [Getting Started](#getting-started)
- [Authentication](#authentication)
- [Core Concepts](#core-concepts)
- [API Endpoints](#api-endpoints)
- [Error Handling](#error-handling)
- [Best Practices](#best-practices)

---

## Getting Started

### Base URL

```
http://localhost:8000/api
```

### Response Format

All responses are JSON-encoded. Successful responses return appropriate 2xx status codes with response data. Error responses return 4xx or 5xx codes with error details.

### Interactive Documentation

- **Swagger UI**: `/api/docs/`
- **ReDoc**: `/api/redoc/`

---

## Authentication

### JWT Token Authentication

The API uses JSON Web Tokens (JWT) for authentication. Tokens are obtained by submitting valid credentials to the login endpoint and must be included in subsequent requests.

#### Obtaining Tokens

**Endpoint**: `POST /api/users/auth/login/`

**Request Body**:
```json
{
  "username": "string",
  "password": "string"
}
```

**Response**:
```json
{
  "access": "eyJ0eXAiOiJKV1Qi...",
  "refresh": "eyJ0eXAiOiJKV1Qi...",
  "user": {
    "id": 1,
    "username": "john_doe",
    "email": "john@example.com"
  }
}
```

#### Using Tokens

Include the access token in the Authorization header of authenticated requests:

```
Authorization: Bearer eyJ0eXAiOiJKV1Qi...
```

#### Token Refresh

Access tokens expire after 1 hour. Use the refresh token to obtain a new access token without re-authenticating.

**Endpoint**: `POST /api/users/auth/refresh/`

**Request Body**:
```json
{
  "refresh": "eyJ0eXAiOiJKV1Qi..."
}
```

**Response**:
```json
{
  "access": "eyJ0eXAiOiJKV1Qi..."
}
```

### Two-Factor Authentication

Two-factor authentication adds an additional security layer using time-based one-time passwords (TOTP).

**Enable 2FA**: `POST /api/users/auth/2fa/enable/`  
**Verify 2FA**: `POST /api/users/auth/2fa/verify/`

---

## Core Concepts

### Pagination

List endpoints return paginated results with the following structure:

```json
{
  "count": 42,
  "next": "http://api.example.com/resource/?page=2",
  "previous": null,
  "results": []
}
```

Control pagination using query parameters:
- `page`: Page number (default: 1)
- `page_size`: Results per page (default: 20, max: 100)

### Filtering

Filter results using field-specific query parameters:

```
GET /api/projects/?status=active&team_id=5
```

### Ordering

Sort results using the `ordering` parameter. Prefix field names with `-` for descending order:

```
GET /api/projects/?ordering=-created_at
```

### Field Selection

Reduce response payload by specifying required fields:

```
GET /api/projects/?fields=id,name,status
```

---

## API Endpoints

### Users and Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/users/auth/register/` | Create new user account |
| POST | `/users/auth/login/` | Authenticate and obtain tokens |
| POST | `/users/auth/logout/` | Invalidate current session |
| POST | `/users/auth/refresh/` | Refresh access token |
| GET | `/users/auth/me/` | Retrieve current user profile |
| PUT | `/users/auth/me/` | Update current user profile |
| POST | `/users/auth/change-password/` | Change user password |
| POST | `/users/teams/` | Create team |
| GET | `/users/teams/` | List teams |
| GET | `/users/roles/` | List available roles |

### Projects

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/projects/` | List projects |
| POST | `/projects/` | Create project |
| GET | `/projects/{id}/` | Retrieve project details |
| PUT | `/projects/{id}/` | Update project |
| DELETE | `/projects/{id}/` | Delete project |
| GET | `/projects/{id}/tasks/` | List project tasks |
| POST | `/projects/{id}/tasks/` | Create task in project |
| GET | `/projects/{id}/board/` | Retrieve project board |
| GET | `/projects/{id}/sprints/` | List project sprints |

### Tasks

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/projects/tasks/` | List all tasks |
| GET | `/projects/tasks/{id}/` | Retrieve task details |
| PUT | `/projects/tasks/{id}/` | Update task |
| DELETE | `/projects/tasks/{id}/` | Delete task |
| POST | `/projects/tasks/{id}/assign/` | Assign task to user |
| POST | `/projects/tasks/{id}/status/` | Update task status |
| GET | `/projects/tasks/{id}/history/` | Retrieve task history |

### Tickets

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/tickets/` | List tickets |
| POST | `/tickets/` | Create ticket |
| GET | `/tickets/{id}/` | Retrieve ticket details |
| PUT | `/tickets/{id}/` | Update ticket |
| DELETE | `/tickets/{id}/` | Delete ticket |
| POST | `/tickets/{id}/assign/` | Assign ticket |
| POST | `/tickets/{id}/resolve/` | Resolve ticket |
| GET | `/tickets/sla-policies/` | List SLA policies |

### Comments and Activity

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/activity/comments/` | List comments |
| POST | `/activity/comments/` | Create comment |
| PUT | `/activity/comments/{id}/` | Update comment |
| DELETE | `/activity/comments/{id}/` | Delete comment |
| POST | `/activity/comments/{id}/react/` | Add reaction to comment |
| GET | `/activity/attachments/` | List attachments |
| POST | `/activity/attachments/` | Upload attachment |

### Time Tracking

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/timetracking/entries/` | List time entries |
| POST | `/timetracking/entries/` | Create time entry |
| PUT | `/timetracking/entries/{id}/` | Update time entry |
| DELETE | `/timetracking/entries/{id}/` | Delete time entry |
| POST | `/timetracking/entries/{id}/start/` | Start timer |
| POST | `/timetracking/entries/{id}/stop/` | Stop timer |

### Reports and Analytics

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/reports/dashboard-stats/` | Retrieve dashboard statistics |
| GET | `/reports/project-analytics/` | Get project analytics |
| GET | `/reports/sprint-burndown/` | Generate sprint burndown chart |
| GET | `/reports/velocity/` | Calculate team velocity |
| POST | `/reports/export-pdf/` | Export report as PDF |

### Notifications

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/notifications/` | List notifications |
| PUT | `/notifications/{id}/read/` | Mark notification as read |
| POST | `/notifications/mark-all-read/` | Mark all notifications as read |
| GET | `/notifications/unread-count/` | Get unread notification count |

### Search

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/search/?q={query}` | Search across all entities |
| GET | `/search/projects/?q={query}` | Search projects |
| GET | `/search/tasks/?q={query}` | Search tasks |
| GET | `/search/tickets/?q={query}` | Search tickets |

### Knowledge Base

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/knowledge/documents/` | List documents |
| POST | `/knowledge/documents/` | Upload document |
| GET | `/knowledge/wiki/` | List wiki pages |
| POST | `/knowledge/wiki/` | Create wiki page |
| GET | `/knowledge/wiki/{id}/versions/` | Retrieve page versions |

### Automation

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/automation/workflows/` | List workflow rules |
| POST | `/automation/workflows/` | Create workflow rule |
| POST | `/automation/workflows/{id}/execute/` | Execute workflow |
| GET | `/automation/webhooks/` | List webhooks |
| POST | `/automation/webhooks/` | Create webhook |

---

## Error Handling

### HTTP Status Codes

The API uses standard HTTP status codes:

- **200 OK**: Request succeeded
- **201 Created**: Resource created successfully
- **204 No Content**: Request succeeded with no response body
- **400 Bad Request**: Invalid request parameters
- **401 Unauthorized**: Authentication required or failed
- **403 Forbidden**: Authenticated but insufficient permissions
- **404 Not Found**: Resource does not exist
- **422 Unprocessable Entity**: Validation error
- **429 Too Many Requests**: Rate limit exceeded
- **500 Internal Server Error**: Server error occurred

### Error Response Format

```json
{
  "detail": "Error message description"
}
```

Validation errors include field-specific messages:

```json
{
  "field_name": ["Error message for this field"],
  "another_field": ["Another error message"]
}
```

---

## Best Practices

### Rate Limiting

Implement exponential backoff when rate limits are reached. Monitor rate limit headers in responses:

```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 999
X-RateLimit-Reset: 1640000000
```

### Error Handling

Always handle potential error responses in client code. Check status codes before processing response data.

### Token Management

Store tokens securely. Refresh access tokens proactively before expiration rather than waiting for 401 responses.

### Pagination

Request only the data needed. Use appropriate page sizes to balance between request count and response size.

### Idempotency

PUT and DELETE requests are idempotent. POST requests are not idempotent and may create duplicate resources if retried.

### Data Validation

Validate data client-side before submission to reduce unnecessary API calls and improve user experience.

---

## Examples

### Create Project

```bash
curl -X POST http://localhost:8000/api/projects/ \
  -H "Authorization: Bearer {token}" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Project Alpha",
    "description": "New project initiative",
    "status": "active"
  }'
```

### List Tasks with Filters

```bash
curl -X GET "http://localhost:8000/api/projects/tasks/?status=in_progress&assigned_to=5" \
  -H "Authorization: Bearer {token}"
```

### Upload Attachment

```bash
curl -X POST http://localhost:8000/api/activity/attachments/ \
  -H "Authorization: Bearer {token}" \
  -F "file=@document.pdf" \
  -F "content_type=task" \
  -F "object_id=1"
```

---

## Support

For issues and questions, refer to:
- API Documentation: `/api/docs/`
- Project Repository: https://github.com/faisalkimz/Project-manage-and-ticketing-system

---

**Version**: 1.0.0  
**Last Updated**: January 2026
