# Security verification: CSRF, XSS and injection

Date: 2026-12-24

Scope: code review, automated security tests and Django deployment checks for CSRF, XSS and injection risks. This is an automated code review, not a third-party penetration test.

## Commands run

- `cd backend && ./venv/Scripts/python.exe manage.py test users.test_security search` -> 20 tests pass.
- `cd backend && DEBUG=False SECRET_KEY='<test key>' ./venv/Scripts/python.exe manage.py check --deploy` -> 6 warnings, listed below.
- Static source scans run inside `backend/users/test_security.py`.

## CSRF

Checked:
- `django.middleware.csrf.CsrfViewMiddleware` is in `MIDDLEWARE`.
- An admin POST without a CSRF token returns 403.
- DRF default authentication classes use personal API keys and JWT bearer tokens. They do not include `SessionAuthentication` or `BasicAuthentication`.
- A browser session cookie alone cannot create project data through the API.
- Login returns JWT access and refresh tokens and does not set a `sessionid` cookie.

Result: pass. API writes need an explicit token header, so browser cookies alone cannot approve a cross-site request.

## XSS

Checked:
- Static scan of `frontend/src` for `dangerouslySetInnerHTML`, `.innerHTML =`, `document.write(`, `eval(` and `new Function(`.
- `MarkdownContent.jsx` builds React elements and allows only `http`, `https`, `mailto`, relative and hash links.
- Task titles and descriptions with script and event-handler payloads return as JSON with `Content-Type: application/json` and `X-Content-Type-Options: nosniff`.
- Password reset responses do not reveal whether an email exists.

Result: pass. React escapes user text by default, and no raw HTML rendering sink was found in the frontend source.

## Injection

Checked:
- Static scan of backend source for `.raw(`, `.extra(`, `RawSQL`, `cursor.execute`, `os.system`, `subprocess` with `shell=True`, `pickle.loads`, `yaml.load` and `mark_safe`.
- Search and project list endpoints return safe results for SQL payloads such as `' OR 1=1 --` and `'); DROP TABLE projects_task; --`.
- Search filter conditions reject unknown fields and treat values as text.
- Company isolation holds when another company has matching data.
- Task titles with SQL payloads are stored as plain text.
- Search now rejects a non-integer `project_id` with 400 instead of a server error.

Result: pass. Backend data access uses Django ORM lookups and validated field/operator names.

## Deployment check notes

`manage.py check --deploy` reports these production settings warnings:

- `SECURE_HSTS_SECONDS` is not set.
- `SECURE_SSL_REDIRECT` is not set to true.
- `SESSION_COOKIE_SECURE` is not set to true.
- `CSRF_COOKIE_SECURE` is not set to true.
- `DEFAULT_FROM_EMAIL` is still the local placeholder.
- SMTP backend is selected in production but SMTP credentials are empty.

Set HTTPS proxy/security settings and real email credentials for the deployment environment. These are deployment hardening items and do not change the CSRF, XSS or injection test results above.
