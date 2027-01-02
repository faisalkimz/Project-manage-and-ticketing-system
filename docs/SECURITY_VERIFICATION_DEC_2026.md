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

## Loophole fixes, 31 December 2026

Code review found these permission and account loopholes. All are fixed and covered by tests in `users.test_loopholes` and `tickets.test_ticket_loopholes`.

- Signup no longer accepts a role from the request. Only a valid pending invite for the same email can set the role, and the new account joins the inviter's company.
- Invites hide the token from list responses. Guests cannot invite. Only an admin can invite an admin or manager. Role names match the real roles, and old names map to MEMBER and MANAGER.
- Team edit and delete need the team lead, a manager or an admin. A team can only add people from the caller's company. Team workload and activity hide people from other companies.
- The 2FA setup and regenerate endpoints refuse while 2FA is enabled. Disable 2FA with the password first.
- Password change now applies the Django password validators.
- Only an admin can change a company billing plan.
- Social login only accepts verified email addresses. GitHub reads only a verified primary email.
- Ticket categories can only be changed by an admin or manager, and guests are read-only for tickets and ticket notes.
- The people directory no longer returns IP allowlists, failed login counts or last login IP addresses.

Checks run: `manage.py check`, `manage.py test users.test_loopholes users.test_security tickets` (87 tests, pass), and `npm run build` (pass).

## Document version permission fix, 1 January 2027

- `POST /api/knowledge/documents/:id/create_version/` and `restore_version` now need the uploader or a company admin. Before this fix, any user who could read a shared or public document could upload a new version or restore an old one.
- Document responses include `can_manage`, and the Knowledge page hides the new-version and restore controls when it is false.
- Tests: `knowledge.test_document_versions` passes.

## Onboarding owner role, 2 January 2027

- Signup still ignores any role sent by the client and starts every new account as EMPLOYEE. An invited account keeps the invite role.
- Added `POST /api/users/start-organisation/` for onboarding. It creates a company and workspace and makes the founder ADMIN only when the account has no company and no existing work outside a company (teams, projects or workspaces).
- Guests get 403. Accounts that already belong to a company, or that already have teams, projects or workspaces outside a company, get 400. They keep their role, company and data. This stops the endpoint from granting admin rights over existing data and from stranding old work outside the new company.
- The check and the company creation run in one transaction with a locked user row, so one account cannot start two companies.
- Tests: `users.test_loopholes` (22 tests, pass) covers a fresh owner becoming ADMIN, a second call being refused, a company member and a guest being refused, a team, project or workspace outside a company being refused, and domain collision handling.
