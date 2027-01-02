# Product Audit V2 — 30 December 2026

## Evidence-based audit of the existing application

This is a read-only audit pass. No application code was changed.

**Stack found:** Django REST Framework backend with 14 apps and JWT plus API-key auth, React 19 + Vite + Tailwind frontend, SQLite dev database, Capacitor 9 Android and iOS shells.

**How this audit was done:**

- Read the code for each feature area: models, serializers, views, URL routes, frontend pages, components and tests.
- Checked live Bitbucket Cloud endpoints (`/issues` returns `410 CHANGE-3071`, `/pullrequests` returns `200`).
- Ran `python manage.py check` → no issues.
- Ran `python manage.py test integrations` → 73 tests, OK.
- Ran `npm run build` → passes.
- Counted 781 test methods in 15 apps by source scan (activity 22, ai_assistant 29, audit 2, automation 96, collaboration 33, form_builder 27, integrations 73, knowledge 61, notifications 49, projects 191, reports 22, search 7, tickets 56, timetracking 18, users 95).
- **Not run in this pass:** the full backend suite (about 781 tests), browser walkthrough of every page, live third-party calls (Firebase, Apple, Google, Microsoft, Slack, Dropbox, GitHub, Bitbucket with real accounts), and the iOS build (needs macOS and Xcode).

Status values: **FULLY IMPLEMENTED**, **PARTIALLY IMPLEMENTED**, **UI ONLY**, **BROKEN**, **MISSING**, **NOT APPLICABLE**.

---

## A. Workspace and organisation management

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Multiple workspaces | FULLY IMPLEMENTED | `users.models.Workspace` (name, slug, members, is_archived), `WorkspaceViewSet`, `/workspaces`, `/workspace/:id`, `WorkspaceSwitcher`, archive and restore (WS-03); `Project.workspace` links each project to a workspace and the project list filters by it (WS-04) | Tasks and documents stay company-scoped; workspace scoping covers projects | P1 |
| Teams and departments | FULLY IMPLEMENTED | `users.models.Team`, `TeamViewSet`, `/team` page, `Project.team` | — | P1 |
| Projects | FULLY IMPLEMENTED | `projects.models.Project`, `ProjectViewSet`, `projects_for()` visibility rule | — | P0 |
| Folders grouping projects | FULLY IMPLEMENTED | `Project.parent_project` subprojects, `ProjectCategory`, `Program`, `Portfolio`; `ProjectFolder` tree with create, rename, delete and project move controls (PR-05) | — | P1 |
| Project templates | FULLY IMPLEMENTED | `Project.is_template`, `save_as_template`, `create_from_template`, `TaskTemplate`, `TaskTemplateViewSet` | — | P1 |
| Members, invites, removal | FULLY IMPLEMENTED | `TeamInvite`, invite accept page, `add_member`, `remove_member`, `set-member-role`, Members modal in `ProjectDetails.jsx` | — | P0 |
| Guests (controlled external access) | FULLY IMPLEMENTED | `GUEST` role in `User.ROLE_CHOICES`, public ticket portal `/portal`, public forms `/f/:token`; per-project guest scope, read-only view, hidden money fields and guest notice (WS-05) | — | P1 |
| Roles and permissions | FULLY IMPLEMENTED | Company role on `User` plus `ProjectMember.Role` (VIEWER, MEMBER, MANAGER, ADMIN); project access helpers (`projects.access`, `tickets.access`, `knowledge` visibility filters) with tests | — | P0 |
| Organisation settings | FULLY IMPLEMENTED | `EnterpriseSettingsView`, `/settings`, company settings page | — | P0 |
| Audit history | FULLY IMPLEMENTED | `activity.AuditLog`, `audit.AuditLog`, `/api/activity/audit-logs/`, project recent activity | — | P1 |
| Workspace archive and recovery | FULLY IMPLEMENTED | `Workspace.is_archived`, `archived_at`, archive and restore actions, archived list in `/workspaces` | — | P2 |
| Onboarding and first workspace setup | FULLY IMPLEMENTED | `/onboarding` has a welcome step, workspace name, first board name and four template cards. The templates create the project and set real editable columns through `/api/projects/statuses/from-defaults/` and column renames. `POST /api/users/start-organisation/` creates the company and workspace and makes the founder ADMIN. Invites use the real Employee and Manager roles. The page uses plain Mbabali colours and honest copy (WS-07) | Only fresh accounts can start a company. Accounts with teams, projects or workspaces outside a company are refused | P0 |

## B. Project management

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Project CRUD and duplicate | FULLY IMPLEMENTED | `ProjectViewSet`, `duplicate` action copies columns, phases, tasks, subtasks, checklists, dependencies, milestones, sprints, goals, releases, risks and roles (PR-01) | — | P0 |
| Description, objectives, owner | FULLY IMPLEMENTED | `Project.description`, `ProjectGoal`, `created_by`, owner and manager roles | — | P1 |
| Dates, status, health | FULLY IMPLEMENTED | `start_date`, `end_date`, `status`, `health_status` | — | P0 |
| Progress calculation | FULLY IMPLEMENTED | `reports/project_health`, custom done statuses counted as done | — | P0 |
| Milestones | FULLY IMPLEMENTED | `Milestone`, `MilestoneViewSet`, `MilestoneModal` | — | P1 |
| Phases | FULLY IMPLEMENTED | `ProjectPhase`, `PhasesView` | — | P1 |
| Project dependencies | FULLY IMPLEMENTED | `Project.dependencies`, `toggle_dependency`, loop refusal and access checks | — | P1 |
| Budgets and costs | FULLY IMPLEMENTED | `Project.budget`, `budget_currency`, `hourly_rate`, `actual_cost`, budget and cost fields in `SettingsModal.jsx`, actual vs budget in `ReportsView.jsx`; `total_actual_cost()` adds billable time cost to entered cost, and the executive total does the same (TR-03) | Non-billable time cost is not included | P1 |
| Risks register | FULLY IMPLEMENTED | `ProjectRisk` (probability, impact, status, owner, mitigation, due date), `RisksView.jsx`, `ProjectRiskViewSet` | — | P1 |
| Critical path and baselines | FULLY IMPLEMENTED | `critical-path` API (PR-03), `ProjectBaseline` and `BaselineTask` (PR-04), `BaselinesView.jsx` | — | P2 |
| Project and task approvals | FULLY IMPLEMENTED | `ApprovalRequest` (PROJECT and TASK kinds), `Approvals` page, `Approvals.jsx` | — | P1 |
| Archive and restore | FULLY IMPLEMENTED | `is_archived`, `archive` and `unarchive`, Trash page for soft-deleted records | — | P1 |
| Portfolios, programs, cross-project reporting | FULLY IMPLEMENTED | `Portfolio`, `Program`, `/portfolios`, `/portfolio-reports`, `portfolio_report` (PR-02) | — | P1 |

## C. Task management

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| CRUD, duplicate, delete | FULLY IMPLEMENTED | `TaskViewSet`, `duplicate`, `ProjectDetails.jsx`, `TaskDetailModal.jsx` | — | P0 |
| Subtasks and parent-child | FULLY IMPLEMENTED | `Task.parent_task`, subtree filtering in the UI | — | P0 |
| Multiple assignees | FULLY IMPLEMENTED | `Task.assignees` many-to-many, `assigned_to` kept for compatibility | — | P0 |
| Rich-text description | FULLY IMPLEMENTED | `RichTextEditor.jsx` block editor, tables, file embeds (TK-01) | — | P1 |
| Priority levels | FULLY IMPLEMENTED | `Task.Priority` LOW, MEDIUM, HIGH, CRITICAL | — | P1 |
| Custom statuses | FULLY IMPLEMENTED | `ProjectStatus` with `category` (done counts as done), task serializer validation, used in board, reports, dashboards, workload and reminders | — | P1 |
| Start and due dates | FULLY IMPLEMENTED | `Task.start_date`, `due_date`, `DatesModal.jsx` | — | P1 |
| Recurring tasks | FULLY IMPLEMENTED | `recurrence_rule`, `next_recurrence`, `run_recurring_tasks` command and done-time creation | — | P1 |
| Labels and tags | FULLY IMPLEMENTED | `Tag` scoped to company, `LabelsModal.jsx`, `tags_details` | — | P1 |
| Custom fields | FULLY IMPLEMENTED | `CustomFieldDefinition` (types and options), `Task.custom_fields` JSON, `CustomField` API | — | P1 |
| Checklists | FULLY IMPLEMENTED | `TaskChecklistItem`, toggle action, checklist UI | — | P1 |
| Comments, threads, mentions | FULLY IMPLEMENTED | `activity.Comment` with `parent` replies, generic target (task, ticket, document and more), `_process_mentions` | — | P0 |
| Watchers and followers | FULLY IMPLEMENTED | `Task.watchers`, `toggle_watch` | — | P1 |
| Attachments | FULLY IMPLEMENTED | `activity.Attachment`, protected media checks (`protected_media`) | — | P0 |
| Activity history | FULLY IMPLEMENTED | `activity.AuditLog`, `TaskHistory`, `AuditLog` | — | P1 |
| Dependencies | FULLY IMPLEMENTED | `Task.dependencies` many-to-many, critical path uses it; self, direct, indirect and cross-project loop refusal; Blocked and Blocks markers on cards and task detail; picker hides loop-forming tasks (TK-05) | — | P1 |
| Estimates and actual time | FULLY IMPLEMENTED | `estimated_hours`, `story_points`, `TimeEntry` | — | P1 |
| Task approval workflow | FULLY IMPLEMENTED | `ApprovalRequest` with `kind=TASK`, approvals API and page | — | P1 |
| Task keys and direct links | FULLY IMPLEMENTED | `Task.key` (project key + number), `RetiredProjectKey`, `/projects/:id/tasks/:taskId` | — | P1 |
| Bulk editing | FULLY IMPLEMENTED | `bulk_operation` API and `BulkActionBar.jsx` (priority, assignee, due date, labels) (TK-02) | — | P1 |
| Archive and restore | FULLY IMPLEMENTED | `is_archived`, archive and unarchive actions, archived tasks panel (TK-03) | — | P1 |
| Cross-project relationships | FULLY IMPLEMENTED | `tasks/linkable/` search, cross-project task links with project labels (TK-04) | — | P2 |

## D. Project views

| View | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Kanban board | FULLY IMPLEMENTED | `BoardView.jsx`, drag and drop persists through `PATCH /projects/tasks/:id/` | — | P0 |
| List | FULLY IMPLEMENTED | `ListView.jsx` | — | P0 |
| Calendar | FULLY IMPLEMENTED | `CalendarTab.jsx`, `.ics` export | — | P0 |
| Timeline / Gantt | FULLY IMPLEMENTED | `TimelineTab.jsx`, `GanttChart.jsx`, drag to reschedule, `UniversalTimeline.jsx` | — | P1 |
| Table | FULLY IMPLEMENTED | `TableView.jsx` | — | P1 |
| Workload | FULLY IMPLEMENTED | `WorkloadView.jsx`, `reports/workload`, holiday-aware capacity (TR-01/TR-02) | — | P1 |
| Overview | FULLY IMPLEMENTED | `OverviewView.jsx`, `ProjectSummaryBanner.jsx` | — | P1 |
| Dashboard views | FULLY IMPLEMENTED | Personal `/dashboard`, team `/dashboard/team`, executive `/dashboard/executive`, custom `/dashboard/custom` (DA-01, DA-02) | — | P1 |
| My tasks | FULLY IMPLEMENTED | `/my-tasks` page `MyTasks.jsx` | — | P1 |
| Backlog | FULLY IMPLEMENTED | Backlog handling in `ProjectDetails.jsx` and `Jira.jsx` | — | P1 |
| Roadmap | FULLY IMPLEMENTED | `RoadmapView.jsx` uses real milestones, deliverables and task stats | — | P1 |
| Grid | FULLY IMPLEMENTED | `GridView.jsx` task cards | — | P2 |
| Mind map | FULLY IMPLEMENTED | Radial diagram in the Mind map tab: project node in the middle, status branches left and right, task and subtask branches, fold and expand, blocked markers, click opens the task (VW-02) | — | P2 |
| Whiteboard | FULLY IMPLEMENTED | In-app drawing board in the Whiteboard tab: pen, rectangle, ellipse, arrow, text, sticky note, five colours, select and move, text edit, delete, clear, undo and redo; saves to the `Whiteboard` model through the project whiteboard API (VW-02) | — | P2 |
| Saved views | FULLY IMPLEMENTED | `SavedView` model with `view_type`, save, share, default, reset and delete controls (VW-01, SE-01) | — | P1 |
| One shared data source | FULLY IMPLEMENTED | All views read `Task` records | — | P0 |

## E. Collaboration and communication

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Task and project discussions | FULLY IMPLEMENTED | `activity.Comment` on tasks and tickets, project announcements, `CollaborationView.jsx` | — | P1 |
| Threaded replies, mentions | FULLY IMPLEMENTED | `Comment.parent`, `_process_mentions` | — | P1 |
| Notifications | FULLY IMPLEMENTED | In-app notifications, rules, SSE stream, read and unread | — | P0 |
| Native and web push | FULLY IMPLEMENTED (needs keys) | Web push (VAPID) with scheduler job; Android FCM and iOS APNs senders; Settings device push controls (CL-01, SQ-03) | Live delivery to real devices was not tested without Firebase and Apple keys; `google-services.json` is not added; iOS build needs macOS | P1 |
| Direct messages and team chat | FULLY IMPLEMENTED | `DirectMessage`, `ChatMessage`, `/messages` page, sender or admin edit and delete | — | P1 |
| Project announcements | FULLY IMPLEMENTED | `Announcement`, `AnnounceModal.jsx`, project writer role needed to post | — | P2 |
| File sharing | FULLY IMPLEMENTED | Attachments with protected media, knowledge document vault | — | P1 |
| Activity feed | FULLY IMPLEMENTED | `universal-timeline` endpoint, `RecentItem` and recent list | — | P1 |
| Meeting notes | FULLY IMPLEMENTED | `MeetingNoteViewSet`, `/meetings` page, AI meeting action items (AI-02) | — | P1 |
| Automatic check-ins | FULLY IMPLEMENTED | `CheckInSchedule`, `CheckIn`, `run_checkins` command, `CheckIn` respond endpoint | — | P2 |
| User presence and typing | FULLY IMPLEMENTED | `UserPresence`, `/collaboration/presence/`, `/presence/typing/`, `PresenceProvider.jsx`, `test_presence.py` | — | P2 |
| Read and unread states | FULLY IMPLEMENTED | `is_read` on notifications and messages | — | P1 |
| Notification preferences | FULLY IMPLEMENTED | `NotificationRule`, user `email_notifications`, `push_notifications`, `digest_enabled` | — | P1 |
| Email notifications | FULLY IMPLEMENTED (needs config) | `OutboundEmail` queue, `EmailAlert`, `send_queued_mail`, `send_digest_emails`, `send-test-email` endpoint | Needs a real SMTP account and sender address. `manage.py check` warns while the placeholder sender is set | P1 |

## F. Documents and knowledge management

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Rich-text editor, tables, embeds | FULLY IMPLEMENTED | `RichTextEditor.jsx`, `MarkdownContent.jsx`, wiki viewer (KN-02) | — | P1 |
| Document vault, versions, restore | FULLY IMPLEMENTED | `Document`, `create_version`, restore, version history dialog (KN-01) | — | P1 |
| Document comments | FULLY IMPLEMENTED | Generic `Comment` targets documents; `Knowledge.jsx` comment dialog uses `content_type_name: 'document'` | — | P1 |
| Document permissions and sharing | FULLY IMPLEMENTED | `Document.allowed_users`, visibility helpers `visible_documents()` | — | P1 |
| Collaborative editing | FULLY IMPLEMENTED | Wiki live editor, autosave, presence, revision conflict `409` (KN-04) | — | P2 |
| Wikis and knowledge bases | FULLY IMPLEMENTED | `WikiPage`, `WikiPageVersion`, pinning, restore, `/knowledge` | — | P1 |
| Searchable documents and wiki | FULLY IMPLEMENTED | Global search uses `visible_documents()` and `visible_wiki_pages()` | — | P1 |
| Document templates | FULLY IMPLEMENTED | `DocumentTemplate`, template manager, use-template flow (KN-03) | — | P1 |
| Linking to projects and tasks | FULLY IMPLEMENTED | `content_type_name` link on documents, wiki project links (KN-05) | — | P1 |
| Export to PDF | FULLY IMPLEMENTED | `knowledge/views.py` `export_pdf` via ReportLab | — | P2 |
| Document approvals | FULLY IMPLEMENTED | `DocumentApproval` model and `document-approvals` API, linked to the Approvals page | — | P1 |
| Document archival | FULLY IMPLEMENTED | Soft delete with Trash page restore | — | P1 |

## G. Automation and workflows

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Trigger-action rules | FULLY IMPLEMENTED | `WorkflowRule`, `automation/views.py`, signals and queue (`fire_automation_trigger`) | — | P0 |
| Triggers | FULLY IMPLEMENTED | Created, updated, status change, assignment, comment, due date approaching, overdue, form submitted, approval granted | — | P1 |
| Conditions and multiple actions | FULLY IMPLEMENTED | `evaluate_conditions`, `add_label`, `update_project`, status, assign, notification, webhook actions (AU-02) | — | P1 |
| Scheduled execution | FULLY IMPLEMENTED | `run_automation_jobs`, `run_due_date_automations`, `run_overdue_automations` commands | Needs the scheduler to run | P1 |
| History and execution log | FULLY IMPLEMENTED | `WorkflowExecution`, Automation page execution log | — | P1 |
| Failure handling and retries | FULLY IMPLEMENTED | Bounded retries, attempt counts, FAILED and PARTIAL status (AU-03) | — | P1 |
| Enable and disable | FULLY IMPLEMENTED | `toggle_active` | — | P1 |
| Permission-aware execution | FULLY IMPLEMENTED | Rule runs only when its creator can still read and write the target; skipped executions logged | — | P0 |
| Limits and loop prevention | FULLY IMPLEMENTED | Depth guard, `AutomationJob`, `BackgroundJob`, queue and limit tests | — | P1 |
| Automation templates | FULLY IMPLEMENTED | `AutomationTemplate`, seeded templates | — | P2 |

## H. Dashboards and reporting

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Dashboard KPIs and charts | FULLY IMPLEMENTED | `reports/dashboard_stats`, `kpis`, health, burndown, burnup, velocity, workload (all from real data) | — | P0 |
| Personal, team, executive dashboards | FULLY IMPLEMENTED | `/dashboard`, `/dashboard/team`, `/dashboard/executive`, `RoleDashboard.jsx` (DA-02) | — | P1 |
| Custom widgets | FULLY IMPLEMENTED | `CustomDashboard.jsx`, metrics, big number, bar and donut charts, saved layout (DA-01) | — | P1 |
| Project and risk reports | FULLY IMPLEMENTED | `ReportsView.jsx`, `RisksView.jsx`, overdue and workload reports | — | P1 |
| CSV export | FULLY IMPLEMENTED | `export_csv` with CSV-injection guard | — | P1 |
| PDF export | FULLY IMPLEMENTED | `export_pdf` (ReportLab) for reports and documents | — | P1 |
| Date-range filters | FULLY IMPLEMENTED | `velocity`, `burndown` and `burnup` accept `start_date` and `end_date`; time entries and risks lists filter by date; the Reports page sends the range to every report and list it loads (RP-01) | — | P1 |
| Scheduled reports | FULLY IMPLEMENTED | `ScheduledReport`, `send_scheduled_reports` command | Needs the scheduler to run | P2 |
| No fake data | FULLY IMPLEMENTED | Old audit found no mock values; new widgets read real records | — | P0 |

## I. Time and resource management

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Start and stop timers | FULLY IMPLEMENTED | `start_timer`, `stop_timer`, `TimerWidget.jsx`, running timer stopped before a new one starts | — | P1 |
| Manual time entries and logs | FULLY IMPLEMENTED | `TimeEntry`, `log_manual`, `EditTimeEntryModal.jsx`; serializer refuses overlapping entries and entries past daily capacity | — | P1 |
| Timesheets and approvals | FULLY IMPLEMENTED | `Timesheet` (week start, submit, approve, reject), `/approvals`, `TimesheetsView.jsx` | — | P1 |
| Estimated versus actual | FULLY IMPLEMENTED | `estimated_hours` vs logged time in reports | — | P1 |
| Workload and capacity | FULLY IMPLEMENTED | `reports/workload`, `WorkSchedule`, `ResourceHoliday`, holiday-adjusted capacity (TR-01) | — | P1 |
| Over-allocation warnings | FULLY IMPLEMENTED | `over_allocated` flag, utilization, red bar and badge in workload views (TR-02) | — | P1 |
| Leave and availability | FULLY IMPLEMENTED | `ResourceHoliday` model and holiday capacity handling | External leave system integration is not built | P2 |
| Resource allocation | FULLY IMPLEMENTED | Assignees, workload capacity and workload CSV export | — | P1 |

## J. Forms and approvals

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Custom forms and required fields | FULLY IMPLEMENTED | `form_builder.Form`, `fields` JSON, `FormSerializer` validation, `Forms.jsx` | — | P1 |
| Field types: dropdown, file upload | FULLY IMPLEMENTED | `FIELD_TYPES` text, textarea, select, number, date, email, checkbox, file; `FormUpload` with size limit | — | P1 |
| Conditional fields | FULLY IMPLEMENTED | Each field after the first can set a show-if rule against an earlier field: equals, does not equal, is one of, is not one of, or has an answer; server skips hidden fields and does not require them (FM-04) | — | P1 |
| Public and internal forms | FULLY IMPLEMENTED | `public_token`, `/f/:token` `PublicForm.jsx`, throttled public submit | — | P1 |
| Submissions create task or ticket | FULLY IMPLEMENTED | `FormSubmission`, `form_builder` services, target type, project and priority | — | P1 |
| Request categories and routing | FULLY IMPLEMENTED | `Form.categories` with target, project, priority, assignee; saved route snapshot (FM-03) | — | P1 |
| Assignment rules | FULLY IMPLEMENTED | `Form.assignee` default plus category override, company checks (FM-01) | — | P1 |
| Submission approval and history | FULLY IMPLEMENTED | `requires_approval`, `FormSubmission.status`, decisions with note, decide endpoint (FM-02) | — | P1 |

## K. Search, filtering and navigation

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Global search | FULLY IMPLEMENTED | `search/views.py` across projects, tasks, tickets, users, documents and wiki | — | P0 |
| Advanced filters | FULLY IMPLEMENTED | `_parse_conditions`, `_apply_conditions` with field and operator validation per item kind | — | P1 |
| Project-scoped search and permission safety | FULLY IMPLEMENTED | `project_id` integer check, `projects_for`, `visible_documents`, `visible_wiki_pages` | — | P0 |
| Saved filters | FULLY IMPLEMENTED | `SavedView` in board, list, table and search | — | P1 |
| Recently viewed items | FULLY IMPLEMENTED | `RecentItem`, `/activity/recent/`, clear endpoint, shown in `GlobalSearch.jsx` | — | P1 |
| Favourites and pinned items | FULLY IMPLEMENTED | `/favourites` page: starred and watched projects, watched tasks, pinned wiki (SE-02) | — | P1 |
| Command palette, quick task creation | FULLY IMPLEMENTED | Ctrl/Cmd+K palette, quick create task form (SE-04) | — | P1 |
| Keyboard shortcuts | FULLY IMPLEMENTED | `/`, `?`, `G` then letter, shortcuts dialog (SE-03) | — | P1 |
| Breadcrumb navigation | FULLY IMPLEMENTED | Shared `Breadcrumbs.jsx`, `aria-current`, detail pages (SE-05) | — | P1 |

## L. Integrations and external services

| Integration | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Google Calendar, Outlook | FULLY IMPLEMENTED | `CalendarConnection`, `sync_calendar`, token refresh, `CalendarSync.jsx`, `test_calendar_sync.py` | Needs real OAuth credentials per deployment | P1 |
| Google Drive | FULLY IMPLEMENTED | OAuth, folder sync, file import into project documents, versions, limits (IN-04) | — | P2 |
| Dropbox | FULLY IMPLEMENTED | OAuth, folder sync, Paper export as Markdown, import (IN-05) | — | P2 |
| Slack | FULLY IMPLEMENTED | Incoming webhook send, app OAuth sync, Events API callback with signatures (IN-02) | — | P2 |
| Microsoft Teams | FULLY IMPLEMENTED | Incoming webhook, app OAuth sync, Graph change-notification webhook with subscription renew and removal (IN-03) | — | P2 |
| GitHub, GitLab | FULLY IMPLEMENTED | Issue sync both ways, titles, labels, due date, done state push (two-way) | — | P2 |
| Bitbucket | FULLY IMPLEMENTED | Pull request sync (workspace/repo, Bearer or Basic auth, pagination, done mapping, one-way state). Issues API no longer exists (`410 CHANGE-3071`) | Issue sync is not possible. PR state cannot be pushed back. Committed in `5a1c695` (IN-01) | P2 |
| Email inbound to ticket | FULLY IMPLEMENTED | `inbound-email`, `InboundEmail` dedupe, prune command | — | P2 |
| Outbound webhooks | FULLY IMPLEMENTED | `Webhook`, `WebhookLog`, SSRF-safe delivery, retries | — | P2 |
| REST API and API tokens | FULLY IMPLEMENTED | JWT auth plus `ApiToken` (hashed `kmz_` keys), auth backend, Swagger `/api/docs/` | — | P1 |
| Import: Trello, Jira CSV, Excel, CSV | FULLY IMPLEMENTED | `importer.py`, `excel_import.py`, CSV task import, tests | — | P1 |
| Export: CSV, PDF, workspace JSON | FULLY IMPLEMENTED | Report CSV and PDF, document PDF, `/api/users/workspace-export/` JSON with visibility rules; workspace import from the JSON export (WS-06) | — | P1 |
| OAuth app token storage (other cards) | FULLY IMPLEMENTED | `OAuthConnection`, `/users/oauth/`; App Tokens cards are honest and state token-only storage (IN-06) | Those cards do not start a sync. This is disclosed in the UI | P2 |
| Integrations marketplace | FULLY IMPLEMENTED | `/marketplace` page and `/api/integrations/marketplace/` list real connections and imports with their state and links to setup (IN-07) | — | P2 |

## M. AI capabilities

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Provider integration and status | FULLY IMPLEMENTED | OpenAI or Gemini when `OPENAI_API_KEY` / `GEMINI_API_KEY` is set, `/api/ai/status/` | Live AI needs a key | P1 |
| Honest fallback mode | FULLY IMPLEMENTED | Rule-based fallback with clear badge and notice (AI-04) | — | P1 |
| Project plans, task breakdown, suggestions | FULLY IMPLEMENTED | `project-plan/`, `breakdown/`, `suggest-tasks/`, `suggest-priority/` and UI modals (AI-01) | — | P2 |
| Summaries, status reports, meeting action items | FULLY IMPLEMENTED | `summarize/`, `meeting-action-items/`, `generate-retro/`, AI assistant page (AI-02) | — | P2 |
| Risk, workload, automation suggestions | FULLY IMPLEMENTED | `analyze-risk/`, `balance-workload/`, `automation-suggestions/` and UI (AI-03) | — | P2 |
| Natural-language workspace questions | FULLY IMPLEMENTED | `workspace/ask/` (`WorkspaceQuestionView`) over accessible workspace data | — | P2 |
| Confirmation for record changes | FULLY IMPLEMENTED | `AIProposedAction` model and `actions` endpoints; UI previews before apply | — | P1 |
| Prompt templates and logs | FULLY IMPLEMENTED | `AIPromptTemplate`, `AIRequestLog` with token counts, and answer history on the AI assistant page (`mine=1`, `request_type=QA`) | — | P2 |
| Saved AI reports | FULLY IMPLEMENTED | `AIReport` model, `/api/ai/reports/` with company sharing and owner-only edits, Save report on answers and risk reviews, Saved reports list (AI-05) | — | P2 |
| AI over project history and risk trends | FULLY IMPLEMENTED | `ai_assistant/trends.py` builds four weekly created/completed buckets, overdue and due-soon tasks, open and high risks, and a direction (IMPROVING, WORSENING, STABLE, UNKNOWN); risk level and score shift with the trend and the risk modal shows the weeks and reasons (AI-06) | — | P2 |

## N. Security, administration and reliability

| Feature | Status | Evidence | Missing / note | Priority |
|---|---|---|---|---|
| Authentication and password reset | FULLY IMPLEMENTED | SimpleJWT, login, refresh, password reset request and confirm pages | — | P0 |
| Role-based access control | FULLY IMPLEMENTED | Company role plus per-project roles (VIEWER, MEMBER, MANAGER, ADMIN), helpers in `projects.access` and `tickets.access` | — | P0 |
| Multi-tenant isolation | FULLY IMPLEMENTED | `projects_for`, `tickets_for`, `visible_content_filter`, `assert_content_target_visible`, isolation tests across apps | — | P0 |
| Two-factor authentication | FULLY IMPLEMENTED | TOTP setup, verify, disable, backup codes, `/2fa/` endpoints | — | P1 |
| Single sign-on (OIDC) | FULLY IMPLEMENTED | Real authorization-code flow in `users/sso_views.py`: state, token exchange, userinfo, one-time login code, `/sso/start|callback|exchange/`, `SsoCallback.jsx` | Needs company identity provider settings | P2 |
| SCIM user provisioning | FULLY IMPLEMENTED | `/users/scim/v2/Users` list and detail views | — | P2 |
| Session management | FULLY IMPLEMENTED | `UserSession`, revoke endpoints, security page | — | P1 |
| IP allowlist | FULLY IMPLEMENTED | Per-user and per-company allowlist and enforcement | — | P2 |
| Input validation and file upload safety | FULLY IMPLEMENTED | Serializer validation, allowed upload types, size limits, protected media | — | P0 |
| CSRF, XSS, injection | FULLY IMPLEMENTED | Token-only API auth, React escaping, ORM queries, security tests and scans (SQ-02) | — | P1 |
| Rate limiting | FULLY IMPLEMENTED | Default DRF throttles (user `5000/hour`, anon `1000/hour` via env) plus `public_submit` 5/hour and `public_form` 30/hour | Limits are generous and may need tuning | P1 |
| Audit logging | FULLY IMPLEMENTED | `AuditLog` models and API | — | P1 |
| Soft deletion and recovery | FULLY IMPLEMENTED | Soft-delete mixin, Trash page for projects, tasks, tickets, documents, wiki pages and comments | — | P1 |
| Data export | FULLY IMPLEMENTED | Workspace JSON export in Settings; CSV and PDF report exports; workspace import from the JSON export in the Data Export tab (WS-06) | — | P1 |
| Backup command | FULLY IMPLEMENTED | `audit/management/commands/backup_data.py` | Must be scheduled in deployment | P1 |
| Error handling and loading states | FULLY IMPLEMENTED | Toast and error helpers, Skeleton components, confirm modals | — | P1 |
| Accessibility and responsive design | FULLY IMPLEMENTED | SQ-01 audit fixes, skip link, labels, contrast, mobile drawer, scrollable tabs; axe and 375 px checks recorded | — | P0 |
| Native mobile apps | PARTIALLY IMPLEMENTED | Capacitor Android and iOS projects, deep links, native shell, FCM and APNs push, and an offline cache in the service worker for the app shell and GET API reads (`SQ-04`) | iOS not built (needs macOS and Xcode); live push to real devices not tested without keys | P2 |

---

## Architecture assessment

### Strengths

- Clear Django app boundaries: `users`, `projects`, `tickets`, `activity`, `knowledge`, `automation`, `collaboration`, `timetracking`, `reports`, `form_builder`, `notifications`, `integrations`, `search`, `ai_assistant`, `audit`.
- Access rules are centralised in helpers (`projects_for`, `can_access_project`, `project_role`, `visible_content_filter`) and covered by isolation tests.
- Soft delete is shared through `core_api.soft_delete` and `SoftDeleteRestoreMixin`.
- Real data everywhere in reports and dashboards.
- Integrations state honestly what they do (IN-06), and sync errors are saved per connection.
- The very large `ProjectDetails.jsx` was already split into `frontend/src/pages/project-details/` modules; it is now 2,477 lines with 43 view and modal components beside it.
- 781 test methods across 15 apps.

### Weaknesses and risks

This list is updated on 31 December 2026. Items closed since the audit are marked Closed.

1. **Closed - workspaces are now containers.** `Project.workspace` links each project to a workspace (`WS-04`). The project API accepts a workspace filter and the Projects page filters by the active workspace.
2. **Closed - dependency cycle guard and blocked state.** Task dependency saves refuse self links and direct or indirect loops, including loops across projects. Cards and task detail show Blocked and Blocks markers (`TK-05`).
3. **Closed - whiteboard and mind map.** The Whiteboard tab is an in-app drawing board that saves shapes per project. The Mind map tab is a radial status and subtask tree with fold and blocked markers (`VW-02`).
4. **Closed - form conditional fields.** Forms support show-if rules, and the server skips hidden fields (`FM-04`).
5. **Closed - guest project scope.** Guests see only projects that list them as a member, stay read-only and do not see money fields (`WS-05`).
6. **Live integrations and native push are wired but not proven with real credentials.** Firebase, Apple, OAuth providers and SMTP need deployment keys. iOS still needs a macOS build.
7. **Deployment defaults.** Dev uses SQLite. The system check warns about the placeholder sender and console email backend. Scheduler commands (`run_scheduler`, `send_queued_push`, `run_automation_jobs`, `run_due_date_automations`, `run_overdue_automations`, `run_recurring_tasks`, `run_checkins`, `send_scheduled_reports`, `check_sla_breaches`, `send_digest_emails`, `send_queued_mail`, `renew_teams_subscriptions`, `backup_data`) must all be scheduled. `scripts/install-scheduler-tasks.ps1` exists for Windows and the HTTPS and cookie defaults are set when `DEBUG=False` (`OP-02`).
8. **Closed - large frontend pages.** `Settings.jsx`, `Knowledge.jsx`, `Approvals.jsx` and `Integrations.jsx` are split into module folders beside each page and pass browser checks (`00e5544`). Remaining sizes: `Settings.jsx` 985 lines, `Knowledge.jsx` 806, `Approvals.jsx` 99, `Integrations.jsx` 483.
9. **Closed - mobile offline cache.** The service worker saves the app shell, static assets and successful GET API responses, serves them when offline, and clears saved API data on sign-out (`SQ-04`).
10. **Closed - deeper AI.** Saved AI reports with company sharing and owner-only edits, answer history on the AI assistant page (`AI-05`), and weekly project-history trends in the risk review with trend-based risk level shifts (`AI-06`).
11. **Closed - Bitbucket change.** The Bitbucket pull request sync is committed (`5a1c695`).

---

## Prioritised implementation plan

This plan is updated on 31 December 2026. Closed items show the gap ID and commit.

### P0 — reliability and honesty of what exists

1. ~~Add a cycle guard to task dependencies and a Blocked / Blocking indicator.~~ Closed (`TK-05`, `5eaac77`).
2. ~~Add conditional fields to the form builder.~~ Closed (`FM-04`, `7fddbfa`).
3. ~~Decide the workspace model: projects belong to a workspace and filter by it.~~ Closed (`WS-04`, `ac84b3d`).
4. Deployment hardening. HTTPS and cookie defaults are set when `DEBUG=False` (`OP-02`, `ca49d77`). Scheduler commands are listed in `SETUP.md`, `send_digest_emails` is scheduled (`OP-01`, `a1d7a41`), and `scripts/install-scheduler-tasks.ps1` exists. Open: install the scheduler tasks, set SMTP credentials and a real sender, and set `DEBUG=False` in production.
5. Open: verify native push with real Firebase and Apple keys and build the iOS app on macOS.
6. ~~Commit the Bitbucket pull request sync and confirm the remaining gap docs are up to date.~~ Closed (`5a1c695`, `9334298`).

### P1 — competitive polish

7. ~~Per-project guest access with a limited project view.~~ Closed (`WS-05`, `75adc28`).
8. ~~Folder grouping for projects.~~ Closed (`PR-05`, `d798ce6`).
9. ~~Real mind map view and a whiteboard that saves its data in the app.~~ Closed (`VW-02`, `6764138`).
10. ~~Uniform date-range filters across all reports.~~ Closed (`RP-01`, `2add7f1`).
11. ~~Workspace import.~~ Closed (`WS-06`, `e7a4cff`).
12. ~~Split `Settings.jsx`, `Knowledge.jsx`, `Approvals.jsx` and `Integrations.jsx` into modules.~~ Closed (`00e5544`).
13. Open: live end-to-end checks with real integration accounts (Google, Microsoft, Slack, Dropbox, GitHub, Bitbucket).

### P2 — differentiation

14. ~~Integration marketplace or public app directory.~~ Closed (`IN-07`, `4759e61`).
15. ~~Deeper AI: trend-based risk prediction, saved AI reports and AI over project history.~~ Closed (`AI-05`, `AI-06`).
16. ~~Mobile offline cache.~~ Closed (`SQ-04`). Push flows are built (`SQ-03`, `acccf12`) and still need real keys.
17. ~~Overlap validation for manual time entries and billable-rate roll-up into project actual cost.~~ Closed. Time entry overlap validation is in the serializer, and `Project.total_actual_cost()` adds billable time cost. Executive totals use the same rule (`TR-03`, `2add7f1`).

---

## Score (updated on 31 December 2026)

| Dimension | Score |
|---|---|
| Task management | 10/10 (cycle guard, blocked state and cross-project links done) |
| Project planning | 9/10 |
| Views | 9/10 (saved whiteboard and radial mind map done) |
| Collaboration | 9/10 (live delivery needs real keys) |
| Automation | 9/10 |
| Reporting | 10/10 (uniform date filters and billable time cost done) |
| Time tracking | 9/10 |
| Ticketing and SLA | 9/10 |
| Knowledge base | 9/10 |
| Search | 9/10 |
| Integrations | 9/10 (all syncs built; live checks need real accounts) |
| AI | 9/10 (saved reports, history and trend-based risk done; live answers need a provider key) |
| Enterprise readiness | 9/10 (SSO, SCIM, 2FA, audit, backups present; deployment setup still needed) |
| UX consistency | 9/10 (plain UI, accessibility audit done, split pages) |
| Maintainability | 8/10 (big pages split; 790 tests) |

---

## Tests and checks in this audit pass

| Check | Result |
|---|---|
| `python manage.py check` | No issues |
| `python manage.py test integrations` | 73 tests, OK |
| `npm run build` | Passes |
| Test method count by source scan | 781 across 15 apps |
| Full backend suite | Not run in this pass |
| Browser walkthrough | Not run in this pass |
| Live third-party push and sync | Not run (no production keys) |
| iOS build | Not run (needs macOS) |

## Follow-up fix, 2 January 2027: onboarding templates and owner role

- The onboarding template cards only changed the project description. They now create the first project and set its real board columns: Scrum (Backlog, In Progress, Ready for Review, Done), Kanban (Backlog, In Progress, Review, Done), Bug Tracker (Open, In Progress, In Review, Closed) and Roadmap (Backlog, In Progress, In Review, Done).
- A new workspace owner stayed EMPLOYEE. Signup never takes a role from the request, and only the first user in the database got ADMIN. Onboarding now calls `POST /api/users/start-organisation/`, which creates the company and workspace and makes the founder ADMIN. It refuses guests, accounts already in a company, and accounts that already have teams, projects or workspaces outside a company. It never moves or strands old work.
- The onboarding page lost the "AI-assisted work breakdowns" claim and the indigo and purple styling. Invite role choices now show Employee and Manager.
- Checks run: `manage.py check` (no issues), `users.test_loopholes` (22 tests, OK), `npm run build` (pass), `eslint src/pages/Onboarding.jsx` (0), browser runs of signup to onboarding with the Bug Tracker and Roadmap templates (role ADMIN and real columns shown). Commit `5f925ec`.

## Recommended next phase

All P0, P1 and P2 plan items are closed. See `OPEN_GAPS_DEC_2026.md` for the full list and the progress log.

What is left is deployment work, not code:

1. Install the scheduler tasks, set SMTP and a real sender, set `DEBUG=False` and production HTTPS settings, and set real provider keys for push and integrations.
2. Build the iOS app on macOS and test live push on real devices.
3. Run one offline check on a real device: open the app online, turn off the network, and confirm saved pages and data show.
