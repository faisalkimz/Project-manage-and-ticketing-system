import { useState, useEffect } from 'react';
import { 
    Github, 
    Slack, 
    Gitlab, 
    Trello, 
    ExternalLink, 
    Webhook as WebhookIcon, 
    RefreshCw, 
    Shield, 
    Code, 
    AlertCircle, 
    Trash2, 
    PlayCircle,
    Copy,
    Info,
    X,
    CheckCircle2,
    Plus,
    Edit2,
    Eye,
    EyeOff,
    Activity,
    Layers,
    Clock,
    Check,
    Lock,
    MessageSquare
} from 'lucide-react';
import api from '../services/api';
import { SkeletonList } from '../components/Skeleton';
import { apiDocsUrl, apiUrl } from '../services/urls';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';
import IntegrationsSync from '../components/IntegrationsSync';
import CalendarSync from '../components/CalendarSync';
import SlackAppSync from '../components/SlackAppSync';
import TeamsAppSync from '../components/TeamsAppSync';
import GoogleDriveAppSync from '../components/GoogleDriveAppSync';
import DropboxAppSync from '../components/DropboxAppSync';
import Breadcrumbs from '../components/Breadcrumbs';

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

const Integrations = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    // Tab state: 'webhooks' | 'apps' | 'api'
    const [activeTab, setActiveTab] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        return params.get('tab') || (window.location.hash ? window.location.hash.replace('#', '') : 'webhooks');
    });

    // Webhooks state
    const [webhooks, setWebhooks] = useState([]);
    const [loadingWebhooks, setLoadingWebhooks] = useState(false);
    const [testingWebhookId, setTestingWebhookId] = useState(null);
    const [copiedUrlId, setCopiedUrlId] = useState(null);

    // Create / Edit Webhook Modal state
    const initialWebhookForm = {
        name: '',
        url: '',
        event: 'TASK_CREATED',
        secret_token: '',
        max_retries: 3,
        is_active: true,
    };
    const [webhookForm, setWebhookForm] = useState(initialWebhookForm);
    const [editingWebhookId, setEditingWebhookId] = useState(null);
    const [showWebhookModal, setShowWebhookModal] = useState(false);
    const [showSecret, setShowSecret] = useState(false);
    const [submittingWebhook, setSubmittingWebhook] = useState(false);

    // Logs Modal state
    const [selectedWebhookForLogs, setSelectedWebhookForLogs] = useState(null);
    const [webhookLogs, setWebhookLogs] = useState([]);
    const [loadingLogs, setLoadingLogs] = useState(false);

    // Connected Apps state
    const [connectedApps, setConnectedApps] = useState([]);
    const [connectAppModal, setConnectAppModal] = useState(null);
    const [connectToken, setConnectToken] = useState('');
    const [connectingApp, setConnectingApp] = useState(false);
    const [slackWebhookUrl, setSlackWebhookUrl] = useState('');
    const [slackMessage, setSlackMessage] = useState('Deployment & Sprint Sync from Kimz PMS');
    const [sendingSlack, setSendingSlack] = useState(false);
    const [slackAppChannel, setSlackAppChannel] = useState('');
    const [sendingSlackApp, setSendingSlackApp] = useState(false);
    const [teamsWebhookUrl, setTeamsWebhookUrl] = useState('');
    const [teamsMessage, setTeamsMessage] = useState('Deployment & Sprint Sync from Kimz PMS');
    const [sendingTeams, setSendingTeams] = useState(false);

    // Personal API keys state
    const [apiTokens, setApiTokens] = useState([]);
    const [loadingApiTokens, setLoadingApiTokens] = useState(false);
    const [newTokenName, setNewTokenName] = useState('');
    const [createdToken, setCreatedToken] = useState('');
    const [creatingToken, setCreatingToken] = useState(false);

    useEffect(() => {
        fetchWebhooks();
        fetchConnectedApps();
    }, []);

    useEffect(() => {
        if (activeTab === 'api') fetchApiTokens();
    }, [activeTab]);

    const fetchApiTokens = async () => {
        try {
            setLoadingApiTokens(true);
            const res = await api.get('/users/api-tokens/');
            setApiTokens(res.data.results || res.data || []);
        } catch (err) {
            setApiTokens([]);
            showToast('Failed to load API keys', 'error');
        } finally {
            setLoadingApiTokens(false);
        }
    };

    const handleCreateToken = async (e) => {
        e.preventDefault();
        if (!newTokenName.trim()) return;
        setCreatingToken(true);
        try {
            const res = await api.post('/users/api-tokens/', { name: newTokenName.trim() });
            setCreatedToken(res.data.token || '');
            setNewTokenName('');
            showToast('API key created. Copy it now.', 'success');
            fetchApiTokens();
        } catch (err) {
            const detail = err.response?.data?.name?.[0] || err.response?.data?.detail || 'Failed to create API key';
            showToast(detail, 'error');
        } finally {
            setCreatingToken(false);
        }
    };

    const handleDeleteToken = async (token) => {
        const confirmed = await confirm({
            title: `Revoke ${token.name}`,
            message: 'Requests with this key will be refused. This cannot be undone.',
            confirmText: 'Revoke',
            cancelText: 'Cancel',
            isDanger: true,
        });
        if (!confirmed) return;
        try {
            await api.delete(`/users/api-tokens/${token.id}/`);
            showToast('API key revoked.', 'info');
            fetchApiTokens();
        } catch (err) {
            showToast('Failed to revoke API key', 'error');
        }
    };

    const handleCopyToken = async (value) => {
        try {
            await navigator.clipboard.writeText(value);
            showToast('Copied to clipboard', 'success');
        } catch (err) {
            showToast('Copy failed. Select the key and copy it manually.', 'error');
        }
    };

    const fetchConnectedApps = async () => {
        try {
            const res = await api.get('/users/oauth/');
            setConnectedApps(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            setConnectedApps([]);
        }
    };

    const handleConnectApp = async (e) => {
        e.preventDefault();
        if (!connectToken.trim() || !connectAppModal) return;
        setConnectingApp(true);
        try {
            await api.post('/users/oauth/', {
                provider: connectAppModal.id,
                access_token: connectToken.trim(),
                scopes: 'read,write',
            });
            showToast(`${connectAppModal.name} token saved. No sync started.`, 'success');
            setConnectAppModal(null);
            setConnectToken('');
            fetchConnectedApps();
        } catch (err) {
            showToast(`Failed to save ${connectAppModal.name} token`, 'error');
        } finally {
            setConnectingApp(false);
        }
    };

    const handleDisconnectApp = async (tool) => {
        const confirmed = await confirm({
            title: `Remove ${tool.name} token`,
            message: `Remove the saved ${tool.name} token from your account? Real sync and Slack webhook settings keep their own tokens and do not change.`,
            confirmText: 'Remove token',
            cancelText: 'Cancel',
            isDanger: true,
        });
        if (!confirmed) return;
        try {
            await api.delete('/users/oauth/', { params: { provider: tool.id } });
            showToast(`${tool.name} token removed.`, 'info');
            fetchConnectedApps();
        } catch (err) {
            showToast(`Failed to remove ${tool.name} token`, 'error');
        }
    };

    const openRealTool = (tool) => {
        if (tool.tab) return setActiveTab(tool.tab);
        document.getElementById(tool.anchor)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    const fetchWebhooks = async () => {
        try {
            setLoadingWebhooks(true);
            const res = await api.get('/automation/webhooks/');
            setWebhooks(res.data.results || res.data || []);
        } catch (err) {
            console.error('Failed to fetch webhooks:', err);
            showToast('Failed to load webhooks', 'error');
        } finally {
            setLoadingWebhooks(false);
        }
    };

    const handleOpenCreateModal = () => {
        setEditingWebhookId(null);
        setWebhookForm(initialWebhookForm);
        setShowSecret(false);
        setShowWebhookModal(true);
    };

    const handleOpenEditModal = (wh) => {
        setEditingWebhookId(wh.id);
        setWebhookForm({
            name: wh.name || '',
            url: wh.url || '',
            event: wh.event || 'TASK_CREATED',
            secret_token: wh.secret_token || '',
            max_retries: wh.max_retries ?? 3,
            is_active: wh.is_active ?? true,
        });
        setShowSecret(false);
        setShowWebhookModal(true);
    };

    const handleSubmitWebhook = async (e) => {
        e.preventDefault();
        if (!webhookForm.name.trim() || !webhookForm.url.trim()) {
            showToast('Please provide a name and target URL', 'error');
            return;
        }

        setSubmittingWebhook(true);
        try {
            const payload = {
                name: webhookForm.name.trim(),
                url: webhookForm.url.trim(),
                event: webhookForm.event,
                secret_token: webhookForm.secret_token || '',
                max_retries: Number(webhookForm.max_retries) || 3,
                is_active: Boolean(webhookForm.is_active),
            };

            if (editingWebhookId) {
                const res = await api.patch(`/automation/webhooks/${editingWebhookId}/`, payload);
                setWebhooks(prev => prev.map(w => w.id === editingWebhookId ? res.data : w));
                showToast('Webhook updated successfully!', 'success');
            } else {
                const res = await api.post('/automation/webhooks/', payload);
                setWebhooks(prev => [res.data, ...prev]);
                showToast('Webhook registered successfully!', 'success');
            }
            setShowWebhookModal(false);
            setEditingWebhookId(null);
            setWebhookForm(initialWebhookForm);
        } catch (err) {
            console.error('Failed to save webhook:', err);
            const errMsg = err.response?.data?.url?.[0] || err.response?.data?.name?.[0] || err.response?.data?.error || err.message || 'Failed to save webhook';
            showToast(`Failed to save webhook: ${errMsg}`, 'error');
        } finally {
            setSubmittingWebhook(false);
        }
    };

    const handleToggleActive = async (webhook) => {
        const nextState = !webhook.is_active;
        // Optimistic UI update
        setWebhooks(prev => prev.map(w => w.id === webhook.id ? { ...w, is_active: nextState } : w));
        try {
            await api.patch(`/automation/webhooks/${webhook.id}/`, { is_active: nextState });
            showToast(`Webhook "${webhook.name}" is now ${nextState ? 'Active' : 'Paused'}`, 'success');
        } catch (err) {
            // Revert on error
            setWebhooks(prev => prev.map(w => w.id === webhook.id ? { ...w, is_active: !nextState } : w));
            showToast('Failed to toggle webhook active state', 'error');
        }
    };

    const handleTestWebhook = async (webhookId) => {
        setTestingWebhookId(webhookId);
        try {
            const res = await api.post(`/automation/webhooks/${webhookId}/test/`);
            if (res.data?.success) {
                showToast(`Test payload delivered successfully! HTTP ${res.data.status_code}`, 'success');
            } else {
                const statusInfo = res.data?.status_code ? `HTTP ${res.data.status_code}` : (res.data?.error || 'Unknown error');
                showToast(`Webhook delivery failed: ${statusInfo}`, 'error');
            }
            // Refresh webhooks to get updated counts & timestamp
            fetchWebhooks();
            // If logs modal is open for this webhook, refresh logs list
            if (selectedWebhookForLogs && selectedWebhookForLogs.id === webhookId) {
                fetchWebhookLogs(webhookId);
            }
        } catch (err) {
            const statusInfo = err.response?.status ? `HTTP ${err.response.status}` : '';
            const msg = err.response?.data?.error || err.message || 'Failed to reach webhook endpoint';
            showToast(`Test delivery failed: ${statusInfo} ${msg}`.trim(), 'error');
        } finally {
            setTestingWebhookId(null);
        }
    };

    const handleDeleteWebhook = async (webhook) => {
        const confirmed = await confirm({
            title: 'Delete Webhook',
            message: `Are you sure you want to delete "${webhook.name}"? Active delivery to ${webhook.url} will stop immediately.`,
            confirmText: 'Delete Webhook',
            cancelText: 'Cancel',
            isDanger: true,
        });

        if (!confirmed) return;

        try {
            await api.delete(`/automation/webhooks/${webhook.id}/`);
            setWebhooks(prev => prev.filter(w => w.id !== webhook.id));
            showToast(`Webhook "${webhook.name}" deleted`, 'info');
        } catch (err) {
            showToast('Failed to delete webhook', 'error');
        }
    };

    const handleOpenLogs = (webhook) => {
        setSelectedWebhookForLogs(webhook);
        fetchWebhookLogs(webhook.id);
    };

    const fetchWebhookLogs = async (webhookId) => {
        setLoadingLogs(true);
        try {
            const res = await api.get(`/automation/webhooks/${webhookId}/logs/`);
            const logs = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            // Show last 20 delivery attempts as specified
            setWebhookLogs(logs.slice(0, 20));
        } catch (err) {
            console.error('Failed to fetch webhook logs:', err);
            showToast('Failed to load webhook logs', 'error');
        } finally {
            setLoadingLogs(false);
        }
    };

    const handleCopyUrl = (url, id) => {
        navigator.clipboard.writeText(url);
        setCopiedUrlId(id);
        setTimeout(() => setCopiedUrlId(null), 2000);
        showToast('URL copied to clipboard!', 'success');
    };

    return (
        <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-8 pb-24 md:pb-8">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Integrations' }]} />
            {/* Header */}
            <div>
                <h1 className="text-[22px] font-semibold text-[#1B1F27]">Integrations & Ecosystem</h1>
                <p className="text-[#697180] mt-1 text-base">
                    Configure automated outbound webhooks, connect third-party developer platforms, and explore our public REST API.
                </p>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-[#E3E6EB] gap-2 overflow-x-auto">
                <button
                    onClick={() => setActiveTab('webhooks')}
                    className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all shrink-0 ${
                        activeTab === 'webhooks'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27] hover:border-slate-300'
                    }`}
                >
                    <WebhookIcon size={18} />
                    <span>Webhooks</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        activeTab === 'webhooks' ? 'bg-blue-100 text-[#3B54D6]' : 'bg-[#EEF0F4] text-[#697180]'
                    }`}>
                        {webhooks.length}
                    </span>
                </button>

                <button
                    onClick={() => setActiveTab('apps')}
                    className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all shrink-0 ${
                        activeTab === 'apps'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27] hover:border-slate-300'
                    }`}
                >
                    <Layers size={18} />
                    <span>App Tokens</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        connectedApps.length > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                    }`}>
                        {connectedApps.length > 0 ? `${connectedApps.length} saved` : 'Token storage'}
                    </span>
                </button>

                <button
                    onClick={() => setActiveTab('sync')}
                    className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all shrink-0 ${
                        activeTab === 'sync'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27] hover:border-slate-300'
                    }`}
                >
                    <RefreshCw size={18} />
                    <span>Code Sync & Import</span>
                </button>

                <button
                    onClick={() => setActiveTab('api')}
                    className={`flex items-center gap-2 px-4 py-3 font-semibold text-sm border-b-2 transition-all shrink-0 ${
                        activeTab === 'api'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27] hover:border-slate-300'
                    }`}
                >
                    <Code size={18} />
                    <span>API Docs</span>
                </button>
            </div>

            {/* TAB 1: WEBHOOKS MANAGEMENT */}
            {activeTab === 'webhooks' && (
                <div className="space-y-6">
                    {/* Top Action Bar */}
                    <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 rounded-lg bg-blue-50 text-[#3B54D6] shrink-0">
                                <WebhookIcon size={24} />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h2 className="text-[16px] font-semibold text-[#1B1F27]">Outbound Webhooks</h2>
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-green-100 text-green-700">
                                        Live Delivery Engine
                                    </span>
                                </div>
                                <p className="text-sm text-[#697180] mt-0.5">
                                    Trigger instant HTTP POST callbacks when project tasks, tickets, or sprints are created and updated.
                                </p>
                            </div>
                        </div>
                        <button
                            onClick={handleOpenCreateModal}
                            className="px-4 py-2.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold transition-all shadow-sm flex items-center gap-1.5 shrink-0"
                        >
                            <Plus size={16} /> Create Webhook
                        </button>
                    </div>

                    {/* Webhooks List */}
                    {loadingWebhooks ? (
                        <div className="bg-white p-12 rounded-lg border border-[#E3E6EB] text-center text-[#697180]">
                            <div className="p-4"><SkeletonList items={3} /></div>
                        </div>
                    ) : webhooks.length === 0 ? (
                        <div className="bg-white p-12 rounded-lg border-2 border-dashed border-[#E3E6EB] text-center">
                            <WebhookIcon size={44} className="mx-auto mb-3 text-slate-500" />
                            <h3 className="text-[15px] font-semibold text-[#1B1F27]">No active webhooks configured</h3>
                            <p className="text-sm text-[#697180] mt-1 max-w-md mx-auto">
                                Register an endpoint URL to receive real-time JSON payloads for tasks, tickets, and automated workflow triggers.
                            </p>
                            <button
                                onClick={handleOpenCreateModal}
                                className="mt-5 px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm"
                            >
                                <Plus size={16} /> Create your first webhook
                            </button>
                        </div>
                    ) : (
                        <div className="bg-white rounded-lg border border-[#E3E6EB] shadow-sm overflow-hidden">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-[#F6F7F9] border-b border-[#E3E6EB] text-xs font-bold text-[#697180] uppercase tracking-wider">
                                            <th className="py-3 px-4">Webhook & Event</th>
                                            <th className="py-3 px-4">Target URL</th>
                                            <th className="py-3 px-4">Status</th>
                                            <th className="py-3 px-4">Delivery Stats</th>
                                            <th className="py-3 px-4 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#EEF0F4] text-sm">
                                        {webhooks.map(wh => {
                                            const badge = getEventBadge(wh.event);
                                            const isTesting = testingWebhookId === wh.id;

                                            return (
                                                <tr key={wh.id} className="hover:bg-slate-50/70 transition-colors">
                                                    {/* Name & Event Badge */}
                                                    <td className="py-4 px-4 align-top">
                                                        <div className="font-bold text-[#1B1F27]">{wh.name}</div>
                                                        <div className="mt-1 flex items-center gap-2">
                                                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.color}`}>
                                                                {badge.label}
                                                            </span>
                                                            {wh.secret_token && (
                                                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-medium" title="HMAC Signature Verification Enabled">
                                                                    <Lock size={11} className="text-emerald-600" /> Signed
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* URL (Truncated) */}
                                                    <td className="py-4 px-4 align-top">
                                                        <div className="flex items-center gap-1.5">
                                                            <code className="text-xs font-mono text-[#1B1F27] bg-[#F6F7F9] px-2 py-1 rounded max-w-[220px] sm:max-w-xs md:max-w-sm truncate block" title={wh.url}>
                                                                {wh.url}
                                                            </code>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleCopyUrl(wh.url, wh.id)}
                                                                className="p-1 text-slate-500 hover:text-slate-700 transition-colors"
                                                                title="Copy endpoint URL"
                                                            >
                                                                {copiedUrlId === wh.id ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                                                            </button>
                                                        </div>
                                                        <div className="text-[11px] text-[#697180] mt-1">
                                                            Max retries: <span className="font-semibold">{wh.max_retries ?? 3}</span>
                                                        </div>
                                                    </td>

                                                    {/* Active Toggle */}
                                                    <td className="py-4 px-4 align-top">
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                role="switch"
                                                                aria-checked={wh.is_active}
                                                                onClick={() => handleToggleActive(wh)}
                                                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                                                    wh.is_active ? 'bg-emerald-600' : 'bg-slate-300'
                                                                }`}
                                                                title={wh.is_active ? 'Pause delivery' : 'Resume delivery'}
                                                            >
                                                                <span
                                                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                                                        wh.is_active ? 'translate-x-4' : 'translate-x-0'
                                                                    }`}
                                                                />
                                                            </button>
                                                            <span className={`text-xs font-bold ${wh.is_active ? 'text-emerald-700' : 'text-slate-500'}`}>
                                                                {wh.is_active ? 'Active' : 'Paused'}
                                                            </span>
                                                        </div>
                                                    </td>

                                                    {/* Delivery Stats */}
                                                    <td className="py-4 px-4 align-top">
                                                        <div className="flex items-center gap-2">
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200" title="Successful deliveries">
                                                                <CheckCircle2 size={12} /> {wh.success_count || 0}
                                                            </span>
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200" title="Failed deliveries">
                                                                <AlertCircle size={12} /> {wh.failure_count || 0}
                                                            </span>
                                                        </div>
                                                        <div className="text-[11px] text-[#697180] mt-1 flex items-center gap-1">
                                                            <Clock size={11} />
                                                            {wh.last_triggered ? (
                                                                <span>Fired {new Date(wh.last_triggered).toLocaleDateString()}</span>
                                                            ) : (
                                                                <span>Never fired</span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* Actions */}
                                                    <td className="py-4 px-4 align-top text-right">
                                                        <div className="flex items-center justify-end gap-1.5">
                                                            <button
                                                                onClick={() => handleTestWebhook(wh.id)}
                                                                disabled={isTesting}
                                                                className="px-2.5 py-1 text-xs font-bold text-slate-700 bg-[#F6F7F9] hover:bg-[#EEF0F4] rounded-md flex items-center gap-1 transition-colors"
                                                                title="Send test payload"
                                                            >
                                                                {isTesting ? (
                                                                    <RefreshCw size={13} className="animate-spin text-[#3B54D6]" />
                                                                ) : (
                                                                    <PlayCircle size={13} className="text-emerald-600" />
                                                                )}
                                                                <span>Test</span>
                                                            </button>

                                                            <button
                                                                onClick={() => handleOpenLogs(wh)}
                                                                className="px-2.5 py-1 text-xs font-bold text-slate-700 bg-[#F6F7F9] hover:bg-[#EEF0F4] rounded-md flex items-center gap-1 transition-colors"
                                                                title="View delivery logs"
                                                            >
                                                                <Activity size={13} className="text-[#3B54D6]" />
                                                                <span>Logs</span>
                                                            </button>

                                                            <button
                                                                onClick={() => handleOpenEditModal(wh)}
                                                                className="p-1.5 text-slate-600 hover:text-[#3B54D6] hover:bg-[#EEF0F4] rounded-md transition-colors"
                                                                title="Edit webhook configuration"
                                                            >
                                                                <Edit2 size={14} />
                                                            </button>

                                                            <button
                                                                onClick={() => handleDeleteWebhook(wh)}
                                                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                                                                title="Delete webhook"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* TAB 2: APP TOKEN STORAGE */}
            {activeTab === 'apps' && (
                <div className="space-y-6">
                    <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 text-blue-900 flex items-start gap-3">
                        <Info size={20} className="text-[#3B54D6] shrink-0 mt-0.5" />
                        <div>
                            <h3 className="font-bold text-sm">App cards save a token only</h3>
                            <p className="text-xs text-blue-800 mt-1 leading-relaxed">
                                GitHub, GitLab, Slack and Jira cards below store an access token on your account. They do not start a sync, import or message send.
                                Real issue sync and Jira CSV import are in Code Sync & Import. Real Slack and Teams messages use the incoming webhooks below.
                                Tokens are stored on the server and are not returned by the API.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {APP_TOOLS.map(tool => {
                            const connection = connectedApps.find(c => c.provider?.toLowerCase() === tool.id.toLowerCase());
                            const isConnected = Boolean(connection);

                            return (
                                <div key={tool.id} className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm flex flex-col justify-between">
                                    <div className="flex gap-4">
                                        <div className="w-12 h-12 bg-[#F6F7F9] rounded-lg flex items-center justify-center text-[#1B1F27] shrink-0">
                                            {tool.icon}
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex items-center gap-2">
                                                <h3 className="font-bold text-[#1B1F27] text-lg">{tool.name}</h3>
                                                {isConnected ? (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                                        <CheckCircle2 size={11} /> Token saved
                                                    </span>
                                                ) : (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                                        No token saved
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-sm text-[#697180] mt-1.5 leading-relaxed">{tool.desc}</p>
                                            <p className="text-xs text-[#4B5563] mt-2 leading-relaxed">
                                                <span className="font-semibold text-[#1B1F27]">{tool.realLabel}:</span> {tool.real}
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => openRealTool(tool)}
                                                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#3B54D6] hover:underline"
                                            >
                                                {tool.tab ? 'Open Code Sync & Import' : 'Go to Slack webhook'} <ExternalLink size={12} />
                                            </button>
                                            {isConnected && connection.created_at && (
                                                <p className="text-[11px] text-[#697180] mt-2 flex items-center gap-1">
                                                    <Clock size={12} /> Token saved on {new Date(connection.created_at).toLocaleDateString()}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="mt-5 pt-4 border-t border-[#E3E6EB] flex items-center justify-between">
                                        <a
                                            href={tool.docUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-xs text-[#3B54D6] hover:underline flex items-center gap-1 font-semibold"
                                        >
                                            Documentation <ExternalLink size={12} />
                                        </a>

                                        {isConnected ? (
                                            <button
                                                onClick={() => handleDisconnectApp(tool)}
                                                className="px-3.5 py-1.5 bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                                            >
                                                <Trash2 size={13} /> Remove token
                                            </button>
                                        ) : (
                                            <button
                                                onClick={() => { setConnectAppModal(tool); setConnectToken(''); }}
                                                className="px-3.5 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                                            >
                                                <Plus size={13} /> Save token
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Slack Notification Delivery Dispatcher */}
                    <div id="slack-webhook" className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center shrink-0">
                                <Slack size={20} />
                            </div>
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-bold text-[#1B1F27] text-sm">Slack Outbound Notification Delivery</h3>
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                        Working — sends real messages
                                    </span>
                                </div>
                                <p className="text-xs text-[#697180] mt-0.5">
                                    Send live messages to a Slack channel with an Incoming Webhook URL. This is one real Slack path; a saved app token can also send messages.
                                </p>
                            </div>
                        </div>
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                setSendingSlack(true);
                                try {
                                    await api.post('/automation/webhooks/send-slack/', {
                                        webhook_url: slackWebhookUrl,
                                        message: slackMessage,
                                    });
                                    showToast('Slack notification delivered!', 'success');
                                } catch (err) {
                                    showToast(err.response?.data?.error || 'Failed to deliver Slack notification', 'error');
                                } finally {
                                    setSendingSlack(false);
                                }
                            }}
                            className="grid grid-cols-1 md:grid-cols-3 gap-3"
                        >
                            <input
                                type="url"
                                placeholder="https://hooks.slack.com/services/..."
                                value={slackWebhookUrl}
                                onChange={e => setSlackWebhookUrl(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <input
                                type="text"
                                placeholder="Notification message..."
                                value={slackMessage}
                                onChange={e => setSlackMessage(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <button
                                type="submit"
                                disabled={sendingSlack}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                            >
                                {sendingSlack ? 'Sending...' : 'Send Slack Notification'}
                            </button>
                        </form>
                    </div>

                    {/* Slack app token delivery (saved OAuth/bot token) */}
                    <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center shrink-0">
                                <Slack size={20} />
                            </div>
                            <div>
                                <h3 className="font-bold text-[#1B1F27] text-sm">Slack App Message Delivery</h3>
                                <p className="text-xs text-[#697180] mt-0.5">
                                    Send a message through a saved Slack app token. Connect a Slack token in App Tokens first.
                                </p>
                            </div>
                        </div>
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                setSendingSlackApp(true);
                                try {
                                    await api.post('/automation/webhooks/send-slack/', {
                                        channel: slackAppChannel,
                                        message: slackMessage,
                                    });
                                    showToast('Slack app message delivered!', 'success');
                                } catch (err) {
                                    showToast(err.response?.data?.error || 'Failed to deliver Slack app message', 'error');
                                } finally {
                                    setSendingSlackApp(false);
                                }
                            }}
                            className="grid grid-cols-1 md:grid-cols-3 gap-3"
                        >
                            <input
                                type="text"
                                placeholder="Channel ID (e.g. C123456)"
                                value={slackAppChannel}
                                onChange={e => setSlackAppChannel(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <input
                                type="text"
                                placeholder="Notification message..."
                                value={slackMessage}
                                onChange={e => setSlackMessage(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <button
                                type="submit"
                                disabled={sendingSlackApp}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                            >
                                {sendingSlackApp ? 'Sending...' : 'Send via Slack App'}
                            </button>
                        </form>
                    </div>

                    <SlackAppSync />

                    <TeamsAppSync />

                    <GoogleDriveAppSync />

                    <DropboxAppSync />

                    {/* Microsoft Teams notification delivery */}
                    <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-violet-50 text-violet-600 rounded-lg flex items-center justify-center shrink-0">
                                <MessageSquare size={20} />
                            </div>
                            <div>
                                <h3 className="font-bold text-[#1B1F27] text-sm">Microsoft Teams Notification Delivery</h3>
                                <p className="text-xs text-[#697180] mt-0.5">
                                    Send a message to a Teams channel with an Incoming Webhook URL.
                                </p>
                            </div>
                        </div>
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                setSendingTeams(true);
                                try {
                                    await api.post('/automation/webhooks/send-teams/', {
                                        webhook_url: teamsWebhookUrl,
                                        message: teamsMessage,
                                    });
                                    showToast('Teams notification delivered!', 'success');
                                } catch (err) {
                                    showToast(err.response?.data?.error || 'Failed to deliver Teams notification', 'error');
                                } finally {
                                    setSendingTeams(false);
                                }
                            }}
                            className="grid grid-cols-1 md:grid-cols-3 gap-3"
                        >
                            <input
                                type="url"
                                placeholder="https://...webhook.office.com/..."
                                value={teamsWebhookUrl}
                                onChange={e => setTeamsWebhookUrl(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <input
                                type="text"
                                placeholder="Notification message..."
                                value={teamsMessage}
                                onChange={e => setTeamsMessage(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <button
                                type="submit"
                                disabled={sendingTeams}
                                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                            >
                                {sendingTeams ? 'Sending...' : 'Send Teams Notification'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* TAB: CODE SYNC & BOARD IMPORT */}
            {activeTab === 'sync' && (
                <div className="space-y-8">
                    <IntegrationsSync />
                    <CalendarSync />
                </div>
            )}

            {/* TAB 3: DEVELOPER API & STUDIO */}
            {activeTab === 'api' && (
                <div className="space-y-8">
                    {/* Developer API Card */}
                    <div className="p-6 bg-[#EAEDFB] rounded-lg border border-[#C5CFF5]">
                        <div className="flex flex-col lg:flex-row items-start justify-between gap-6">
                            <div>
                                <h3 className="font-bold text-[#2E42B4] flex items-center gap-2 text-lg">
                                    <Code size={22} /> Developer API & OpenAPI Documentation
                                </h3>
                                <p className="text-[#1B1F27] mt-2 text-sm leading-relaxed max-w-2xl">
                                    Build integrations with the REST API. Interactive Swagger and ReDoc documentation are generated from the live API.
                                    Requests use the Bearer JWT of the signed-in user, or a personal API key in the X-API-Key header.
                                </p>
                                <div className="mt-3 flex items-center gap-4 text-xs text-slate-700 font-mono">
                                    <span className="flex items-center gap-1 font-bold">
                                        <Shield size={14} className="text-emerald-700" /> Auth: Bearer JWT or API key
                                    </span>
                                    <span>Base: {apiUrl('')}</span>
                                </div>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-3">
                                <a
                                    href={apiDocsUrl('docs')}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-4 py-2.5 bg-[#3B54D6] text-white rounded-lg font-bold text-sm hover:bg-[#4A62E0] flex items-center gap-2 shadow-sm"
                                >
                                    Open Swagger UI <ExternalLink size={16} />
                                </a>
                                <a
                                    href={apiDocsUrl('redoc')}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-4 py-2.5 bg-white text-[#3B54D6] border border-[#3B54D6] rounded-lg font-bold text-sm hover:bg-blue-50 flex items-center gap-2 shadow-sm"
                                >
                                    ReDoc Spec <ExternalLink size={16} />
                                </a>
                            </div>
                        </div>
                    </div>

                    {/* Personal API Keys Card */}
                    <div className="p-6 bg-white rounded-lg border border-[#E3E6EB]">
                        <h3 className="font-bold text-[#1B1F27] text-lg">Personal API Keys</h3>
                        <p className="text-sm text-[#697180] mt-1">
                            A key acts as your account and follows your company and project permissions.
                            Send it in the <code className="font-mono">X-API-Key</code> header.
                        </p>
                        <form onSubmit={handleCreateToken} className="mt-4 flex flex-col sm:flex-row gap-3">
                            <input
                                type="text"
                                value={newTokenName}
                                onChange={e => setNewTokenName(e.target.value)}
                                placeholder="Key name, for example: CI script"
                                maxLength={100}
                                className="flex-1 px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm focus:border-[#3B54D6] outline-none"
                            />
                            <button
                                type="submit"
                                disabled={creatingToken || !newTokenName.trim()}
                                className="px-4 py-2 bg-[#3B54D6] hover:bg-[#4A62E0] text-white rounded-lg text-sm font-bold disabled:opacity-50"
                            >
                                {creatingToken ? 'Creating...' : 'Create key'}
                            </button>
                        </form>
                        {createdToken && (
                            <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-lg">
                                <p className="text-xs font-bold text-amber-800">
                                    Copy this key now. It is shown only once.
                                </p>
                                <div className="mt-2 flex items-center gap-2">
                                    <code className="flex-1 break-all text-xs font-mono text-[#1B1F27] bg-white px-3 py-2 rounded border border-amber-200">
                                        {createdToken}
                                    </code>
                                    <button
                                        type="button"
                                        onClick={() => handleCopyToken(createdToken)}
                                        className="px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs font-bold text-amber-800 flex items-center gap-1"
                                    >
                                        <Copy size={14} /> Copy
                                    </button>
                                </div>
                            </div>
                        )}
                        <div className="mt-5">
                            {loadingApiTokens ? (
                                <p className="text-xs text-[#697180]">Loading keys...</p>
                            ) : apiTokens.length === 0 ? (
                                <p className="text-xs text-[#697180]">You have no API keys.</p>
                            ) : (
                                <div className="divide-y divide-[#E3E6EB] border border-[#E3E6EB] rounded-lg">
                                    {apiTokens.map(token => (
                                        <div key={token.id} className="p-3 flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-[#1B1F27] truncate">{token.name}</p>
                                                <p className="text-xs text-[#697180] font-mono">
                                                    {token.prefix}... | Created {new Date(token.created_at).toLocaleDateString()}
                                                    {token.last_used_at ? ` | Last used ${new Date(token.last_used_at).toLocaleDateString()}` : ' | Never used'}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteToken(token)}
                                                className="px-3 py-1.5 text-xs font-bold text-rose-600 border border-rose-200 rounded-lg hover:bg-rose-50 flex items-center gap-1"
                                            >
                                                <Trash2 size={14} /> Revoke
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL: CREATE / EDIT WEBHOOK */}
            {showWebhookModal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
                        <div className="flex items-center justify-between pb-3 border-b border-[#E3E6EB] mb-4">
                            <div className="flex items-center gap-2">
                                <div className="p-2 bg-blue-50 text-[#3B54D6] rounded-lg">
                                    <WebhookIcon size={18} />
                                </div>
                                <div>
                                    <h3 className="text-[15px] font-semibold text-[#1B1F27]">
                                        {editingWebhookId ? 'Edit Webhook' : 'Create Webhook'}
                                    </h3>
                                    <p className="text-xs text-[#697180]">Configure target endpoint and event subscription</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowWebhookModal(false)}
                                className="p-1.5 hover:bg-[#EEF0F4] rounded-lg transition-colors text-slate-500 hover:text-slate-700"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmitWebhook} className="space-y-4">
                            {/* Name */}
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                    Webhook Name <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. CI/CD Deploy Trigger"
                                    value={webhookForm.name}
                                    onChange={e => setWebhookForm({ ...webhookForm, name: e.target.value })}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] focus:ring-1 focus:ring-[#3B54D6]"
                                />
                            </div>

                            {/* URL */}
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                    Target Endpoint URL <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="url"
                                    required
                                    placeholder="https://example.com/api/webhook"
                                    value={webhookForm.url}
                                    onChange={e => setWebhookForm({ ...webhookForm, url: e.target.value })}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] focus:ring-1 focus:ring-[#3B54D6] font-mono text-xs"
                                />
                            </div>

                            {/* Event Select Dropdown (all 8 event choices) */}
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                    Trigger Event <span className="text-rose-500">*</span>
                                </label>
                                <select
                                    value={webhookForm.event}
                                    onChange={e => setWebhookForm({ ...webhookForm, event: e.target.value })}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] bg-white font-medium text-[#1B1F27]"
                                >
                                    {EVENT_CHOICES.map(c => (
                                        <option key={c.value} value={c.value}>
                                            {c.label} ({c.value})
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Secret Token */}
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                    Secret Token <span className="text-slate-500 font-normal lowercase">(optional)</span>
                                </label>
                                <div className="relative">
                                    <input
                                        type={showSecret ? 'text' : 'password'}
                                        placeholder="Secret for payload signature / token validation"
                                        value={webhookForm.secret_token}
                                        onChange={e => setWebhookForm({ ...webhookForm, secret_token: e.target.value })}
                                        className="w-full pl-3 pr-10 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] font-mono text-xs"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowSecret(!showSecret)}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-600 p-1"
                                    >
                                        {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                                    </button>
                                </div>
                                <p className="text-[11px] text-[#697180] mt-1">
                                    Delivered via headers for HMAC-SHA256 signature verification.
                                </p>
                            </div>

                            {/* Max Retries & Is Active */}
                            <div className="grid grid-cols-2 gap-4 pt-1">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                        Max Retries
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        max="10"
                                        value={webhookForm.max_retries}
                                        onChange={e => setWebhookForm({ ...webhookForm, max_retries: parseInt(e.target.value) || 0 })}
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6]"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-2">
                                        Active Status
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer mt-1">
                                        <input
                                            type="checkbox"
                                            checked={webhookForm.is_active}
                                            onChange={e => setWebhookForm({ ...webhookForm, is_active: e.target.checked })}
                                            className="w-4 h-4 text-[#3B54D6] rounded border-[#E3E6EB] focus:ring-[#3B54D6]"
                                        />
                                        <span className="text-sm font-medium text-[#1B1F27]">
                                            {webhookForm.is_active ? 'Active (Live)' : 'Paused'}
                                        </span>
                                    </label>
                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="flex justify-end gap-2 pt-4 border-t border-[#E3E6EB] mt-4">
                                <button
                                    type="button"
                                    onClick={() => setShowWebhookModal(false)}
                                    className="px-4 py-2 border border-[#E3E6EB] rounded-lg text-sm font-bold text-[#4B5563] hover:bg-[#F6F7F9] transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={submittingWebhook}
                                    className="px-5 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-bold transition-all shadow-sm flex items-center gap-1.5"
                                >
                                    {submittingWebhook && <RefreshCw size={14} className="animate-spin" />}
                                    <span>{editingWebhookId ? 'Update Webhook' : 'Save Webhook'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: WEBHOOK LOGS */}
            {selectedWebhookForLogs && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="flex items-center justify-between p-5 border-b border-[#E3E6EB]">
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="text-[15px] font-semibold text-[#1B1F27] truncate">
                                        Delivery Logs: {selectedWebhookForLogs.name}
                                    </h3>
                                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                        {selectedWebhookForLogs.event}
                                    </span>
                                </div>
                                <p className="text-xs text-[#697180] mt-0.5 truncate font-mono">
                                    {selectedWebhookForLogs.url}
                                </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 ml-3">
                                <button
                                    onClick={() => handleTestWebhook(selectedWebhookForLogs.id)}
                                    disabled={testingWebhookId === selectedWebhookForLogs.id}
                                    className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold transition-all shadow-sm flex items-center gap-1"
                                >
                                    {testingWebhookId === selectedWebhookForLogs.id ? (
                                        <RefreshCw size={13} className="animate-spin" />
                                    ) : (
                                        <PlayCircle size={13} />
                                    )}
                                    <span>Test Again</span>
                                </button>

                                <button
                                    onClick={() => setSelectedWebhookForLogs(null)}
                                    className="p-1.5 hover:bg-[#EEF0F4] rounded-lg transition-colors text-slate-500 hover:text-slate-700"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Logs Content List */}
                        <div className="p-5 overflow-y-auto space-y-3 flex-1">
                            {loadingLogs ? (
                                <div className="py-12 text-center text-[#697180]">
                                    <div className="p-4"><SkeletonList items={3} /></div>
                                </div>
                            ) : webhookLogs.length === 0 ? (
                                <div className="py-12 text-center border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                    <Activity size={36} className="mx-auto mb-2 text-slate-300" />
                                    <p className="font-bold text-[#1B1F27]">No delivery attempts recorded yet</p>
                                    <p className="text-xs text-[#697180] mt-1 max-w-sm mx-auto">
                                        Click "Test Again" above to dispatch a test payload to this webhook endpoint.
                                    </p>
                                </div>
                            ) : (
                                webhookLogs.map((log, index) => {
                                    const isSuccess = log.status === 'SUCCESS';
                                    const isRetry = log.status === 'RETRY';

                                    return (
                                        <div
                                            key={log.id || index}
                                            className="p-4 rounded-lg border border-[#E3E6EB] bg-white hover:border-slate-300 transition-all space-y-2.5 shadow-sm"
                                        >
                                            <div className="flex items-center justify-between flex-wrap gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span
                                                        className={`px-2.5 py-0.5 rounded text-xs font-bold flex items-center gap-1 border ${
                                                            isSuccess
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : isRetry
                                                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                                : 'bg-rose-50 text-rose-700 border-rose-200'
                                                        }`}
                                                    >
                                                        {isSuccess ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                                                        {log.status}
                                                    </span>

                                                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#F6F7F9] text-[#1B1F27] font-bold border border-[#E3E6EB]">
                                                        {log.status_code ? `HTTP ${log.status_code}` : 'No Status Code'}
                                                    </span>

                                                    <span className="text-xs text-[#697180]">
                                                        Attempt #{log.attempt_number || 1}
                                                    </span>
                                                </div>

                                                <div className="text-xs text-[#697180] flex items-center gap-1">
                                                    <Clock size={12} />
                                                    {log.created_at ? new Date(log.created_at).toLocaleString() : 'Recent'}
                                                </div>
                                            </div>

                                            {/* Truncated Response Box */}
                                            <div className="bg-[#F6F7F9] rounded-lg p-3 font-mono text-xs text-[#1B1F27] border border-[#E3E6EB]">
                                                <div className="text-[10px] uppercase font-bold text-[#697180] mb-1">Response Body</div>
                                                <pre className="whitespace-pre-wrap break-all max-h-28 overflow-y-auto font-mono text-[11px] leading-relaxed">
                                                    {log.response_body || log.error_message || '(Empty response body)'}
                                                </pre>
                                            </div>

                                            {/* Collapsible Request Payload */}
                                            {log.request_payload && (
                                                <details className="text-xs text-slate-600">
                                                    <summary className="cursor-pointer text-[11px] font-bold text-[#3B54D6] hover:underline select-none">
                                                        Inspect Request Payload
                                                    </summary>
                                                    <pre className="mt-1.5 p-2.5 bg-slate-900 text-slate-100 rounded-lg font-mono text-[11px] overflow-x-auto max-h-36">
                                                        {JSON.stringify(log.request_payload, null, 2)}
                                                    </pre>
                                                </details>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Footer */}
                        <div className="p-4 border-t border-[#E3E6EB] flex justify-between items-center text-xs text-[#697180] bg-[#F6F7F9] rounded-b-xl">
                            <span>Showing up to 20 most recent deliveries</span>
                            <button
                                onClick={() => setSelectedWebhookForLogs(null)}
                                className="px-4 py-1.5 bg-white border border-[#E3E6EB] rounded-lg text-xs font-bold text-[#4B5563] hover:bg-slate-50 transition-colors"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Connect App Modal */}
            {connectAppModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setConnectAppModal(null)}>
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in border border-[#E3E6EB]" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                            <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-lg bg-[#F6F7F9] flex items-center justify-center">{connectAppModal.icon}</div>
                                <div>
                                    <h3 className="font-bold text-[#1B1F27] text-sm">Save {connectAppModal.name} token</h3>
                                    <p className="text-[11px] text-[#697180]">Token storage only — no sync starts</p>
                                </div>
                            </div>
                            <button onClick={() => setConnectAppModal(null)} className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={handleConnectApp} className="p-6 space-y-4">
                            <p className="text-xs text-[#697180] leading-relaxed">
                                This saves a personal access token for <strong>{connectAppModal.name}</strong> on your account. It does not start a sync, import or message send. The token is stored on the server and hidden from API responses.
                            </p>
                            <p className="text-xs text-[#4B5563] leading-relaxed">
                                <strong>{connectAppModal.realLabel}:</strong> {connectAppModal.real}
                            </p>
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">
                                    Access Token / API Key <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="password"
                                    required
                                    autoFocus
                                    value={connectToken}
                                    onChange={e => setConnectToken(e.target.value)}
                                    placeholder={`Enter token for ${connectAppModal.name}...`}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none font-mono text-xs"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setConnectAppModal(null)}
                                    className="px-4 py-2 border border-[#E3E6EB] text-[#4B5563] rounded text-xs font-bold hover:bg-[#F6F7F9]"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={connectingApp || !connectToken.trim()}
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-xs font-bold transition disabled:opacity-50"
                                >
                                    {connectingApp ? 'Saving...' : 'Save token'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Integrations;
