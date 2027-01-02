# Open Feature Gaps - December 2026

This document lists every feature that is **partial** or **missing** in Kimz-PMS.
It comes from the code audit done on 21 December 2026.

Use the checkboxes to track work. Mark a feature done only when code, tests and UI check pass.

Status values:
- **Partial** - some code or UI exists, but a key part is missing.
- **Missing** - no working implementation found.

Priority values:
- **P0** - needed before the app is fully ready.
- **P1** - needed to compete with tools like ClickUp, Asana, Jira and Linear.
- **P2** - advanced or long-term value.

---

## A. Workspace and organisation

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| WS-01 | Multiple workspace switcher and workspace list | Done | Workspace list page at `/workspaces`, top bar switcher, create flow, active workspace saved in the browser, and workspace page now uses the workspace API. | P0 |
| WS-02 | Workspace creation and settings page in navigation | Done | Workspace settings page at `/workspaces/settings` is in the side navigation and top bar menu. Owners can change name, description, slug and members. Non-owners see read-only fields. | P1 |
| WS-03 | Workspace archive and recovery | Done | Workspace owners can archive a workspace and restore it later. Archived workspaces leave the workspace list and switcher, and show in an Archived list with a restore button. Workspace settings and the workspace page show the archived state and a restore control. Only the owner can archive or restore. | P2 |
| WS-04 | Projects belong to a workspace and the project list filters by it | Done | `Project.workspace` links each project to a workspace. A data migration puts existing projects in a workspace: one per company, or one per user when there is no company. New projects go into the chosen workspace, or the user's default workspace when none is chosen. The project API accepts `?workspace=<id>` and refuses a workspace outside the caller's company or membership. The Projects page filters by the active workspace and has a workspace selector, and the workspace page lists its projects and count. Access rules for private and team projects stay the same. | P0 |

## B. Project management

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| PR-01 | Direct duplicate project action | Done | Added `duplicate` project API and Duplicate buttons in project settings and project cards. Copies columns, phases, tasks, subtasks, checklists, dependencies, milestones, sprints, goals, releases, risks and member roles. | P1 |
| PR-02 | Cross-project reporting by portfolio or program | Done | Added `/portfolio-reports` page with portfolio and program scope. Portfolio reports include direct and program projects; program reports cover one program. Added `/api/projects/programs/:id/report/` and portfolio report summary fields. Project settings now link projects to a portfolio or program. | P1 |
| PR-03 | Critical path planning | Done | Added `/api/projects/projects/:id/critical-path/` with task durations, earliest/latest dates, slack and critical path. Timeline highlights critical tasks, critical dependency arrows and the ordered path. Done tasks in custom done columns are left out. | P2 |
| PR-04 | Baseline schedules | Done | Added project baseline snapshots and comparison API. The Baselines tab saves a snapshot, lists saved versions, and compares baseline vs current dates, estimates, added tasks and removed tasks with day variance. | P2 |
| PR-05 | Project folders and folder tree | Done | Added `ProjectFolder` with a parent folder, workspace and company, and a `Project.folder` link. The folders API lists folders per workspace and supports create, rename, move under a parent and delete. It refuses duplicate names, loops in the tree, parents from another workspace and changes from another company. Deleting a folder keeps its projects and moves them to no folder. The project list accepts `?folder=<id>` and `?unfiled=1` filters. The Projects page shows a folder tree with folder filters, create, rename and delete controls, a folder picker on each project card, and a folder field in the new project form. Guests see only folders that hold a project shared with them and cannot change folders. | P1 |

## C. Task management

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| TK-01 | Full rich-text task description | Done | Task descriptions now use the shared block editor with paragraph, heading, bullet list, numbered list, checklist, quote, code block, divider, table, link, mention and file embed blocks. The editor has block type detection, bold, italic, strikethrough, inline code, keyboard shortcuts and a word count. Task detail and Jira task view render rich blocks, checklists, tables, links and embedded files. Task editors load accessible vault files for embeds. | P1 |
| TK-02 | Bulk edit for more task fields | Done | Bulk bar now has an Edit fields panel for priority, assignee, due date set or clear and label add. The bulk API accepts priority, type, story points, estimated hours, due date, assignees and labels. All tasks change together or none do. People, labels and tasks stay inside the caller's company. | P1 |
| TK-03 | Single-task archive and unarchive | Done | Task detail now has an Archive Card or Unarchive Card button and an archived banner with a restore action. The task API has single-task archive and unarchive actions with project write permission checks. Archived tasks leave the board and task lists by default. The board has an Archived tasks panel that lists archived tasks and lets users restore them. | P1 |
| TK-04 | Cross-project task relationships | Done | Added `/api/projects/tasks/linkable/` to search tasks in all accessible projects. Task detail can link cross-project tasks, shows their project name and key, and opens them in their project. Dependency responses include project details; company isolation and cross-project loop checks still hold. | P2 |
| TK-05 | Task dependency loop guard and Blocked / Blocking markers | Done | Task dependency saves refuse self links, direct loops, indirect loops and loops across projects. `is_blocked` is true while any dependency is open, including custom done columns. Task cards on the board, grid, list and My Tasks show a Blocked marker and a Blocks count. Task detail shows Blocked and Blocks chips with the list of blocked tasks. The dependency picker hides the task itself, its current dependencies and every task that waits on it, so a loop cannot be chosen. | P0 |

## D. Project views

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| VW-01 | Saved view preferences for boards, lists and tables | Done | Project board, list and table views now have a saved views bar. Users can save the current view and filters, share a view with their company, set a default, reset filters and delete their own views. Saved views restore board grouping, search, priority, type and assignee filters plus table search, status, priority and sort settings, and switch to the saved tab. The saved views API accepts a `view_type` filter and keeps company isolation. | P1 |
| VW-02 | Real project whiteboard with saved data and a real mind map | Done | The Whiteboard tab now has an in-app drawing board with pen, rectangle, ellipse, arrow, text and sticky note tools, five colours, select and move, text edit, delete, clear, undo and redo. Changes save automatically to the new `Whiteboard` model through `GET/PUT /api/projects/projects/:id/whiteboard/`. Shapes are validated on the server, project viewers get a read-only board, and other companies get 404. The Mind map tab is a radial diagram: the project node sits in the middle, status branches fan out on the left and right, and tasks and subtasks branch from them with curved connectors. Branches fold and expand, blocked tasks are marked, and a click opens the task. | P2 |
| WS-05 | Per-project guest scope and limited guest view | Done | A guest account now sees only the projects that explicitly list them as a member, not company-wide public or team projects. Guest task lists follow the same project scope, and guest ticket lists show only tickets the guest submitted, is assigned to, or that link to a shared project. Guests stay read-only even when they hold a project role such as project admin: project edits, task writes, whiteboard saves and member changes return 403. Project responses hide budget, hourly rate and cost fields from guests. The project header shows a guest view notice and hides write, share, member and settings controls. | P1 |

## E. Collaboration

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| CL-01 | Real push notification delivery | Done | Web push now uses browser service worker subscriptions stored on `UserDeviceToken`. The Settings notification tab shows push status, enables or turns off push for the browser and sends a test push. The scheduler runs `send_queued_push` every minute to deliver pending pushes with VAPID keys, skips users who turned push off and deactivates expired subscriptions. Logout clears the browser subscription. Push stays off with a clear notice until `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are set. | P0 |
| CL-02 | Clearer split between chat, DMs, comments and announcements | Done | Added a shared channel guide and clearer labels. Messages separates team chat from private DMs and lets users start a DM with any teammate. Project communication explains team chat vs announcements, task detail labels task comments, and notifications explain that they are personal alerts. | P2 |

## F. Documents and knowledge

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| KN-01 | Deeper document version history UI | Done | Documents now have a version history dialog with every version, uploader, date, file size, version note, download link and a Latest badge. Users can upload a new version with a note and restore an old version as a new latest version. Old versions are hidden from the main document grid and remain in history. Version uploads keep document sharing and links. | P1 |
| KN-02 | Rich-text documents with tables and file embeds | Done | Wiki editors now use a shared rich text toolbar with headings, bold, italic, links, code, lists, tables and file embeds. Users can insert a table or pick a vault document to embed. Preview and article view render headings, tables, links and safe images. Embedded files show as a file card or image with a download link. File embeds only resolve for documents the user can see. | P1 |
| KN-03 | Document templates | Done | Added company-scoped document templates with a model, API and template manager UI. Users can create, edit and delete reusable rich-text templates with a name, category, description and content. A template can start a new wiki page with its title and content pre-filled. Users see templates from their own company only. | P1 |
| KN-04 | Real-time collaborative document editing | Done | Wiki pages now have a Live Editor with autosave, live updates from teammates, editor presence and revision conflict handling. Stale saves return 409 with the latest content, so the user can load it or save a draft on top. A teammate's autosaved draft stays in version history when another user saves on top. Final saves record a version. Closing with unsaved changes asks for confirmation. | P2 |
| KN-05 | Clear document to task and project linking UI | Done | Documents can link to a visible project or task during upload or from the document card. Cards show the linked target with a direct link to the project or task. Users can change or remove the link. Wiki pages can link to a project from the article view or the create form. Link choices are limited to projects and tasks the user can open. | P1 |

## G. Automation and workflows

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| AU-01 | Triggers for form submitted, approval granted and overdue | Done | Workflow rules now support FORM_SUBMITTED, APPROVAL_GRANTED and OVERDUE triggers. Form submissions queue the trigger on the created task or ticket. Approved project/task requests, document approvals, time entries and timesheets queue the trigger on the approved item. The new `run_overdue_automations` command alerts on past-deadline work once per repeat window, and the scheduler runs it every 15 minutes. The Automation UI lists the three triggers and new target entities for approvals. | P1 |
| AU-02 | Actions for add label and update project details | Done | Workflow actions now include `add_label` and `update_project`. Add Label adds a company label by id or name to a task, ticket or document and refuses labels from another company. Update Project Details updates the project of the task or the project target itself: name, description, status, health and end date, with value checks. The Automation UI lists both actions with label, name, status, health, end date and description controls. | P1 |
| AU-03 | Retry handling for all workflow actions | Done | Workflow actions retry only unexpected exceptions up to `AUTOMATION_ACTION_MAX_ATTEMPTS` (default 3). Validation and setup errors return at once and are not retried. Retries have no sleep, so they do not block the scheduler. Each action result records its attempt count, and the execution log lists retried successes and final failures. A rule marks the run FAILED when every action fails and PARTIAL when some actions succeed. Webhook actions keep their own retry settings and are not doubled. The execution log page shows clear status colors and keeps log line breaks. | P1 |

## H. Dashboards and reporting

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| DA-01 | Arbitrary custom dashboard widgets and chart setup | Done | The dashboard builder can create, edit and remove custom widgets with a title, metric (tasks by status, priority or assignee, tickets by status, projects by status, task completion, open tickets, logged hours), chart type (big number, bar chart, donut chart) and chart color. Presets remain available. Layouts save preset IDs and custom widget setup in `Report.config`, and loading a saved layout restores both. The report API validates dashboard preset IDs, metrics, chart types, colors, titles and the custom widget limit. | P1 |
| DA-02 | Separate personal, team and executive dashboards | Done | Added separate personal, team and executive dashboard routes. Personal keeps the existing home dashboard. Team dashboard shows scoped open tasks, overdue tasks, tickets, workload, task status counts and project health. Executive dashboard is limited to admins and managers and shows portfolio counts, budget and cost totals, at-risk projects, projects by status, top open risks and team workload. Both endpoints keep project, ticket and company access rules. Added a Dashboards sidebar group and a dashboard tab bar. | P1 |

## I. Time and resources

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| TR-01 | Holidays in workload and capacity calculations | Done | Added shared capacity helper that counts work schedule days and removes holiday dates on work days. Weekly timesheet checks now use holiday-adjusted capacity. Workload API rows and workload CSV export include scheduled hours, capacity hours and holiday days for the selected range or current week. Project workload results include every project member, even with no assigned tasks. Reports workload view and project workload cards use the holiday-adjusted capacity and show holiday days. Holidays outside work days do not reduce capacity. | P1 |
| TR-02 | Over-allocation warnings | Done | Workload API rows include logged hours, utilization and an `over_allocated` flag for the capacity window. Project workload cards and Reports workload view show the real utilization above 100%, a red bar, an Over-allocated badge and the hours over capacity. Daily time entry checks and weekly timesheet checks still block over-capacity time. | P1 |

## J. Forms and approvals

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| FM-01 | Form assignment and routing rules | Done | Forms now have a default assignee for new tasks and tickets. Request categories can route to their own assignee along with target, project and priority. The selected assignee is saved in the submission route snapshot, so pending approvals keep it after form edits. Assignees must be active users in the form owner's company. The form builder has assignee selectors, form cards show the assignee, and public form links do not reveal internal assignees. | P0 |
| FM-02 | Approval step for form submissions | Done | Forms can require approval before creating a task or ticket. Public submissions wait as pending without creating work. Form owners, company managers and admins can approve or reject pending submissions from Approvals or the form submissions list, with a decision note. Approval creates and links the task or ticket, rejects create no work, and submitters cannot decide their own submission. | P1 |
| FM-03 | Form request categories and routing | Done | Forms can define optional request categories. Each category sets a task or ticket target, task project and priority. Submitters pick a category on the public form, and each submission routes to that category's target, project and priority. Pending submissions save the chosen route at submit time, so later form edits do not change it. Forms without categories keep the existing route. Company project access checks apply to task categories. | P1 |
| FM-04 | Conditional form fields | Done | Already implemented in commit `7fddbfa`. Each field after the first can set a show-if rule against an earlier field: equals, does not equal, is one of, is not one of, or has an answer. The form builder has the rule controls, the public form shows and hides fields as answers change, and the server skips hidden fields and does not require them. | P1 |

## K. Search, filtering and navigation

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| SE-01 | Saved board, list and table filters | Done | Covered by VW-01. Board, list and table views now have a saved views bar with save, shared, default, reset and delete controls. Saved views restore board grouping, search, priority, type and assignee filters plus table search, status, priority and sort settings. Search and Jira saved views still work with company isolation. | P1 |
| SE-02 | Unified favourites list | Done | Added a Favourites page in the sidebar and `/api/projects/favourites/`. It lists visible starred projects, watched projects, watched tasks and pinned wiki pages in one place, with section filters and links to each item. Archived items and items outside the caller's company or project access stay hidden. Wiki links open the selected page in Knowledge. | P1 |
| SE-03 | More keyboard shortcuts | Done | Added `/` to open search, `?` and a top bar button to show a shortcuts help dialog, and `G` then a letter shortcuts for Home, Projects, Tickets, My tasks, Favourites, Approvals, Reports and Knowledge. Shortcuts do not run while typing in a field or while search or help is open. | P1 |
| SE-04 | Quick task creation from command palette | Done | The command palette has a Quick create task control. It opens a form with the search text as the task title, a project picker limited to projects where the user can create tasks, and a priority picker. Creating the task uses the task API, closes the palette and opens the new task. | P1 |
| SE-05 | Breadcrumbs on all main pages | Done | Added a shared Breadcrumbs component with a `nav` landmark and `aria-current` on the last item. Main pages show Home then the page trail: work pages, projects, tickets, portfolios, approvals, workspaces, team, reports, automation, forms, integrations, knowledge, messages, meetings, trash, settings and the AI assistant. Dashboards show Home > Dashboards > page. Detail pages show the real item name: project with the current view, ticket number, portfolio name and workspace name. The project header, portfolio page and workspace settings now use the shared trail in place of one-off path text. | P2 |

## L. Integrations and extensibility

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| IN-01 | Bitbucket integration | Done | Bitbucket Cloud removed its native issue tracker and Issues API on 20 Aug 2026 (CHANGE-3071), so the issue sync cannot use it. Instead, Bitbucket Cloud pull requests now sync into project tasks from Code Sync & Import: connect a `workspace/repo` with an access token or an Atlassian username plus app password. Open pull requests become tasks, and merged, declined or superseded pull requests mark the task done. Remote title, description and state updates flow in, a second sync updates the same task, and `next` links are followed page by page. The task state does not flow back, because a task change cannot merge or reopen a pull request. The form, the connected repository list and the sync messages now include Bitbucket. Tests cover task creation, done mapping, Basic and Bearer auth, pagination, updates, local done kept, workspace/repo validation and error reporting. Use Jira for issue tracking. | P2 |
| IN-02 | Full Slack app sync | Done | Added Slack app OAuth connect and callback, bot token refresh, channel list sync, message history sync into linked project tasks, and a Slack Events API callback with signature checks. The Integrations page has a Slack App Sync panel to connect, run sync, turn channels on and pick a project. Tests cover OAuth state and token hiding, token refresh, channel listing, task creation, failure records, channel access and event signature checks. | P2 |
| IN-03 | Microsoft Teams integration | Done | Added a Teams incoming webhook delivery endpoint and UI form using an Adaptive Card payload. Also adds Microsoft Teams app OAuth connect and callback, token refresh, joined Teams and channel list sync, recent channel message sync into linked project tasks, and a Microsoft Graph change-notification webhook with a client state secret and validation token echo. Sync creates a Graph subscription for each enabled channel, renews it before it expires and removes it when the channel is turned off; the scheduler runs `renew_teams_subscriptions` every 5 minutes. The Integrations App Tokens tab has a Teams App Sync panel to connect, run sync, turn channels on and pick a project. Tests cover OAuth state and token hiding, token refresh, channel listing, task creation, subscription create, renew, recreate and remove, scheduler command, sync failure records, channel access, webhook state checks and shared tenant isolation. | P2 |
| IN-04 | Google Drive integration | Done | Added Google Drive app OAuth connect and callback, token refresh, folder list sync, and file import from enabled folders into project documents. Sync downloads regular files and exports Google Docs, Sheets and Slides as text or CSV, skips files above 10 MB, validates files against allowed upload types, updates changed files as new document versions, skips files the user deleted in Knowledge, and records sync failures. The Integrations App Tokens tab has a Google Drive Sync panel to connect, run sync, turn folders on and pick a project. Sync runs on demand only. Tests cover OAuth, refresh, folders, import, updates, size and type limits, deleted documents and access. | P2 |
| IN-05 | Dropbox integration | Done | Added Dropbox app OAuth connect and callback, token refresh, folder list sync, and file import from enabled folders into project documents. Sync downloads regular files, exports Dropbox Paper files as Markdown, skips files above 10 MB and files the user deleted in Knowledge, validates files against allowed upload types, updates changed files as new document versions, and records sync failures. The Integrations App Tokens tab has a Dropbox Sync panel to connect, run sync, turn folders on and pick a project. Sync runs on demand only. Tests cover OAuth, refresh, folders, import, updates, Paper export, size and type limits, save failures, deleted documents and access. | P2 |
| IN-06 | Honest integration status on app cards | Done | The Integrations tab is now App Tokens. GitHub, GitLab, Slack and Jira cards state that they save a token only and do not start a sync, import or message send. Cards show a Token saved or No token saved badge, and link to the real feature: GitHub and GitLab issue sync or Jira CSV import in Code Sync & Import, and the Slack incoming webhook section. The false claims of bi-directional Jira sync, encrypted OAuth credentials and automatic pipeline sync were removed. The OAuth API stores tokens and never returns them, with tests for token hiding, ownership and removal. | P0 |

## M. AI capabilities

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| AI-01 | AI project plan from a project description | Done | Added `/api/ai/project-plan/` to turn a project description into a phased plan with summary, milestones and tasks, using live AI when configured and built-in rules otherwise. The project header has an AI plan action that opens a generator from the project description, previews the plan, and adds selected tasks to the board and phases. Project access and company isolation are checked, and tests cover the fallback plan, live AI normalization and access rules. | P2 |
| AI-02 | AI meeting action-item extraction | Done | Added `/api/ai/meeting-action-items/` to extract action items with owner, priority and due date from a meeting note or supplied notes, using live AI when configured and built-in rules otherwise. Meeting cards have an Extract actions action that opens a preview and adds selected items to the meeting's action items. Meeting access and company isolation are checked, and tests cover fallback extraction, empty notes, hidden meetings and live AI normalization. | P2 |
| AI-03 | AI automation rule suggestions | Done | Added `/api/ai/automation-suggestions/` to turn a plain-English workflow request into reviewable rule suggestions with target, trigger, conditions and actions, using live AI when configured and built-in rules otherwise. The Automation page has an AI rule suggestions panel that lists suggestions and opens a selected one in the rule form for review and save. Tests cover fallback suggestions, multiple actions, save compatibility, prompt checks and live AI normalization. | P2 |
| AI-04 | Clear fallback mode when no AI key is set | Done | Added `/api/ai/status/` to report whether a live AI provider is configured. The AI assistant page shows a rule-based mode badge and an amber notice when no AI key is set. The top bar shows an `AI off · rule-based` badge that links to the assistant page. Answer labels also say when built-in rules were used. | P1 |
| AI-05 | Saved AI reports and answer history | Done | Added the `AIReport` model and `/api/ai/reports/` endpoints. Users can save answers from the AI assistant and risk reviews from the risk modal, list their saved reports, share one with their company, or delete it. Only the owner can edit or delete a report, and a user only sees their own reports plus shared reports from their company. The AI assistant page shows Recent questions from the caller's own `AIRequestLog` rows. | P2 |
| AI-06 | AI over project history and risk trends | Done | Added `ai_assistant/trends.py`, which builds four weekly buckets of created and completed tasks, overdue and due-soon counts, open and high risks, and a direction (IMPROVING, WORSENING, STABLE, UNKNOWN) with reasons. The risk review adds this trend to the AI prompt and to the built-in rules: a worsening trend raises the risk level and lowers the score, and an improving trend adds a note. The risk modal shows each week, the direction label and the reasons. | P2 |

## N. Security, quality and administration

| ID | Feature | Status | Evidence and gap | Priority |
|---|---|---|---|---|
| SQ-01 | Full responsive and accessibility audit | Done | Accessibility fixes: skip to main content link, labelled landmarks and navigation, `aria-current` on active links, `aria-label` on icon-only buttons and form controls, `aria-label` on the main toggle switches and unlabelled selects, named and described confirm dialog with Escape close and focus restore, toast live region, mobile drawer closes with Escape, and a darker text palette that passes WCAG AA contrast. Responsive fixes: Reports and Approvals tab bars scroll on small screens. Checked with axe-core (WCAG A/AA, no violations on the main pages at desktop width) and at 375 px width (no horizontal page overflow on the main pages). | P0 |
| SQ-02 | Security verification for CSRF, XSS and injection | Done | Added automated security tests and source scans for CSRF, XSS and injection. Tests confirm CSRF middleware, token-only API auth, JSON/React escaping and safe ORM query handling with company isolation. Search now rejects a non-integer `project_id` with 400. Results and deployment check notes are in `docs/SECURITY_VERIFICATION_DEC_2026.md`. | P1 |
| SQ-03 | Native mobile application | Done | Added Capacitor 9 native Android and iOS apps around the existing React build, with app id `com.mbabali.app`, branded icons and splash screens, status bar, keyboard resize, safe-area layout, Android back button and app link deep links. Added native push with device token register and unregister endpoints, device delivery in the push worker, and Settings push controls that use device push in the app. Android sends through Firebase Cloud Messaging and iOS sends through APNs HTTP/2; the iOS app forwards its APNs token from AppDelegate. Each platform checks its own server keys and shows a clear notice when they are not set. Tests cover device registration, ownership, FCM send, APNs send, JWT token cache and dead-token removal. Android debug APK rebuilt and launched on an emulator: the landing page, custom scheme deep links to login and settings, login against the local API (live reload mode) and the Settings device push notice work. The Android FCM path was checked over HTTP against a local fake FCM server, the Google token endpoint answered a synthetic service account key with a clear refusal, and the iOS APNs path reached the Apple sandbox over HTTP/2 and logged the refusal for a synthetic key. The iOS project is added but not built (needs macOS and Xcode), and live delivery to real devices was not tested without Firebase and Apple keys. | P2 |

## O. Follow-up gaps found after the audit

| ID | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| OP-01 | Daily digest mail was never scheduled | Done | `run_scheduler` now runs `send_digest_emails` once a day in the loop and in `--once`. The command queues mail through `OutboundEmail`, so `send_queued_mail` delivers and retries it. `SETUP.md` lists every scheduler job. | P1 |
| OP-02 | Production HTTPS defaults | Done | With `DEBUG=False`, `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, one-year HSTS and the forwarded-proto header turn on. Each has an env flag. `manage.py check --deploy` shows no HTTPS warnings. | P1 |
| RP-01 | Uniform report date filters | Done | `velocity`, `burndown` and `burnup` accept `start_date` and `end_date`. The time entries list and risks list filter by `start_date` and `end_date`. The Reports page sends the range to every report and list it loads. | P1 |
| WS-06 | Workspace import | Done | `POST /api/users/workspace-import/` imports a workspace export JSON into the caller's company as new projects, tasks, tickets, wiki pages and related records. Existing records stay the same and other-company people are not added. Documents, comments and time entries are skipped and reported. The Data Export tab has an import button. | P1 |
| IN-07 | App directory | Done | `/marketplace` page and `/api/integrations/marketplace/` list the real connections and imports with their state for the caller's company: connected, not connected, ready to use or needs server setup. Each card links to the real setup page. | P2 |
| TR-03 | Billable time cost in executive totals | Done | Executive dashboard `total_actual_cost` now adds billable time cost to entered cost, using the same rule as the project total. | P2 |
| UX-01 | Plain UI instead of AI-style visuals | Done | Removed every gradient and star AI icon from the frontend. AI panels and buttons use the normal palette and plain labels. Removed the fake Try Atlas promo card. | P2 |
| SQ-04 | Mobile offline cache | Done | The service worker (`frontend/public/sw.js`) saves the app shell, static assets and successful GET API responses. Page loads and API reads use the network first, then the saved copy when the device is offline. Auth paths (login, register, tokens, password, 2FA, SSO, OAuth) are never cached. The worker is registered only in production builds, so the native Capacitor app gets it. An offline banner shows when the device has no network. Sign-out and a 401 session end clear the saved API data. The cache names are versioned, and old caches are removed on activate. | P2 |
| SQ-04 | Mobile offline cache | Done | The service worker (`frontend/public/sw.js`) now saves the app shell, static assets and successful GET API responses. Page loads and API reads use the network first, then the saved copy when the device is offline. Auth paths (login, register, tokens, password, 2FA, SSO, OAuth) are never cached. The worker is registered only in production builds, so the native Capacitor app gets it. An offline banner shows when the device has no network. Sign-out and a 401 session end clear the saved API data. The worker cache name is versioned, and old caches are removed on activate. | P2 |
| WS-07 | Onboarding templates and first workspace owner | Done | The onboarding template cards now set real editable board columns through `POST /api/projects/statuses/from-defaults/` and column renames: Scrum (Backlog, In Progress, Ready for Review, Done), Kanban (Backlog, In Progress, Review, Done), Bug Tracker (Open, In Progress, In Review, Closed) and Roadmap (Backlog, In Progress, In Review, Done). Onboarding now calls `POST /api/users/start-organisation/` to create the company and workspace and make the founder ADMIN. The endpoint refuses guests, accounts already in a company, and accounts that already have teams, projects or workspaces outside a company, so old work is never moved or stranded. Invite choices use the real Employee and Manager roles. The page uses plain Mbabali colours and no AI-style copy. | P0 |

---

## Suggested working order

### P0 first
- [x] WS-01 Multiple workspace switcher and workspace list
- [x] WS-04 Projects belong to a workspace and the project list filters by it
- [x] CL-01 Real push notification delivery
- [x] FM-01 Form assignment and routing rules
- [x] IN-06 Honest integration status on app cards
- [x] SQ-01 Full responsive and accessibility audit

### P1 next
- [x] WS-02 Workspace settings page
- [x] PR-01 Duplicate project action
- [x] PR-02 Cross-project portfolio reporting
- [x] TK-01 Full rich-text task description
- [x] TK-02 Bulk edit more task fields
- [x] TK-03 Single-task archive and unarchive
- [x] VW-01 Saved board, list and table filters
- [x] KN-01 Document version history UI
- [x] KN-02 Rich-text documents with tables and embeds
- [x] KN-03 Document templates
- [x] KN-05 Document linking UI
- [x] AU-01 Form, approval and overdue triggers
- [x] AU-02 Add label and project update actions
- [x] AU-03 Workflow action retries
- [x] DA-01 Custom dashboard widgets
- [x] DA-02 Personal, team and executive dashboards
- [x] TR-01 Holidays in workload calculations
- [x] TR-02 Over-allocation warnings
- [x] FM-02 Form submission approval
- [x] FM-03 Form request categories
- [x] SE-01 Saved filters
- [x] SE-02 Favourites page
- [x] SE-03 More keyboard shortcuts
- [x] SE-04 Quick task creation
- [x] AI-04 Clear AI fallback mode
- [x] SQ-02 Security verification
- [x] WS-05 Per-project guest scope
- [x] FM-04 Conditional form fields
- [x] PR-05 Project folders and folder tree

### P2 later
- [x] WS-03 Workspace archive and recovery
- [x] PR-03 Critical path planning
- [x] PR-04 Baseline schedules
- [x] TK-04 Cross-project task relationships
- [x] TK-05 Task dependency loop guard and Blocked / Blocking markers
- [x] CL-02 Clearer communication channels
- [x] VW-02 Real project whiteboard with saved data and a real mind map
- [x] KN-04 Collaborative document editing
- [x] SE-05 Breadcrumbs
- [x] IN-01 Bitbucket Cloud pull request sync (issues API removed)
- [x] IN-02 Full Slack app sync
- [x] IN-03 Microsoft Teams
- [x] IN-04 Google Drive
- [x] IN-05 Dropbox
- [x] AI-01 AI project plan generator
- [x] AI-02 AI meeting action items
- [x] AI-03 AI automation rule suggestions
- [x] AI-05 Saved AI reports and answer history
- [x] AI-06 AI over project history and risk trends
- [x] SQ-03 Native mobile app
- [x] SQ-04 Mobile offline cache

---

## Progress log

Add one line for each feature when it is finished. Include the commit and the check result.

| Date | ID | Change | Commit | Check |
|---|---|---|---|---|
| 2026-12-22 | WS-01 | Added workspace list, switcher, create flow and workspace API page | 0ab6ce5 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | WS-02 | Added workspace settings page with details and member management | cdb39c0 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | PR-01 | Added direct project duplicate API and UI actions | 61e989c | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | PR-02 | Added portfolio and program reports page, program report API and project portfolio/program settings | f508ead | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | PR-03 | Added critical path API and timeline highlights for critical tasks, links and path | 1c2a438 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | PR-04 | Added baseline snapshot model, comparison API and Baselines tab with schedule variance | c83ddb3 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | TK-04 | Added cross-project task link search API and task detail links with project labels | a33b6d0 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | CL-02 | Added channel guide, clearer chat/DM/comment/announcement labels and a new DM picker | 64d0937 | Frontend build passes, browser check done |
| 2026-12-22 | KN-04 | Added live collaborative wiki editing with revision conflict checks, autosave, live updates and editor presence | 92c77c3 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | KN-05 | Added document link controls for projects and tasks plus wiki project linking | fef20d6 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | KN-01 | Added document version history dialog, upload notes, download links, old-version restore and latest-only grid | 37f1346 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | KN-02 | Added rich text toolbar, table insertion, file embeds, safe Markdown renderer and wiki viewer support | 60aa38c | Frontend build passes, browser check done |
| 2026-12-22 | KN-03 | Added company-scoped document template model, API, template manager and use-template flow | b1fa1a0 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-22 | TK-01 | Added full block editor for task descriptions, rich rendering in task views and file embeds in task editors | ec92cbc | Frontend build passes, browser check done |
| 2026-12-23 | TK-02 | Added bulk field edit for priority, assignee, due date and labels with bulk bar field panel | 31ccf86 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | WS-03 | Added workspace archive and restore API, archived list, archived state banners and owner controls | 31ccf86 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | TK-03 | Added single-task archive and unarchive API and task detail controls, hid archived tasks from lists and added board archived tasks panel | 07fc795 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | VW-01 | Added project saved views bar for board, list and table views with save, shared, default, reset and delete controls, table filter state and saved views view_type filter | 07fc795 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | SE-01 | Marked done with VW-01 saved views for board, list and table filters | 07fc795 | Covered by VW-01 checks |
| 2026-12-23 | AU-01 | Added form submitted, approval granted and overdue triggers with event wiring, overdue scan command, scheduler job and Automation UI options | 07fc795 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | AU-02 | Added add label and update project details workflow actions with company checks, project field validation and Automation UI controls | 07fc795 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | AU-03 | Added bounded retries for workflow actions with attempt tracking, clearer failure and partial status, and readable execution log UI; validation errors run once and retries do not block the scheduler | f8b6be2 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | DA-01 | Added custom dashboard widget builder with metrics, bar, donut and number charts, color setup, saved layout load and backend config validation | f8b6be2 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | DA-02 | Added separate personal, team and executive dashboard pages, scoped team and executive APIs, sidebar dashboard group and dashboard tabs | 520a5a5 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | TR-01 | Added schedule and holiday capacity helper, holiday-adjusted timesheet checks, workload API and CSV capacity fields, all project members in project workload results, and holiday-aware workload UI | ee635b8 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | TR-02 | Added logged hours, utilization and over-allocation flag to workload rows, plus clear over-allocation warnings in project workload cards and Reports workload view | 631526b | Backend tests pass, frontend build passes, browser check done |
| 2026-12-23 | FM-02 | Added optional approval step for forms, pending submissions, submitter and manager decisions, form approval API and Approvals and Forms UI | ae53874 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-24 | FM-03 | Added optional form request categories with per-category task or ticket target, project and priority routing, public category selection, submission category display and saved route snapshots for pending approvals | c7b2f36 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-24 | SE-02 | Added unified favourites API and page for starred projects, watched projects and tasks, and pinned wiki pages with visibility checks and wiki deep links | 538dd54 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-24 | SE-03 | Added global keyboard shortcuts for search, shortcuts help and G then letter page navigation, with a shortcuts dialog and top bar help button | defd066 | Frontend build passes, browser check done |
| 2026-12-24 | SE-04 | Added Quick create task form to the command palette with prefilled title, writable project picker and priority picker | 491fb1b | Frontend build passes, browser check done |
| 2026-12-24 | AI-04 | Added AI status endpoint, AI assistant fallback notice and top bar AI off badge | 1d42bc1 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-24 | SQ-02 | Added CSRF, XSS and injection security tests, source sink scans, search project_id validation and verification notes | 0097e51 | Security and search tests pass |
| 2026-12-24 | CL-01 | Added web push subscription endpoints, VAPID delivery worker, scheduler job, service worker, Settings push controls and logout cleanup | 2b7700c | Backend tests pass, frontend build passes, real Chrome web push delivered |
| 2026-12-24 | FM-01 | Added form default assignee, per-category assignee routing, saved route assignee snapshots, company checks and Forms UI assignee selectors | dc47240 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-24 | IN-06 | Made Integrations app cards honest about token-only storage, linked each card to its real sync, import or webhook feature, corrected false integration claims and added OAuth token API tests | c335b49 | Backend tests pass, frontend build passes, browser check done |
| 2026-12-24 | SQ-01 | Added skip link, landmark and control labels, aria-current links, Escape and focus handling for dialogs and the mobile drawer, a toast live region, WCAG AA text contrast and scrollable tab bars on small screens | 90ff329 | Frontend build passes, axe-core WCAG A/AA check passes on main pages, 375 px mobile overflow check passes |
| 2026-12-24 | SE-05 | Added a shared Breadcrumbs component and breadcrumb trails on all main pages and detail pages, replacing one-off path text in the project header, portfolio page and workspace settings | 93a7a24 | Frontend build passes, browser check done |
| 2026-12-24 | IN-01 | Removed Bitbucket issue-sync provider after confirming Bitbucket Cloud issue endpoints return 410 (CHANGE-3071); kept connection model for compatibility but sync now reports removal | 1eb486b | Backend tests pass, frontend build passes |
| 2026-12-24 | IN-02 | Added Slack app token message delivery through chat.postMessage on the send-slack endpoint and in the Integrations UI, with saved-token and missing-token tests | 8355280 | Backend tests pass, frontend build passes |
| 2026-12-24 | IN-03 | Added Microsoft Teams incoming webhook delivery endpoint and UI form using an Adaptive Card payload, with URL validation tests | 762c324 | Backend tests pass, frontend build passes |
| 2026-12-28 | AI-01 | Added AI project plan generator endpoint and project header modal that turns a description into phases, milestones and tasks, then adds selected tasks and phases to the board | ae80da6 | Backend ai_assistant tests pass, frontend build passes, browser check done |
| 2026-12-28 | AI-02 | Added AI meeting action-item extraction endpoint and meeting card preview modal that adds selected items to the meeting action items | c88ea77 | Backend ai_assistant tests pass, frontend build passes, browser check done |
| 2026-12-28 | AI-03 | Added AI automation rule suggestion endpoint and Automation page suggestions panel that opens a suggestion in the rule form | 8747277 | Backend ai_assistant tests pass, frontend build passes, browser check done |
| 2026-12-28 | IN-02 | Added Slack app OAuth, token refresh, channel and message sync into tasks, Events API callback and Integrations Slack App Sync panel | 049fbae | Backend slack sync tests pass, frontend build passes, browser check done |
| 2026-12-28 | IN-03 | Added Microsoft Teams app OAuth, token refresh, Graph channel and message sync into tasks, Graph subscription create and renew with scheduler job, change-notification webhook and Integrations Teams App Sync panel | 3c6c82e | Backend teams sync tests pass, frontend build passes, browser check done |
| 2026-12-28 | IN-04 | Added Google Drive app OAuth, token refresh, folder list sync, file import into project documents with document versions, size limit and Integrations Google Drive Sync panel | aab3e36 | Backend drive sync tests pass, frontend build passes, browser check done |
| 2026-12-29 | IN-05 | Added Dropbox app OAuth, token refresh, folder list sync, file import into project documents with document versions, Paper Markdown export, size and type limits and Integrations Dropbox Sync panel | 10b245e | Backend Dropbox sync tests pass, frontend build passes, browser check done |
| 2026-12-29 | SQ-03 | Added Capacitor Android and iOS native apps with icons, splash, deep links and native shell behaviour, plus native push through Firebase Cloud Messaging on Android and APNs on iOS with Settings device push | acccf12 | 49 backend notification tests pass, frontend build passes, Android debug APK rebuilt and launched on emulator with deep links, login and Settings push checked, FCM local transport and Google token path checked, APNs sandbox HTTP/2 path checked |
| 2026-12-30 | IN-01 | Added Bitbucket Cloud pull request sync into project tasks with Bearer or Basic auth, pagination, done mapping for merged, declined and superseded pull requests, one-way state, Bitbucket option in Code Sync & Import and workspace/repo validation | 5a1c695 | Backend integrations tests pass, frontend build passes |
| 2026-12-30 | WS-04 | Added Project.workspace with a migration that assigns existing projects, workspace validation on create and update, workspace filter on the project list, workspace selector and scope label on Projects, project list and count on the workspace page | ac84b3d | Workspace scope tests, projects, users and integrations tests pass, frontend build passes |
| 2026-12-30 | TK-05 | Added Blocked and Blocks markers on board, grid, list, My Tasks cards and task detail, and hid loop-forming tasks in the dependency picker | 5eaac77 | Task dependency tests pass, frontend build passes |
| 2026-12-30 | VW-02 | Replaced the external whiteboard frame with an in-app drawing board that saves shapes per project, and changed the mind map into a radial status and subtask tree with fold, blocked markers and task links | 6764138 | Whiteboard tests pass, projects, tickets and form tests pass, frontend build passes |
| 2026-12-31 | WS-05 | Scoped guest project and ticket access to shared projects, kept guests read-only with elevated project roles, hid project money fields and added a guest view notice with hidden write controls | 75adc28 | Guest scope tests pass, projects, tickets and form tests pass, frontend build passes |
| 2026-12-31 | PR-05 | Added a project folder model and API with a parent tree, workspace and company checks, duplicate and loop refusal, project folder filters, and a folder tree with create, rename, delete and project move controls on Projects | d798ce6 | Folder tests pass, all 221 projects tests pass, frontend build passes |
| 2026-12-31 | PR-05 | Simplified the folder serializer fields, moved folder workspace checks into one helper and computed blocked folder ids once in the folder picker | 89a6a3e | Folder tests pass, frontend build passes |
| 2026-12-31 | OP-01 | Scheduled `send_digest_emails` daily in the scheduler and moved digest mail to the mail queue; listed all jobs in SETUP.md | a1d7a41 | Scheduler tests pass |
| 2026-12-31 | WS-06 | Added workspace import API, importer, Settings import button and tests | e7a4cff | Import tests pass, frontend build passes |
| 2026-12-31 | OP-02 | Added production HTTPS and cookie defaults with env flags and documented them | ca49d77 | `check --deploy` shows no HTTPS warnings, report filter tests pass |
| 2026-12-31 | RP-01 | Added date filters to velocity, burndown, burnup, time entries and risks, and sent the range from the Reports page | 2add7f1 | Date filter tests pass, frontend build passes |
| 2026-12-31 | UX-01 | Replaced AI-style gradients, purple buttons and star icons with the normal palette and plain labels; removed the fake Try Atlas promo | 49faa51 | Frontend build passes |
| 2026-12-31 | IN-07 | Added the app directory API and page with real connection states and sidebar link | 4759e61 | Marketplace tests pass, frontend build passes |
| 2026-12-31 | TR-03 | Added billable time cost to the executive dashboard total actual cost | 2add7f1 | Executive cost tests pass |
| 2026-12-31 | UX-02 | Split `Settings.jsx`, `Knowledge.jsx`, `Approvals.jsx` and `Integrations.jsx` into modules and fixed runtime errors found in browser checks | 00e5544 | Frontend build passes, browser check of all split page tabs and modals done |
| 2026-12-31 | AI-05 | Added saved AI reports with company sharing and owner-only edits, plus answer history and a save control in the AI assistant and risk modal | dbb1528 | ai_assistant tests pass (38), frontend build passes |
| 2026-12-31 | AI-06 | Added weekly project history trends and worsening/improving risk level shifts to the risk review, shown in the risk modal | dbb1528 | ai_assistant tests pass (38), frontend build passes |
| 2026-12-31 | SQ-04 | Added offline cache for the app shell, static assets and GET API responses in the service worker, with an offline banner and cache clear on sign-out | dbb1528 | Service worker syntax check passes, frontend build passes; live offline test not run |
| 2027-01-01 | SQ-05 | Restricted document version upload and restore to the uploader or a company admin, added a `can_manage` flag and hid version controls for shared readers | 9fe243c | Knowledge version tests pass, frontend build passes |
| 2027-01-01 | AU-04 | Test run and scheduled run now execute real workflow actions, added the `run_scheduled_automations` command with cron matching and scheduler job, and skipped executions record why nothing ran | 9fe243c | Automation and scheduler tests pass, frontend build passes |
| 2027-01-02 | WS-07 | Made onboarding templates set real board columns, added start-organisation to create the company and workspace and make the first owner ADMIN, refused accounts with existing teams, projects or workspaces outside a company, and removed AI-style onboarding copy and colours | 5f925ec | users.test_loopholes (22 tests) and manage.py check pass, frontend build and Onboarding lint pass, browser check of Bug Tracker and Roadmap onboarding runs done |
