# API Quick Start Guide

This guide will help you get started with the Omni-PMS API in minutes.

## Prerequisites

- Backend server running on `http://localhost:8000`
- Valid user credentials or admin access to create accounts

## Step 1: Access API Documentation

Navigate to the Swagger UI for interactive API exploration:

```
http://localhost:8000/api/docs/
```

Alternative documentation is available at:

```
http://localhost:8000/api/redoc/
```

## Step 2: Authentication

### Register a New User

**Endpoint**: `POST /api/users/auth/register/`

**Request**:
```json
{
  "username": "developer",
  "email": "dev@example.com",
  "password": "SecureP@ssw0rd",
  "first_name": "John",
  "last_name": "Smith"
}
```

**Response**:
```json
{
  "id": 1,
  "username": "developer",
  "email": "dev@example.com",
  "first_name": "John",
  "last_name": "Smith"
}
```

### Obtain Authentication Token

**Endpoint**: `POST /api/users/auth/login/`

**Request**:
```json
{
  "username": "developer",
  "password": "SecureP@ssw0rd"
}
```

**Response**:
```json
{
  "access": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "refresh": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "user": {
    "id": 1,
    "username": "developer",
    "email": "dev@example.com"
  }
}
```

Save the `access` token for subsequent requests.

## Step 3: Configure Authentication in Swagger UI

1. Click the **Authorize** button at the top of the Swagger UI page
2. Enter your token in the following format:
   ```
   Bearer eyJ0eXAiOiJKV1QiLCJhbGc...
   ```
3. Click **Authorize** then **Close**

You are now authenticated and can interact with protected endpoints.

## Step 4: Basic Operations

### Create a Project

**Endpoint**: `POST /api/projects/`

**Request**:
```json
{
  "name": "Development Project",
  "description": "Primary development initiative",
  "status": "active",
  "start_date": "2026-01-15"
}
```

**Response**:
```json
{
  "id": 1,
  "name": "Development Project",
  "description": "Primary development initiative",
  "status": "active",
  "start_date": "2026-01-15",
  "created_at": "2026-01-15T10:30:00Z",
  "owner": 1
}
```

### Create a Task

**Endpoint**: `POST /api/projects/tasks/`

**Request**:
```json
{
  "project": 1,
  "title": "Implement authentication module",
  "description": "Develop JWT-based authentication",
  "status": "todo",
  "priority": "high",
  "assigned_to": 1
}
```

**Response**:
```json
{
  "id": 1,
  "project": 1,
  "title": "Implement authentication module",
  "description": "Develop JWT-based authentication",
  "status": "todo",
  "priority": "high",
  "assigned_to": 1,
  "created_at": "2026-01-15T10:35:00Z"
}
```

### List Projects

**Endpoint**: `GET /api/projects/`

**Response**:
```json
{
  "count": 1,
  "next": null,
  "previous": null,
  "results": [
    {
      "id": 1,
      "name": "Development Project",
      "status": "active",
      "created_at": "2026-01-15T10:30:00Z"
    }
  ]
}
```

### Add Comment

**Endpoint**: `POST /api/activity/comments/`

**Request**:
```json
{
  "content_type": "task",
  "object_id": 1,
  "text": "Implementation notes: Use bcrypt for password hashing"
}
```

## Step 5: Advanced Features

### Filtering

Apply filters using query parameters:

```
GET /api/projects/?status=active&ordering=-created_at
```

### Pagination

Control result pagination:

```
GET /api/projects/?page=1&page_size=20
```

### Search

Search across entities:

```
GET /api/search/?q=authentication
```

### Upload File

**Endpoint**: `POST /api/activity/attachments/`

Use multipart/form-data for file uploads:

```bash
curl -X POST http://localhost:8000/api/activity/attachments/ \
  -H "Authorization: Bearer {your_token}" \
  -F "file=@specification.pdf" \
  -F "content_type=task" \
  -F "object_id=1"
```

## Client Integration

### JavaScript / Node.js

```javascript
const axios = require('axios');

const api = axios.create({
  baseURL: 'http://localhost:8000/api',
  headers: {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  }
});

// Fetch projects
async function getProjects() {
  try {
    const response = await api.get('/projects/');
    return response.data;
  } catch (error) {
    console.error('Error:', error.response.data);
  }
}

// Create task
async function createTask(taskData) {
  try {
    const response = await api.post('/projects/tasks/', taskData);
    return response.data;
  } catch (error) {
    console.error('Error:', error.response.data);
  }
}
```

### Python

```python
import requests

API_BASE_URL = "http://localhost:8000/api"
headers = {
    "Authorization": f"Bearer {access_token}",
    "Content-Type": "application/json"
}

# Fetch projects
def get_projects():
    response = requests.get(f"{API_BASE_URL}/projects/", headers=headers)
    response.raise_for_status()
    return response.json()

# Create task
def create_task(task_data):
    response = requests.post(
        f"{API_BASE_URL}/projects/tasks/",
        headers=headers,
        json=task_data
    )
    response.raise_for_status()
    return response.json()
```

## Token Refresh

Access tokens expire after 1 hour. Refresh them before expiration:

**Endpoint**: `POST /api/users/auth/refresh/`

**Request**:
```json
{
  "refresh": "eyJ0eXAiOiJKV1QiLCJhbGc..."
}
```

**Response**:
```json
{
  "access": "eyJ0eXAiOiJKV1QiLCJhbGc..."
}
```

## Error Handling

Always handle API errors appropriately:

```javascript
try {
  const response = await api.post('/projects/', projectData);
  console.log('Success:', response.data);
} catch (error) {
  if (error.response) {
    // Server responded with error status
    console.error('Status:', error.response.status);
    console.error('Error:', error.response.data);
  } else if (error.request) {
    // Request made but no response
    console.error('No response received');
  } else {
    // Error in request configuration
    console.error('Error:', error.message);
  }
}
```

## Common Status Codes

- `200 OK`: Request successful
- `201 Created`: Resource created
- `400 Bad Request`: Invalid parameters
- `401 Unauthorized`: Authentication required
- `403 Forbidden`: Insufficient permissions
- `404 Not Found`: Resource not found
- `422 Unprocessable Entity`: Validation error
- `500 Internal Server Error`: Server error

## Next Steps

1. Explore additional endpoints in Swagger UI
2. Review complete API reference in `API_DOCUMENTATION.md`
3. Implement error handling and token refresh in your client
4. Configure webhooks for event notifications
5. Enable two-factor authentication for enhanced security

## Resources

- Interactive Documentation: `http://localhost:8000/api/docs/`
- Alternative Documentation: `http://localhost:8000/api/redoc/`
- Complete API Reference: `API_DOCUMENTATION.md`
- Project Setup Guide: `SETUP.md`

---

For additional support, refer to the project repository or API documentation.
