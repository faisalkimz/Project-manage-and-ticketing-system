# API Quick Start Guide

Get up and running with the Omni-PMS API in 5 minutes! 🚀

## 📍 Step 1: Access Swagger UI

1. Start the backend server:
   ```bash
   cd backend
   .\venv\Scripts\Activate.ps1
   python manage.py runserver
   ```

2. Open your browser and go to:
   **http://127.0.0.1:8000/api/docs/**

3. You'll see the interactive Swagger UI with all API endpoints!

## 🔐 Step 2: Create a User & Get Token

### Option A: Using Swagger UI

1. Find the **POST /api/users/auth/register/** endpoint
2. Click "Try it out"
3. Fill in the request body:
   ```json
   {
     "username": "testuser",
     "email": "test@example.com",
     "password": "SecurePass123!",
     "first_name": "Test",
     "last_name": "User"
   }
   ```
4. Click "Execute"
5. Copy the returned `access` token

### Option B: Using cURL

```bash
# Register
curl -X POST http://127.0.0.1:8000/api/users/auth/register/ \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "email": "test@example.com",
    "password": "SecurePass123!",
    "first_name": "Test",
    "last_name": "User"
  }'

# Login
curl -X POST http://127.0.0.1:8000/api/users/auth/login/ \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "password": "SecurePass123!"
  }'
```

**Response:**
```json
{
  "access": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "refresh": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "user": {
    "id": 1,
    "username": "testuser",
    "email": "test@example.com"
  }
}
```

## 🔑 Step 3: Authorize in Swagger

1. At the top of Swagger UI, click the **"Authorize"** button (🔒)
2. In the dialog, enter:
   ```
   Bearer YOUR_ACCESS_TOKEN_HERE
   ```
3. Click "Authorize"
4. Click "Close"

Now you're authenticated and can test protected endpoints!

## 📊 Step 4: Try Some Endpoints

### Create a Project

1. Find **POST /api/projects/**
2. Click "Try it out"
3. Request body:
   ```json
   {
     "name": "My First Project",
     "description": "Testing the API",
     "status": "active"
   }
   ```
4. Click "Execute"

**Response:**
```json
{
  "id": 1,
  "name": "My First Project",
  "description": "Testing the API",
  "status": "active",
  "created_at": "2026-01-15T10:00:00Z",
  "owner": 1
}
```

### Create a Task

1. Find **POST /api/projects/tasks/**
2. Request body:
   ```json
   {
     "project": 1,
     "title": "My First Task",
     "description": "Task description here",
     "status": "todo",
     "priority": "medium"
   }
   ```

**Response:**
```json
{
  "id": 1,
  "project": 1,
  "title": "My First Task",
  "description": "Task description here",
  "status": "todo",
  "priority": "medium",
  "created_at": "2026-01-15T10:05:00Z"
}
```

### List All Projects

1. Find **GET /api/projects/**
2. Click "Try it out"
3. Click "Execute"

**Response:**
```json
{
  "count": 1,
  "next": null,
  "previous": null,
  "results": [
    {
      "id": 1,
      "name": "My First Project",
      "status": "active",
      "created_at": "2026-01-15T10:00:00Z"
    }
  ]
}
```

### Add a Comment

1. Find **POST /api/activity/comments/**
2. Request body:
   ```json
   {
     "content_type": "task",
     "object_id": 1,
     "text": "This is my first comment!"
   }
   ```

## 🎯 Step 5: Try Advanced Features

### Filter Projects by Status

```
GET /api/projects/?status=active
```

### Search Tasks

```
GET /api/search/tasks/?q=feature
```

### Get Dashboard Stats

```
GET /api/reports/dashboard-stats/
```

### Create a Ticket

```json
POST /api/tickets/
{
  "title": "Bug: Login not working",
  "description": "Cannot login with valid credentials",
  "priority": "high",
  "status": "open"
}
```

### Upload an Attachment

Use the file upload in Swagger UI or:

```bash
curl -X POST http://127.0.0.1:8000/api/activity/attachments/ \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "file=@document.pdf" \
  -F "content_type=task" \
  -F "object_id=1"
```

## 🧪 Testing Tips

### Using Swagger UI
- ✅ Test endpoints interactively
- ✅ See request/response in real-time
- ✅ View schemas and examples
- ✅ Download OpenAPI spec

### Using Postman
1. Import OpenAPI spec from: `http://127.0.0.1:8000/api/docs/?format=openapi`
2. Set up environment with base URL and token
3. Test all endpoints

### Using JavaScript

```javascript
// auth.js
const login = async (username, password) => {
  const response = await fetch('http://127.0.0.1:8000/api/users/auth/login/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const data = await response.json();
  localStorage.setItem('token', data.access);
  return data;
};

// projects.js
const getProjects = async () => {
  const token = localStorage.getItem('token');
  const response = await fetch('http://127.0.0.1:8000/api/projects/', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  return response.json();
};

const createProject = async (projectData) => {
  const token = localStorage.getItem('token');
  const response = await fetch('http://127.0.0.1:8000/api/projects/', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(projectData)
  });
  return response.json();
};
```

## 📱 Frontend Integration

Your React frontend is already configured to use the API!

**API Configuration:** `frontend/src/utils/api.js` (or similar)

```javascript
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://127.0.0.1:8000',
});

// Add token to all requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
```

**Usage in Components:**

```javascript
import api from './utils/api';

// In your component
const fetchProjects = async () => {
  try {
    const response = await api.get('/api/projects/');
    setProjects(response.data.results);
  } catch (error) {
    console.error('Error fetching projects:', error);
  }
};

const createTask = async (taskData) => {
  try {
    const response = await api.post('/api/projects/tasks/', taskData);
    console.log('Task created:', response.data);
  } catch (error) {
    console.error('Error creating task:', error);
  }
};
```

## 🔍 Explore More

### View Alternative Documentation
- **ReDoc:** http://127.0.0.1:8000/api/redoc/
  - Cleaner UI
  - Better for reading
  - Great for documentation

### Download OpenAPI Spec
- JSON: http://127.0.0.1:8000/api/docs/?format=openapi
- Use with Postman, Insomnia, or other tools

### Django Admin
- URL: http://127.0.0.1:8000/admin/
- Create superuser: `python manage.py createsuperuser`
- Manage data directly

## 🐛 Troubleshooting

### Token Expired Error
```json
{
  "detail": "Token has expired",
  "code": "token_not_valid"
}
```

**Solution:** Use the refresh token to get a new access token:
```bash
curl -X POST http://127.0.0.1:8000/api/users/auth/refresh/ \
  -H "Content-Type: application/json" \
  -d '{"refresh": "YOUR_REFRESH_TOKEN"}'
```

### CORS Error
If testing from a different origin, make sure CORS is configured in `settings.py`:
```python
CORS_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
```

### 403 Forbidden
Check that you're logged in and have the right permissions for the resource.

## 🎉 Next Steps

1. ✅ Explore all endpoints in Swagger UI
2. ✅ Read the full API docs: `API_DOCUMENTATION.md`
3. ✅ Integrate with your frontend
4. ✅ Set up webhooks for automation
5. ✅ Configure 2FA for security
6. ✅ Build custom integrations

---

**Happy coding! 🚀**

For more details, see:
- Full API Documentation: `API_DOCUMENTATION.md`
- Project Setup: `SETUP.md`
- Project Status: `PROJECT_STATUS.md`
