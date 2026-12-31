import {
    Github,
    Gitlab,
    Slack,
    Trello,
} from 'lucide-react';

const EVENT_CHOICES = [
    { value: 'TASK_CREATED', label: 'Task Created', color: 'bg-blue-50 text-blue-700 border-blue-200' },
    { value: 'TASK_UPDATED', label: 'Task Updated', color: 'bg-sky-50 text-sky-700 border-sky-200' },
    { value: 'TASK_COMPLETED', label: 'Task Completed', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    { value: 'PROJECT_CREATED', label: 'Project Created', color: 'bg-purple-50 text-purple-700 border-purple-200' },
    { value: 'TICKET_CREATED', label: 'Ticket Created', color: 'bg-amber-50 text-amber-700 border-amber-200' },
    { value: 'TICKET_RESOLVED', label: 'Ticket Resolved', color: 'bg-teal-50 text-teal-700 border-teal-200' },
    { value: 'SPRINT_STARTED', label: 'Sprint Started', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
    { value: 'SPRINT_COMPLETED', label: 'Sprint Completed', color: 'bg-violet-50 text-violet-700 border-violet-200' },
];

const getEventBadge = (eventValue) => {
    const found = EVENT_CHOICES.find(e => e.value === eventValue);
    if (!found) {
        return { value: eventValue, label: eventValue || 'Custom Event', color: 'bg-gray-50 text-gray-700 border-gray-200' };
    }
    return found;
};

const ISSUE_SYNC_REAL = 'Connect a repository to a project in Code Sync & Import. Issues become tasks, and done state flows back to the issue.';

const APP_TOOLS = [
    {
        id: 'github',
        name: 'GitHub',
        icon: <Github size={24} className="text-gray-900" />,
        desc: 'Saves a GitHub access token on your account. This card does not start a sync.',
        realLabel: 'Real issue sync',
        real: ISSUE_SYNC_REAL,
        tab: 'sync',
        docUrl: 'https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app',
    },
    {
        id: 'gitlab',
        name: 'GitLab',
        icon: <Gitlab size={24} className="text-orange-600" />,
        desc: 'Saves a GitLab access token on your account. This card does not start a sync.',
        realLabel: 'Real issue sync',
        real: ISSUE_SYNC_REAL,
        tab: 'sync',
        docUrl: 'https://docs.gitlab.com/ee/integration/oauth_provider.html',
    },
    {
        id: 'slack',
        name: 'Slack',
        icon: <Slack size={24} className="text-emerald-600" />,
        desc: 'Saves a Slack token on your account. Use Slack App Sync for channel and message sync.',
        realLabel: 'Real app sync and delivery',
        real: 'Slack App Sync lists channels, pulls messages into tasks and receives Events API callbacks. Incoming webhooks remain for simple notifications.',
        anchor: 'slack-app-sync',
        docUrl: 'https://api.slack.com/authentication/oauth-v2',
    },
    {
        id: 'jira',
        name: 'Jira Software',
        icon: <Trello size={24} className="text-blue-600" />,
        desc: 'Saves a Jira token on your account. This card does not run an import or sync.',
        realLabel: 'Real Jira support',
        real: 'Jira CSV import in Code Sync & Import. It is import only, not two-way sync.',
        tab: 'sync',
        docUrl: 'https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/',
    },
];

export { EVENT_CHOICES, getEventBadge, ISSUE_SYNC_REAL, APP_TOOLS };
