# Kimz-PMS Setup Guide

Complete setup instructions for the Kimz-PMS Project Management & Ticketing System.

## Prerequisites

- **Python 3.12+** (tested with 3.14)
- **Node.js 20+** (tested with 24.13.0)
- **Git** for version control

## Quick Start (Windows PowerShell)

### 1. Clone the Repository
```powershell
git clone <your-repo-url>
cd Project-manage-and-ticketing-system
```

### 2. Backend Setup

```powershell
# Navigate to backend
cd backend

# Create virtual environment
python -m venv venv

# Activate virtual environment
.\venv\Scripts\Activate.ps1

# Install dependencies
pip install --upgrade pip
pip install -r requirements.txt

# Run migrations
python manage.py migrate

# Create superuser (optional)
python manage.py createsuperuser

# Go back to root
cd ..
```

### 3. Frontend Setup

```powershell
# Navigate to frontend
cd frontend

# Install dependencies
npm install

# Go back to root
cd ..
```

### 4. Start the Application

#### Option A: Using the Start Script (Recommended)
```powershell
.\start.ps1
```
This will open two terminal windows: one for backend, one for frontend.

#### Option B: Manual Start

**Terminal 1 - Backend:**
```powershell
cd backend
.\venv\Scripts\Activate.ps1
python manage.py runserver
```

**Terminal 2 - Frontend:**
```powershell
cd frontend
npm run dev
```

## Access URLs

- **Frontend:** http://localhost:5173
- **Backend API:** http://127.0.0.1:8000
- **Django Admin:** http://127.0.0.1:8000/admin
- **API Documentation:** http://127.0.0.1:8000/api/docs/ (if Swagger is enabled)

## Environment Configuration

### Backend (.env)

Copy `backend/.env.example` to `backend/.env` and configure:

```env
SECRET_KEY=your-secret-key-here
DEBUG=True
ALLOWED_HOSTS=localhost,127.0.0.1
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

### Frontend

No additional configuration needed for development. API endpoint is configured in the code to use `http://127.0.0.1:8000`.

## Running Tests

### Backend Tests
```powershell
cd backend
.\venv\Scripts\Activate.ps1
python manage.py test
```

### Frontend Tests
```powershell
cd frontend
npm run test
```

## Building for Production

### Backend
```powershell
cd backend
.\venv\Scripts\Activate.ps1
python manage.py collectstatic --no-input
```

With `DEBUG=False`, these security settings turn on by default: `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, HSTS for one year and `SECURE_PROXY_SSL_HEADER` (`X-Forwarded-Proto`). Put the app behind an HTTPS proxy. When TLS ends at the proxy, set `TRUST_X_FORWARDED_PROTO=True` in `backend/.env` so Django reads the forwarded scheme. Set `SECURE_SSL_REDIRECT=False` or the cookie flags to `False` only when the proxy already forces HTTPS. Run `python manage.py check --deploy` to confirm there are no HTTPS warnings. The HSTS preload warning is optional; set `SECURE_HSTS_PRELOAD=True` only when you plan to submit the domain to the browser preload list. Email warnings stay until SMTP credentials are set.

### Frontend
```powershell
cd frontend
npm run build
```
The build output will be in `frontend/dist/`

## Troubleshooting

### Backend Issues

**Module not found errors:**
```powershell
cd backend
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**Database errors:**
```powershell
cd backend
.\venv\Scripts\Activate.ps1
python manage.py migrate
```

### Frontend Issues

**Dependencies errors:**
```powershell
cd frontend
rm -r node_modules
rm package-lock.json
npm install
```

**Port already in use:**
The frontend uses port 5173 by default. If it's in use, Vite will automatically try the next available port.

## Background jobs

The app has no separate worker. A small scheduler runs the recurring jobs:

- `check_sla_breaches` (every 15 minutes)
- `prune_inbound_emails` (daily)
- `send_queued_mail` (every minute) — drains the mail queue, including ticket alerts, agent replies and daily digests
- `send_queued_push` (every minute) — sends queued web push notifications to active browser subscriptions
- `send_digest_emails` (daily) — queues one digest mail per user who enabled Daily Digest Emails and has unread notifications from the last 24 hours
- `run_due_date_automations` (every 15 minutes)
- `run_overdue_automations` (every 15 minutes) — alerts on past-deadline work once per repeat window
- `send_scheduled_reports` (every 15 minutes) — sends due scheduled reports
- `run_checkins` (every 15 minutes)
- `run_automation_jobs` (every 30 seconds) — runs queued automation rule events
- `run_scheduled_automations` (every minute) — runs active scheduled workflow rules whose cron time matches now
- `run_recurring_tasks` (every 15 minutes) — creates the next card for each recurring task whose `next_recurrence` is due
- `renew_teams_subscriptions` (every 5 minutes) — renews Microsoft Teams change-notification subscriptions before they expire

### Run the jobs once

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python manage.py run_scheduler --once
```

### Run the scheduler all the time

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python manage.py run_scheduler
```

Press Ctrl+C to stop it. `start.ps1` starts the scheduler in its own window and skips it when one is already running.

### Start the scheduler at login

Run the installer once for your Windows user:

```powershell
.\scripts\install-scheduler-tasks.ps1
```

It registers two tasks:

- `Kimz-PMS Scheduler` - starts at login and runs `scripts\run-scheduler-task.ps1`.
- `Kimz-PMS Backup` - runs every day at 02:00 and runs `scripts\run-backup-task.ps1`.

Use `-BackupTime "03:30"` to change the backup time, `-SkipBackup` or `-SkipScheduler` to register only one task, and `-Uninstall` to remove both tasks. Check them with `Get-ScheduledTask -TaskName 'Kimz-PMS*'`.

### Mail settings

The mail queue needs a real SMTP account. Set these in `backend/.env`:

```env
DEBUG=False
DEFAULT_FROM_EMAIL=you@your-domain.com
EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_HOST=smtp.your-provider.com
EMAIL_PORT=587
EMAIL_HOST_USER=you@your-domain.com
EMAIL_HOST_PASSWORD=your-app-password
EMAIL_USE_TLS=True
EMAIL_TIMEOUT=10
```

When `DEBUG=False`, the app uses the SMTP backend by default. Do not copy a `EMAIL_BACKEND=...console...` line from a development `.env` to production: it overrides the default and mail never leaves the server. Without SMTP credentials, mail stays in the queue. Development (`DEBUG=True`) still prints mail to the console unless `EMAIL_BACKEND` is set.

### Web push settings

Web push needs a VAPID key pair. Generate one pair for the deployment:

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python -c "import base64; from py_vapid import Vapid; from cryptography.hazmat.primitives import serialization; v=Vapid(); v.generate_keys(); b=lambda x: base64.urlsafe_b64encode(x).rstrip(b'=').decode(); print('VAPID_PUBLIC_KEY=' + b(v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))); print('VAPID_PRIVATE_KEY=' + b(v.private_key.private_numbers().private_value.to_bytes(32, 'big')))"
```

Add these lines to `backend/.env`:

```env
VAPID_PUBLIC_KEY=<public key from the command>
VAPID_PRIVATE_KEY=<private key from the command>
VAPID_SUBJECT=mailto:you@your-domain.com
```

When the keys are empty, the Settings notification tab says push is not configured and sends nothing. Users enable push per browser in Settings, Notifications, and the app delivers queued alerts through the scheduler. The browser subscription is removed when the user logs out.

### Native mobile app settings

The Android and iOS apps live in `frontend/android` and `frontend/ios`. They use Capacitor to wrap the same React build, so a web deploy and a mobile app share one codebase.

Build a native app with an absolute API URL:

```powershell
cd frontend
$env:VITE_API_URL="https://pms.your-domain.com/api"
npm run native:sync
```

`native:sync` builds the web app, copies it into both native projects and updates the native plugins. It stops with a clear message when `VITE_API_URL` is missing or not an absolute URL, because a relative `/api` would point at the phone itself, not at your server.

Android:

```powershell
cd frontend
npm run native:android   # build, sync and open Android Studio
# or build a debug APK from the command line
cd android
.\gradlew.bat assembleDebug
```

The debug APK is written to `frontend/android/app/build/outputs/apk/debug/app-debug.apk`. Set `ANDROID_HOME` to your Android SDK when you build outside Android Studio.

iOS needs a Mac with Xcode. Open the project with `npm run native:ios`, pick your team and bundle id, then run it on a simulator or device.

Live reload against a dev server: set `CAPACITOR_SERVER_URL` (for example `http://192.168.1.20:5173`) before `npx cap sync`. Use live reload for a local HTTP backend, because the bundled app loads over HTTPS and the WebView blocks plain HTTP API calls. The Android emulator reaches the host at `10.0.2.2`, and the app allows cleartext HTTP only for `10.0.2.2`, `localhost` and `127.0.0.1`.

App icons and splash screens come from the PNG sources in `frontend/assets`. After changing them, run `npx @capacitor/assets generate --android --ios` in `frontend`.

Native push uses Firebase Cloud Messaging on Android and Apple Push Notification service (APNs) on iOS. Add these keys to `backend/.env`:

```env
FCM_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"...","private_key":"...","client_email":"..."}
APNS_AUTH_KEY=-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----
APNS_KEY_ID=ABC123DEFG
APNS_TEAM_ID=TEAM123456
APNS_TOPIC=com.mbabali.app
APNS_USE_SANDBOX=True
```

- `FCM_SERVICE_ACCOUNT_JSON` is the service account JSON key from the Firebase console. For Android, also download `google-services.json` from Firebase into `frontend/android/app/`.
- `APNS_*` uses an Apple Push Notifications service key (`.p8`) from the Apple Developer portal, its key ID, your team ID and the app bundle id. Write the key on one line with `\n` between lines. Set `APNS_USE_SANDBOX=False` for App Store or TestFlight builds. In Xcode, enable the Push Notifications capability for the iOS app, which adds the `aps-environment` entitlement.

Each platform stays off with a clear notice in Settings until its keys are set. The same scheduler job (`send_queued_push`) sends web and mobile push.

### Backups

`backup_data` writes a zip file with the database rows, uploaded media and a manifest:

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python manage.py backup_data
python manage.py backup_data --output D:\kimz-backups --keep 30
```

The zip contains `database.json` (Django `dumpdata`), `manifest.json` (time, version and file counts) and `media/...` (the files in `MEDIA_ROOT`). By default the zip goes to `backend\backups\`, which Git ignores. `BACKUP_KEEP` (default 14) sets how many newest zips stay; `--keep 0` keeps all of them. Set `BACKUP_DIR` or `BACKUP_KEEP` in `backend/.env` to change the defaults. The `Kimz-PMS Backup` Windows task runs this command daily at 02:00 and writes to `backend\backups\backup-task.log`. Copy the zips to another disk or computer as well: a backup on the same disk does not survive a disk failure.

To restore a backup:

1. Stop Django, the scheduler and the backup task.
2. In `backend`, run `python manage.py migrate` on the target database.
3. Extract the zip. Run `python manage.py loaddata database.json`.
4. Copy the extracted `media` folder into `MEDIA_ROOT` (`backend\media`).
5. Start Django and the scheduler again.

### Migrations

After pulling new code, run `python manage.py migrate`. This applies the mail-queue tables (`notifications.0002`, `notifications.0003`), the web push fields (`notifications.0004`) and the project role and status tables.

## CI/CD Pipeline

The project includes GitHub Actions workflow (`.github/workflows/ci.yml`) that:
- Runs backend tests and Django system checks
- Builds and lints the frontend
- Runs on push/PR to main/master branches

To test CI locally:
```powershell
# Backend checks
cd backend
.\venv\Scripts\Activate.ps1
python manage.py check
python manage.py test

# Frontend checks
cd frontend
npm run lint
npm run build
```

## Project Structure

```
Project-manage-and-ticketing-system/
├── backend/                 # Django REST API
│   ├── core_api/           # Main Django settings
│   ├── users/              # User management
│   ├── projects/           # Projects & tasks
│   ├── tickets/            # Ticketing system
│   ├── activity/           # Comments & audit logs
│   ├── notifications/      # Notification system
│   ├── reports/            # Analytics & reporting
│   ├── automation/         # Workflows & webhooks
│   ├── collaboration/      # Team features
│   ├── knowledge/          # Documents & wiki
│   ├── search/             # Search functionality
│   ├── timetracking/       # Time tracking
│   ├── audit/              # Audit trails
│   ├── ai_assistant/       # AI features
│   ├── manage.py           # Django CLI
│   └── requirements.txt    # Python dependencies
├── frontend/               # React + Vite
│   ├── src/               # Source code
│   ├── public/            # Static assets
│   ├── package.json       # Node dependencies
│   └── vite.config.js     # Vite configuration
├── .github/workflows/     # CI/CD configuration
├── start.ps1              # Quick start script
└── README.md              # Project overview
```

## Features

- **Authentication:** JWT-based auth with 2FA support
- **Projects:** Create and manage projects with tasks, sprints, and boards
- **Tickets:** Full ticketing system with priorities, assignments, and SLAs
- **Comments:** Threaded comments with reactions
- **Activity Logs:** Complete audit trail
- **Notifications:** Real-time notifications
- **Reports:** Analytics and custom reports
- **Automation:** Workflows, webhooks, and background jobs
- **Collaboration:** Team chat and announcements
- **Knowledge Base:** Documents and wiki pages
- **Search:** Full-text search across entities
- **Time Tracking:** Track time spent on tasks
- **AI Assistant:** AI-powered features (requires OpenAI API key)

## Next Steps

1. Create a superuser: `python manage.py createsuperuser`
2. Log in to Django admin at http://127.0.0.1:8000/admin
3. Create some test data through the admin or API
4. Access the frontend at http://localhost:5173
5. Check the API documentation at http://127.0.0.1:8000/api/

## Support

For issues and questions:
- Check the full documentation in `docs/CONSOLIDATED.md`
- Review the CI/CD logs in GitHub Actions
- Check Django logs in `backend/error.log`

