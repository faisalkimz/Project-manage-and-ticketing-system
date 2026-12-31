# Master Product Audit Prompt

Copy everything below the line into the coding agent, or point the agent at this file.

---

## Mission

Act as a principal software architect, senior full-stack engineer, product manager, QA engineer, security engineer and UX designer.

Audit the existing project management application in this repository. Then improve it so it can compete with ClickUp, Trello, Asana, Monday.com, Jira, Linear and Basecamp.

This is an existing application. Do not start from scratch. Do not rebuild working code. Inspect the code first, find real gaps, and build only what is missing or broken.

## Current stack (verify before you assume)

- Backend: Django REST Framework, JWT and API-key auth, SQLite in dev.
- Frontend: React 19, Vite, Tailwind CSS, Lucide icons.
- Native: Capacitor 9 Android and iOS shells around the React build.
- Tests: Django test suite in `backend`, `npm run build` for the frontend.
- Audit docs: `docs/product-strategy/OPEN_GAPS_DEC_2026.md` and `docs/product-strategy/PRODUCT_AUDIT_DEC_2026_V2.md`. Read them first. Do not re-audit closed items without evidence that they broke.

## Ground rules

- Evidence only. A page or button does not prove a feature works. Check the route, the component, the API, the model and the tests.
- Never invent metrics, fake data, decorative pages or dead buttons.
- Keep the current stack and project conventions. Reuse existing components.
- Respect company isolation and project permissions on every change. A user must never read or change another company's data by changing an ID in a URL or API call.
- Any record change must be checked on the server, not only in the UI.
- Do not commit or push unless the user asks.
- Report only checks you actually ran.

## Status values for the feature matrix

- FULLY IMPLEMENTED: works end to end, saves data, enforces permissions, has tests or a checked UI.
- PARTIALLY IMPLEMENTED: some part exists, an important part is missing.
- UI ONLY: screen exists, backend does not work.
- BROKEN: exists but fails.
- MISSING: no code found.
- NOT APPLICABLE: say why.

Include evidence for each row: route, component, model, API path, test name or commit.

## Feature inventory to audit

### A. Workspace and organisation
Workspaces; workspace create and settings; workspace switch; teams and departments; projects as containers; folders and subfolders; members and invites; guest access; roles; permissions; organisation settings; audit history; archive and restore; member removal.

### B. Project management
Create and edit; descriptions and objectives; owner; start and end dates; status; health; progress calculation; milestones; phases; project dependencies; budgets; planned vs actual cost; risks; issues; approvals; templates; duplicate; archive and restore; portfolios and programs; cross-project reporting; baselines; critical path.

### C. Task management
Create, edit, duplicate, delete; rich-text description; assignees; multiple assignees; subtasks and nested subtasks; priority levels; custom statuses; start and due dates; recurring tasks; labels and tags; custom fields; checklists; comments; threaded replies; @mentions; watchers and followers; attachments; activity history; dependencies; blocked and blocking markers; parent-child links; time estimates; actual time; bulk edit; archive and restore; task keys and direct links; cross-project relationships; approval workflows; search, filter and sort.

### D. Project views
List; board; calendar; timeline; Gantt; table; workload; dashboard; my tasks; backlog; roadmap. All views read the same task records. Switching views must not duplicate tasks. Drag and drop must save. Filters and sorting must work. Loading and empty states must exist.

### E. Collaboration
Task and project discussions; comments; threads; @mentions; notifications; direct messages; team chat; file sharing; activity feed; announcements; meeting notes; automatic check-ins; presence; read and unread states; notification preferences; email notifications.

### F. Documents and knowledge
Rich-text editor with headings, tables, lists and code blocks; images and file embeds; document comments; permissions and sharing; version history; templates; wikis and knowledge bases; search; link to projects and tasks; PDF export; document approvals; archival.

### G. Automation
Triggers: task created, updated, status changed, priority changed, assigned, due date near, overdue, completed, form submitted, approval granted.
Actions: assign, change status, change priority, set due date, add label, create task, send notification, update project.
Must have: conditions, multiple actions, scheduled jobs, enable and disable, execution history, failure reporting, permission check, loop guard, retry limit, rate limit. No decorative automation UI.

### H. Dashboards and reporting
Personal, team, project and executive dashboards; active and completed projects; overdue tasks; tasks by status and priority; progress and health; workload; team output; time reports; estimates vs actual; milestone tracking; risk reports; custom widgets with bar, line, pie and number charts; date-range filters; CSV and PDF export. All numbers must come from real data.

### I. Time and resources
Start and stop timers; manual entries; time logs; timesheets and approvals; estimates vs actual; capacity; workload; availability; allocation; over-allocation warnings; no overlapping or duplicate active timers.

### J. Forms and requests
Custom forms; required fields; dropdowns; conditional fields; file upload; public and internal forms; submissions; auto task or ticket creation; categories and routing; assignees; approval step and history.

### K. Search and navigation
Global search over projects, tasks, documents, tickets and people; advanced filters; multiple conditions; sort; saved filters; recent items; favourites; pinned items; keyboard shortcuts; command palette; quick task create; breadcrumbs. Results must respect permissions.

### L. Integrations and extensibility
Google Calendar, Outlook, Google Drive, Dropbox, Slack, Microsoft Teams, GitHub, GitLab, Bitbucket, inbound email, webhooks, REST API and tokens, Trello import, CSV and Excel import, CSV, PDF and JSON export, workspace import. Mark clearly what is real and what needs server keys. Do not fake an integration.

### M. AI
Project plans; task breakdown; priority suggestions; summaries; status reports; risk detection; workload suggestions; discussion summaries; natural-language workspace questions; meeting action items; automation suggestions. AI must use real workspace data, respect permissions and ask for confirmation before changing records. State clearly when rule-based fallback is used.

### N. Security and administration
Auth; password reset; 2FA; sessions; RBAC; company and project permissions; validation; secure file upload; CSRF, XSS and injection safety; rate limits; audit logs; soft delete and restore; backups; data export; error handling; responsive and accessible UI.

## Compare with the market leaders

Use these as lessons, not features to copy blindly:

- Trello: simple visual boards a new user understands in minutes.
- ClickUp: many tools in one place, so users do not need five apps.
- Asana: goals, portfolios and status, so managers see if goals are met.
- Monday.com: flexible boards, columns and workflows for different departments.
- Jira: sprints, backlog, epics, releases, velocity and burndown for technical teams.
- Linear: fast issue creation, shortcuts, cycles, triage and clean speed.
- Basecamp: messages, chat, files, check-ins and calendars tied to the project.

## Work in stages

1. Inspect the repo: apps, models, migrations, routes, pages, components, tests.
2. Write the feature matrix: Feature | Status | Evidence | Gap | Priority (P0, P1, P2).
3. List structural risks: security, data, performance, duplicate logic, missing tests.
4. Write an ordered plan with affected files and any destructive change called out first.
5. Implement the top P0 and P1 gaps that are real. Do not stop at the report.
6. Check each change: focused tests, `python manage.py check`, `npm run build`, and a browser check for UI work.
7. Report: what existed, what was missing, what changed, files, migrations, checks run with results, what is left.

## Priorities

- P0: broken or missing basics. Auth, permissions, company isolation, workspaces, projects, complete tasks, board, list, calendar, comments, attachments, notifications, search, core dashboard, responsive UI, data integrity.
- P1: competitive features. Timeline and Gantt, dependencies, milestones, custom fields, documents, knowledge base, automation, forms, approvals, time tracking, workload, reports, templates, portfolios, import and export.
- P2: differentiation. Deeper AI, saved AI reports, risk trends, offline mobile cache, app directory, public API, advanced approvals.

## UI standards

Mature SaaS feel with a plain, consistent look. Clear hierarchy, good spacing, strong sidebar, fast task creation, useful empty states, clear loading and error states, keyboard and screen-reader support, responsive desktop, tablet and mobile.

Avoid purple gradients, decorative gradients, oversized pill buttons, emoji icons, fake metrics or reviews, generic AI copy, and dead controls. Every control must do real work.

## Stop conditions

- Do not rebuild a feature that already passes the evidence check.
- Do not add fake data or placeholder pages.
- Do not skip or weaken a test to make it pass.
- If a gap needs real keys, macOS or a deployment step, say so and leave a clear note. Do not fake it.
