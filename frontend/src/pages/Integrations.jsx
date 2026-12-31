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
import { EVENT_CHOICES, getEventBadge, ISSUE_SYNC_REAL, APP_TOOLS } from './integrations/constants';
import WebhooksTab from './integrations/WebhooksTab';
import AppsTab from './integrations/AppsTab';
import ApiTab from './integrations/ApiTab';
import IntegrationsModals from './integrations/IntegrationsModals';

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
                <WebhooksTab activeTab={activeTab} copiedUrlId={copiedUrlId} handleCopyUrl={handleCopyUrl} handleDeleteWebhook={handleDeleteWebhook} handleOpenCreateModal={handleOpenCreateModal} handleOpenEditModal={handleOpenEditModal} handleOpenLogs={handleOpenLogs} handleTestWebhook={handleTestWebhook} handleToggleActive={handleToggleActive} loadingWebhooks={loadingWebhooks} testingWebhookId={testingWebhookId} webhooks={webhooks} />
            )}

            {/* TAB 2: APP TOKEN STORAGE */}
            {activeTab === 'apps' && (
                <AppsTab activeTab={activeTab} connectedApps={connectedApps} handleDisconnectApp={handleDisconnectApp} openRealTool={openRealTool} sendingSlack={sendingSlack} sendingSlackApp={sendingSlackApp} sendingTeams={sendingTeams} setConnectAppModal={setConnectAppModal} setConnectToken={setConnectToken} setSendingSlack={setSendingSlack} setSendingSlackApp={setSendingSlackApp} setSendingTeams={setSendingTeams} setSlackAppChannel={setSlackAppChannel} setSlackMessage={setSlackMessage} setSlackWebhookUrl={setSlackWebhookUrl} setTeamsMessage={setTeamsMessage} setTeamsWebhookUrl={setTeamsWebhookUrl} showToast={showToast} slackAppChannel={slackAppChannel} slackMessage={slackMessage} slackWebhookUrl={slackWebhookUrl} teamsMessage={teamsMessage} teamsWebhookUrl={teamsWebhookUrl} webhooks={webhooks} />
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
                <ApiTab activeTab={activeTab} apiTokens={apiTokens} createdToken={createdToken} creatingToken={creatingToken} handleCopyToken={handleCopyToken} handleCreateToken={handleCreateToken} handleDeleteToken={handleDeleteToken} loadingApiTokens={loadingApiTokens} newTokenName={newTokenName} setNewTokenName={setNewTokenName} />
            )}
            <IntegrationsModals connectAppModal={connectAppModal} connectToken={connectToken} connectingApp={connectingApp} editingWebhookId={editingWebhookId} handleConnectApp={handleConnectApp} handleSubmitWebhook={handleSubmitWebhook} handleTestWebhook={handleTestWebhook} loadingLogs={loadingLogs} selectedWebhookForLogs={selectedWebhookForLogs} setConnectAppModal={setConnectAppModal} setConnectToken={setConnectToken} setSelectedWebhookForLogs={setSelectedWebhookForLogs} setShowSecret={setShowSecret} setShowWebhookModal={setShowWebhookModal} setWebhookForm={setWebhookForm} showSecret={showSecret} showWebhookModal={showWebhookModal} submittingWebhook={submittingWebhook} testingWebhookId={testingWebhookId} webhookForm={webhookForm} webhookLogs={webhookLogs} />
        </div>
    );
};

export default Integrations;
