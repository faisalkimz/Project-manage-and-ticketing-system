# PRODUCT AUDIT — DECEMBER 2026
## Evidence-based audit of the existing application

**Scope:** the code as it stands on branch `main`, commit `69ac35d`.
**Method:** direct inspection of models, serializers, views, URLs, pages and tests. No file was changed for this audit.
**Status labels:**
- **FULLY** — backend, API and UI work, with persistence and permissions.
- **PARTIAL** — some layer is missing or limited.
- **UI ONLY** — the screen exists, but it is not backed by real data or actions.
- **BROKEN** — present but does not work as expected.
- **MISSING** — no implementation.

---

## 1. What exists

| Area | Apps / files | State |
|---|---|---|
| Backend | 14 Django apps, 8,035 lines of models/views/urls/serializers | Working, tested |
| Frontend | 30 pages, 13 components, React 19 + Vite + Tailwind | Working, builds |
| Database | 13 apps with migrations, SQLite in dev | Working |
| Tests | 208 tests in 13 test files | `Ran 208 tests ... OK (skipped=2)` on 12 Dec 2026 |

---

## 2. Feature matrix

### A. Workspace and organisation

| Feature | Status | Evidence |
|---|---|---|
| Enterprise (tenant) | FULLY | `users/models.py:Enterprise`, every scoped queryset uses `enterprise_id` |
| Teams and departments | FULLY | `Team` model, `TeamViewSet`, `/team` page |
| Workspaces | PARTIAL | `Workspace` model + `WorkspaceViewSet`; `/workspace/:id` route exists but is not in the sidebar. Only the owner changes or deletes a workspace, and members must come from the owner's company (18 December 2026). |
| Projects | FULLY | `ProjectViewSet`, `projects_for()` visibility rule |
| Folders for projects | PARTIAL | Only `Project.parent_project` and `Program`; no project folder tree |
| Project templates | FULLY | `save_as_template`, `create_from_template` |
| Members | FULLY | `Project.members`, `add_member` action |
| Member removal | MISSING | No `remove_member` action; only `add_member` |
| Guests | PARTIAL | `GUEST` role and public ticket portal; no per-project guest scope |
| Roles | PARTIAL | One `User.role` field for the whole company; no per-project role (viewer / editor / admin) |
| Audit history | FULLY | `activity.AuditLog`, `Project.recent_activity`, `users/<id>/activity/` |
| Workspace settings | FULLY | `EnterpriseSettingsView`, `/settings` |
| Soft delete / restore | FULLY | Project, task, ticket, document, wiki page and comment deletes keep the rows and hide them from normal queries; `deleted` and `restore` actions exist for each, with company-isolation tests (19 December 2026). The frontend now has a Trash page at `/trash` that lists deleted items for all six item types and lets users restore them (21 December 2026). |

### B. Project management

| Feature | Status | Evidence |
|---|---|---|
| Project CRUD | FULLY | `ProjectViewSet` |
| Description and objectives | FULLY | `description`, `ProjectGoal` |
| Owner | FULLY | `created_by` |
| Dates, status, health | FULLY | `start_date`, `end_date`, `status`, `health_status` |
| Progress | FULLY | `reports/project_health` |
| Milestones | FULLY | `Milestone`, `MilestoneViewSet` |
| Deliverables | PARTIAL | Model and API; little UI |
| Sprints and capacity | FULLY | `Sprint`, `SprintCapacity`, retro, `start_sprint` / `complete_sprint` |
| Releases | PARTIAL | `Release` model and API; no page section found |
| Dependencies between projects | FULLY | `Project.dependencies`, `toggle_dependency`; loops are refused and a link must point to a project the caller can open (18 December 2026) |
| Budget and cost | MISSING | No model |
| Risks and issues register | MISSING | Only the AI risk endpoint; no stored risk records |
| Baselines and critical path | MISSING | Not modelled |
| Project approvals | MISSING | Only timesheet approvals exist |
| Portfolios and programs | FULLY | `Portfolio`, `Program`, `/portfolios`, `portfolio_report` |
| Archive | FULLY | `archive` / `unarchive` |

### C. Task management

| Feature | Status | Evidence |
|---|---|---|
| CRUD, duplicate, bulk | FULLY | `TaskViewSet`, `duplicate`, `bulk_operation` |
| Subtasks | FULLY | `parent_task`, subtree filtering in the UI |
| Multiple assignees | FULLY | `Task.assignees` M2M |
| Rich text description | FULLY | `RichTextEditor.jsx` |
| Priority | FULLY | 4 levels |
| Custom statuses | **PARTIAL** | Wired on 12 December 2026: a task takes a status of its own project, and a done column counts as done in the project, sprint and milestone stats. Reports, dashboards, team workload and due-date reminders also count a custom done column as done (18 December 2026). |
| Start and due dates | FULLY | `start_date`, `due_date` |
| Recurring tasks | FULLY | Next task is created by `run_recurring_tasks` at `next_recurrence`, and at once when a task is marked DONE |
| Labels and tags | FULLY | `Tag` scoped to company |
| Custom fields | FULLY | `CustomFieldDefinition` + `Task.custom_fields` JSON |
| Checklists | FULLY | `TaskChecklistItem`, toggle action |
| Attachments | FULLY | `activity.Attachment`, protected media |
| Comments and threads | FULLY | `Comment.parent`, `@mentions` |
| Watchers | FULLY | `Task.watchers`, `toggle_watch` |
| Activity history | FULLY | `AuditLog` + `TaskHistory` |
| Dependencies | PARTIAL | M2M exists, no cycle check and no "blocked" state |
| Estimates | FULLY | `estimated_hours`, `story_points` |
| Actual time | FULLY | `TimeEntry` |
| Human task key | MISSING | No `PRJ-12` identifier; only numeric ids |
| Task approval workflow | MISSING | No model or endpoint |
| Per-task permission | PARTIAL | Task delete and bulk delete need a project admin or manager role or the task assignee (18 December 2026). Edit rights are still per project. A project viewer is read-only for releases, checklist items, custom fields, goals, risks, sprints, milestones, statuses and retros (18 December 2026). Task actions (mark done, snooze, duplicate, acknowledge), CSV import, template apply and project visibility change also need a project writer (18 December 2026). Ticket convert-to-task and auto-escalate need a project writer role, and only a requester, assignee or manager can delete a ticket (18 December 2026). |

### D. Views

| View | Status | Evidence |
|---|---|---|
| Board (drag and drop) | FULLY | `onDrop` → PATCH `/projects/tasks/:id/` |
| List | FULLY | Project tab |
| Calendar | FULLY | `CalendarView.jsx`, with `.ics` export |
| Timeline / Gantt | FULLY | `GanttChart.jsx`, drag to reschedule |
| Table | FULLY | `TaskTableView.jsx` |
| Workload | FULLY | Workload tab + `reports/workload` |
| Roadmap, overview, grid, mind map, whiteboard | PARTIAL | Tabs exist; slide-based, not all data-driven |
| My tasks | PARTIAL | Dashboard filter only, not a dedicated page |
| Backlog | FULLY | Backlog handling in `ProjectDetails.jsx` and `Jira.jsx` |
| Saved views | FULLY | `SavedView` model, used in `Jira.jsx` and search. A shared view is visible inside its owner's company only (18 December 2026). |
| One shared data source | FULLY | All views read `Task` records |

**Maintainability risk:** `ProjectDetails.jsx` is 6,466 lines with 10 view modes. This is the single largest technical debt item.

### E. Collaboration

| Feature | Status | Evidence |
|---|---|---|
| Comments and threads | FULLY | `activity` app |
| Mentions | FULLY | `_process_mentions` in `activity/views.py` |
| Notifications | FULLY | `Notification`, SSE pulse |
| Direct messages | FULLY | `DirectMessage` + `/messages`. Only the sender edits or deletes a message (18 December 2026). |
| Team chat | FULLY | `ChatMessage` with visibility filter. Only the sender or a company admin edits or deletes a message (18 December 2026). |
| Announcements | FULLY | `Announcement`. Posting needs a project writer role (18 December 2026). |
| Activity feed | FULLY | `universal-timeline` endpoint |
| Read and unread | FULLY | `is_read` on notifications and DMs |
| Presence | MISSING | — |
| Meeting notes, check-ins | MISSING | — |
| Email alerts | PARTIAL | `EmailAlert` + queue + worker; needs a running scheduler and an SMTP account |

### F. Documents and knowledge

| Feature | Status | Evidence |
|---|---|---|
| Wiki pages and versions | FULLY | `WikiPage`, `WikiPageVersion`, restore. Pinning and restoring a version need author or editor rights (18 December 2026). |
| Document vault, versions, permissions | FULLY | `Document`, `create_version`, `allowed_users` |
| Folders | PARTIAL | `Folder` model; project folders only |
| Rich text editor | FULLY | `RichTextEditor.jsx` |
| Document comments | MISSING | Comments are not wired to `Document` |
| Document approval | MISSING | — |
| Export to PDF | MISSING | PDF export exists for reports only |
| Collaborative editing | MISSING | — |

### G. Automation

| Feature | Status | Evidence |
|---|---|---|
| Rules with triggers and actions | FULLY | `WorkflowRule`, `automation/views.py` |
| Trigger-action execution | FULLY | `automation/signals.py` fires `CREATED`, `UPDATED`, `STATUS_CHANGE`, `ASSIGNMENT` (single and list assignees) and `COMMENT_ADDED`. `DUE_DATE_APPROACHING` runs from the `run_due_date_automations` command, which `run_scheduler` calls every 15 minutes. `WEBHOOK` is still inbound-only. |
| Conditions | PARTIAL | `evaluate_conditions` compares exact equality only |
| Actions | PARTIAL | `update_status`, `assign_to`, `send_notification`, `trigger_webhook`. No create-task, due-date or priority action. |
| Scheduled rules | FULLY | `run-scheduled` action |
| Execution history | FULLY | `WorkflowExecution` |
| Webhooks | FULLY | SSRF-safe delivery, redirects refused, logs, retries |
| Enable and disable | FULLY | `toggle_active` |
| Permission-aware execution | FULLY | Rules are company-scoped. A rule runs only when its creator can still read and write the target item (18 December 2026). A viewer, a removed member, a deactivated user or a person from another company gets a skipped execution log. |
| Loop prevention | FULLY | A depth guard in `automation/utils.py` stops a save made by an action from running the rules again. Rate and volume limits are still missing. |
| Async execution | MISSING | Rules run inside the request that saved the task. A slow webhook slows the save. |

### H. Dashboards and reports

| Feature | Status | Evidence |
|---|---|---|
| Dashboard stats and KPIs | FULLY | `reports/dashboard_stats`, `kpis` |
| Health, burndown, burnup, velocity | FULLY | `reports/views.py` |
| Workload | FULLY | `reports/workload` |
| CSV export | FULLY | `export_csv`, with CSV-injection guard |
| PDF export | FULLY | `export_pdf` (ReportLab) |
| Custom dashboard | PARTIAL | `CustomDashboard.jsx` + `Report` model |
| Scheduled reports | PARTIAL | `ScheduledReport` model; no worker command found that sends them |
| Date-range filters | PARTIAL | Only some endpoints |
| All numbers from real data | FULLY | No mock values found (search for `Math.random` found only the toast id) |
| Query cost | RISK | `project_health` runs per-project queries in a loop |

### I. Time and resources

| Feature | Status | Evidence |
|---|---|---|
| Timer, manual entry | FULLY | `start_timer`, `stop_timer`, `log_manual` |
| Overlapping timers blocked | FULLY | A running timer is stopped before a new one starts |
| Entry edit and delete | FULLY | Owner or manager only |
| Approvals | FULLY | `approve` / `reject`, `/approvals` page |
| Schedules and holidays | FULLY | `WorkSchedule`, `ResourceHoliday` |
| CSV export | FULLY | `export-csv` |
| Overlapping manual entries | PARTIAL | Not checked for hand-entered times |
| Timesheet period submission | MISSING | Approval is per entry, not per week |
| Forecast and capacity planning | PARTIAL | Capacity of a sprint only |

### J. Forms and requests

| Feature | Status | Evidence |
|---|---|---|
| Form builder | MISSING | No model, app or URL |
| Form submissions → task | MISSING | — |
| Public request form | PARTIAL | `public_submit` on tickets and `/portal`, with a 5/hour throttle |
| Approval workflows | MISSING | Only timesheets |

This is a clear gap. A form builder is the cheapest way to win IT, HR and procurement teams.

### K. Search and navigation

| Feature | Status | Evidence |
|---|---|---|
| Global search | FULLY | `search/views.py` across projects, tasks, tickets, users, documents, wiki |
| Natural-language filters | FULLY | `_parse_nl_intent` |
| Command palette | FULLY | Ctrl/Cmd+K in `App.jsx`, `GlobalSearch.jsx` |
| Project-scoped search | FULLY | `project_id` |
| Saved searches | FULLY | `SavedView` |
| Favourites | PARTIAL | Starred projects only |
| Recent items | MISSING | — |
| Multi-condition filter builder | MISSING | Single query string only |
| Result permission safety | PARTIAL | Documents use `is_public`, not project visibility |

### L. Integrations and API

| Feature | Status | Evidence |
|---|---|---|
| OAuth connection records | PARTIAL | `OAuthConnection`, `/users/oauth/`. Stores tokens; no sync job exists. |
| GitHub, GitLab, Slack sync | PARTIAL | GitHub and GitLab issue sync works with tests. Google Calendar and Outlook task sync (open due tasks become events, updates and removals are synced, token refresh is supported) is available at `/api/integrations/calendars/` and in the Integrations page (18 December 2026). Slack sends alerts through an incoming webhook. Google Drive, Dropbox, Teams and Bitbucket are not built. |
| Slack message send | FULLY | `send_slack` with an incoming webhook |
| Outgoing webhooks | FULLY | `Webhook` + logs + retry |
| Inbound email to ticket | FULLY | `inbound-email`, `InboundEmail` dedupe |
| CSV task import | FULLY | `import-csv` |
| Trello / Jira / Excel import | FULLY | Trello board JSON, Jira CSV and Excel .xlsx import. Excel can add tasks to an existing project, or create projects and tasks together from Projects and Tasks sheets. Duplicate tasks are skipped by title, description and due date; duplicate projects are skipped by name among the caller's accessible projects. Company-isolation and role tests cover both imports (19 December 2026). |
| Public API tokens | MISSING | JWT only; no per-user API keys |
| API docs | FULLY | Swagger at `/api/docs/` |

### M. AI

| Feature | Status | Evidence |
|---|---|---|
| Provider integration | FULLY | OpenAI or Gemini through `OPENAI_API_KEY` / `GEMINI_API_KEY` |
| No-key behaviour | PARTIAL | Falls back to a template summary. This is honest, but the output is not real AI. |
| Summaries, breakdown, risk, retro, workload | FULLY | `ai_assistant/services.py` |
| Record-changing actions | PARTIAL | Subtask creation only, no confirmation step |
| Workspace question answering | MISSING | No retrieval over documents or tasks |
| Prompt templates and logs | FULLY | `AIPromptTemplate`, `AIRequestLog` with tokens |

### N. Security and administration

| Feature | Status | Evidence |
|---|---|---|
| JWT auth | FULLY | SimpleJWT, 1-day access token |
| Tenant isolation | FULLY | `projects_for`, `tickets_for`, `visible_content_filter`, tests |
| RBAC | PARTIAL | Company-wide role only |
| 2FA | FULLY | Setup, verify, disable, backup codes |
| Social login | PARTIAL | `SocialLoginView`; depends on external provider keys |
| SSO (OIDC / SAML) | PARTIAL | Config fields only (`sso_enabled`, `sso_provider`, `sso_metadata`); no login flow |
| SCIM | FULLY | `/users/scim/v2/Users` |
| Session management | FULLY | `UserSession`, revoke |
| IP allowlist | FULLY | Per user and per enterprise |
| Rate limiting | PARTIAL | Only `public_submit` |
| File protection | FULLY | `protected_media` checks visibility |
| CSV injection | FULLY | `safe_csv_row` |
| Webhook SSRF | FULLY | `automation/net.py` |
| Password reset | FULLY | Request + confirm pages |
| Soft delete | FULLY | Projects, tasks, tickets, documents, wiki pages and comments; the frontend Trash page at `/trash` lists and restores all six item types (21 December 2026) |
| Data export of a whole workspace | FULLY | `GET /api/users/workspace-export/` downloads one JSON file with the caller's accessible projects, tasks, tickets, documents, wiki pages, comments, time entries and other records. Another company's records, private projects the caller cannot read and secrets are excluded (18 December 2026). A download button is in Settings under Data Export. |

---

## 3. Broken or risky items, highest first

1. ~~**Automation triggers are silent for some trigger types.**~~ Fixed on 12 December 2026: `ASSIGNMENT`, `COMMENT_ADDED` and `DUE_DATE_APPROACHING` now fire, and a rule can no longer re-trigger itself.
2. ~~**Custom statuses cannot be used.**~~ Fixed on 12 December 2026: `Task.status` holds a custom status of its own project, checked by the serializer. `ProjectStatus.category` says what a column means, so a done column counts as done. Still open: the `reports` app and `ai_assistant` count only `DONE`.
3. **Automation runs inside the request.** A slow webhook blocks the save, and an action that saves the same object can re-trigger the rule.
4. ~~**No member removal.**~~ Fixed on 12 December 2026: `remove_member` and `set-member-role`, with per-project roles (viewer, member, manager, admin). A viewer cannot change tasks. The members screen does not show the new buttons yet.
5. **`ProjectDetails.jsx` is 6,466 lines.** This slows any future change and risks regressions.
6. **No general API rate limit.** Only the public ticket form is throttled.
7. **Document search leaks by `is_public`.** A document attached to a private project with `is_public=True` is searchable by anyone in the company.
8. **SSO is configuration only.** The UI implies SSO works.
9. ~~**`next_recurrence` is dead data.**~~ Fixed on 18 December 2026: `next_recurrence` is the due date of the next card. `run_recurring_tasks` (scheduler, every 15 minutes) creates the next card when that date arrives, also when nobody marks the task DONE. Marking a card DONE still creates the next card at once.
10. **Dev database is SQLite** and two mail-queue migrations are not applied on this machine.

---

## 4. Missing features that competitors treat as standard

| Gap | Competitor baseline | Effort |
|---|---|---|
| Form builder → task / ticket | ClickUp, Asana, Monday | Medium |
| Custom task statuses per project (wired) | Jira, Linear, Monday | Small |
| Project budgets, costs, risks | ClickUp, Monday, Asana | Medium |
| Task keys (`PRJ-12`) and deep links | Jira, Linear | Small |
| Per-project roles | all | Medium |
| Real SSO login (OIDC/SAML) | all enterprise tiers | Medium |
| Public API keys and webhooks for users | Jira, Linear, ClickUp | Small |
| Recent items, multi-filter builder | Linear, Jira | Small |
| Document comments and PDF export | ClickUp | Small |
| Presence and live cursors | ClickUp, Monday | Large |
| GitHub sync (issue ↔ task) | Jira, Linear | Large |
| Full workspace export or importer | all | Medium |
| Mobile app | all | Large |

---

## 5. Suggested order of work

**P0 — make what exists honest and safe (1–2 weeks)**
1. ~~Fire the missing automation triggers and add a guard against re-entry.~~ Done on 12 December 2026.
2. ~~Wire `ProjectStatus` into tasks.~~ Done on 12 December 2026. Follow-up: teach `reports` and `ai_assistant` about custom done columns.
3. ~~Add `remove_member` and per-project roles.~~ Done on 12 December 2026. Follow-up: add the remove button and role picker to the members screen.
4. Add a general throttle and fix the document search visibility rule.
5. Run the mail migrations and the scheduler; document it in `SETUP.md`.

**P1 — close the competitive gaps (4–8 weeks)**
6. Form builder with submissions that create tasks or tickets.
7. Task keys, recent items, multi-condition filters.
8. Project risks, budget fields, date-range reports.
9. Real SSO login flow.
10. Split `ProjectDetails.jsx` into modules per view.
11. Document comments, PDF export, scheduled report delivery.

**P2 — differentiation (after P1)**
12. GitHub / GitLab sync, Trello / Jira import.
13. AI workspace Q&A over real data, with confirmation for writes.
14. Presence and live collaboration.

---

## 6. Score

| Dimension | Score |
|---|---|
| Core task management | 8/10 |
| Project planning | 7/10 |
| Views | 8/10 |
| Collaboration | 7/10 |
| Automation | 5/10 (engine exists, triggers are incomplete) |
| Reporting | 8/10 |
| Time tracking | 8/10 |
| Ticketing and SLA | 9/10 |
| Knowledge base | 7/10 |
| Search | 7/10 |
| Integrations | 3/10 |
| AI | 6/10 |
| Enterprise readiness | 6/10 |
| UX consistency | 7/10 |
| Maintainability | 4/10 |

**Weighted view:** the product is a genuine mid-market platform. It is not behind on features as much as on finishing: several subsystems are built but only half-connected. Finishing those beats adding new modules.

---

## 7. What this audit did not check

- No browser run. Page behaviour, responsiveness and accessibility were read from code, not seen.
- PDF, mail and AI output were not generated.
- No load test.
- Competitor scores are qualitative, not measured.

---

## 8. Test suite

208 tests in 13 apps: users 40, tickets 41, automation 32, projects 22, activity 14, knowledge 13, notifications 12, ai_assistant 10, collaboration 9, timetracking 6, reports 4, search 3, audit 0.

Full run on 12 December 2026: `manage.py test` → 208 tests, OK, 2 skipped, exit 0, 180 seconds.

Gaps in coverage: the audit app has no tests and no test covers a custom status on a task. `AutomationTriggerTests` now covers the assignment, comment and due-date triggers and the loop guard.
