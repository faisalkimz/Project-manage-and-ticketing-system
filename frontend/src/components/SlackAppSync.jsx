import { useEffect, useState } from 'react';
import {
    Slack, RefreshCw, Trash2, ExternalLink, AlertCircle, CheckCircle2, Hash, Lock,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmModal';

const listOf = (data) => (Array.isArray(data) ? data : (data?.results || []));

const errorText = (err, fallback) => {
    const data = err.response?.data;
    if (!data) return err.message || fallback;
    if (typeof data === 'string') return data;
    if (data.error) return data.error;
    if (data.detail) return data.detail;
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return first[0];
    return typeof first === 'string' ? first : fallback;
};

const SlackAppSync = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [connections, setConnections] = useState([]);
    const [channels, setChannels] = useState([]);
    const [projects, setProjects] = useState([]);
    const [authorize, setAuthorize] = useState({ configured: false, url: '' });
    const [loading, setLoading] = useState(true);
    const [syncingId, setSyncingId] = useState(null);
    const [savingChannelId, setSavingChannelId] = useState(null);

    const loadAll = async () => {
        try {
            const [connRes, authRes, channelRes, projectRes] = await Promise.all([
                api.get('/integrations/slack/connections/'),
                api.get('/integrations/slack/connections/authorize/'),
                api.get('/integrations/slack/channels/'),
                api.get('/projects/projects/'),
            ]);
            setConnections(listOf(connRes.data));
            setAuthorize(authRes.data || { configured: false, url: '' });
            setChannels(listOf(channelRes.data));
            setProjects(listOf(projectRes.data));
        } catch (err) {
            showToast(errorText(err, 'Failed to load Slack app sync.'), 'error');
        }
    };

    useEffect(() => {
        (async () => {
            await loadAll();
            setLoading(false);
        })();
    }, []);

    const connect = () => {
        if (!authorize.url) {
            showToast('Slack app sign-in is not configured. Set SLACK_CLIENT_ID and SLACK_CLIENT_SECRET.', 'error');
            return;
        }
        window.location.href = authorize.url;
    };

    const syncNow = async (connection) => {
        setSyncingId(connection.id);
        try {
            const res = await api.post(`/integrations/slack/connections/${connection.id}/sync/`);
            const summary = res.data.summary || {};
            showToast(
                `Slack sync: ${summary.channels || 0} channel(s) found, `
                + `${summary.messages || 0} message(s), ${summary.tasks_created || 0} task(s) created.`,
                'success',
            );
            await loadAll();
        } catch (err) {
            showToast(errorText(err, 'Slack sync failed.'), 'error');
            await loadAll();
        } finally {
            setSyncingId(null);
        }
    };

    const disconnect = async (connection) => {
        const confirmed = await confirm({
            title: 'Disconnect Slack app',
            message: 'Saved channels and message links for this Slack workspace will be removed. Linked tasks stay in their projects.',
            confirmText: 'Disconnect',
            cancelText: 'Cancel',
            isDanger: true,
        });
        if (!confirmed) return;
        try {
            await api.delete(`/integrations/slack/connections/${connection.id}/`);
            showToast('Slack app disconnected.', 'info');
            await loadAll();
        } catch (err) {
            showToast(errorText(err, 'Could not disconnect the Slack app.'), 'error');
        }
    };

    const updateChannel = async (channel, changes) => {
        setSavingChannelId(channel.id);
        try {
            const res = await api.patch(`/integrations/slack/channels/${channel.id}/`, changes);
            setChannels(prev => prev.map(row => row.id === channel.id ? res.data : row));
            const delta = Number(res.data.sync_enabled) - Number(channel.sync_enabled);
            if (delta) {
                setConnections(prev => prev.map(conn => conn.id === res.data.connection
                    ? { ...conn, enabled_channel_count: conn.enabled_channel_count + delta }
                    : conn));
            }
            showToast(
                res.data.sync_enabled
                    ? (res.data.project ? `#${res.data.name} will turn new messages into tasks.` : `#${res.data.name} is on. Pick a project to make tasks.`)
                    : `#${res.data.name} is off.`,
                'success',
            );
        } catch (err) {
            showToast(errorText(err, 'Could not update the channel.'), 'error');
        } finally {
            setSavingChannelId(null);
        }
    };

    if (loading) {
        return (
            <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm text-xs text-[#697180]">
                Loading Slack app sync...
            </div>
        );
    }

    return (
        <div id="slack-app-sync" className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center shrink-0">
                        <Slack size={20} />
                    </div>
                    <div>
                        <h3 className="font-bold text-[#1B1F27] text-sm">Slack App Sync</h3>
                        <p className="text-xs text-[#697180] mt-0.5">
                            Connect a Slack app with OAuth to list channels, refresh the bot token, and turn new channel messages into project tasks.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={connect}
                    disabled={!authorize.configured}
                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                >
                    <ExternalLink size={13} /> Connect Slack app
                </button>
            </div>

            {!authorize.configured && (
                <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    <span>
                        Slack OAuth is off until <code>SLACK_CLIENT_ID</code> and <code>SLACK_CLIENT_SECRET</code> are set on the server.
                        Slack Events callbacks also need <code>SLACK_SIGNING_SECRET</code>.
                    </span>
                </div>
            )}

            {connections.length === 0 ? (
                <p className="text-xs text-[#697180]">
                    No Slack app connected yet. Incoming webhooks still send messages without a connection.
                </p>
            ) : connections.map(connection => {
                const rows = channels.filter(ch => ch.connection === connection.id);
                const summary = connection.last_sync_summary || {};
                return (
                    <div key={connection.id} className="border border-[#E3E6EB] rounded-lg p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-sm text-[#1B1F27]">
                                        {connection.team_name || connection.team_id || 'Slack workspace'}
                                    </span>
                                    {connection.last_sync_status === 'SUCCESS' && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                            <CheckCircle2 size={11} /> Synced
                                        </span>
                                    )}
                                    {connection.last_sync_status === 'FAILED' && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
                                            <AlertCircle size={11} /> Sync failed
                                        </span>
                                    )}
                                    {connection.has_refresh_token && (
                                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-700">
                                            Token refresh on
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-[#697180] mt-1">
                                    {connection.last_synced_at
                                        ? `Last sync: ${new Date(connection.last_synced_at).toLocaleString()}`
                                        : 'Never synced'}
                                    {' · '}
                                    {connection.enabled_channel_count}/{connection.channel_count} channel(s) on
                                    {connection.last_sync_status === 'SUCCESS' && (
                                        <> · {summary.tasks_created || 0} task(s) created in the last sync</>
                                    )}
                                </p>
                                {connection.last_sync_error && (
                                    <p className="text-xs text-rose-700 mt-1">{connection.last_sync_error}</p>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => syncNow(connection)}
                                    disabled={syncingId === connection.id}
                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold disabled:opacity-50 flex items-center gap-1.5"
                                >
                                    <RefreshCw size={13} className={syncingId === connection.id ? 'animate-spin' : ''} />
                                    {syncingId === connection.id ? 'Syncing...' : 'Sync now'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => disconnect(connection)}
                                    className="p-1.5 text-[#697180] hover:text-rose-600 hover:bg-rose-50 rounded"
                                    aria-label="Disconnect Slack app"
                                >
                                    <Trash2 size={15} />
                                </button>
                            </div>
                        </div>

                        {rows.length === 0 ? (
                            <p className="text-xs text-[#697180]">
                                No channels yet. Run Sync now to list channels from Slack.
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="text-left text-[#697180] border-b border-[#E3E6EB]">
                                            <th className="py-2 pr-3 font-semibold">Channel</th>
                                            <th className="py-2 pr-3 font-semibold">Turn into tasks</th>
                                            <th className="py-2 font-semibold">Project for new messages</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.map(channel => (
                                            <tr key={channel.id} className="border-b last:border-0 border-[#F1F3F6]">
                                                <td className="py-2 pr-3">
                                                    <span className="inline-flex items-center gap-1 text-[#1B1F27]">
                                                        {channel.is_private ? <Lock size={12} /> : <Hash size={12} />}
                                                        {channel.name}
                                                    </span>
                                                    {channel.is_archived && (
                                                        <span className="ml-2 text-[10px] text-[#697180]">archived</span>
                                                    )}
                                                </td>
                                                <td className="py-2 pr-3">
                                                    <input
                                                        type="checkbox"
                                                        checked={channel.sync_enabled}
                                                        disabled={savingChannelId === channel.id || channel.is_archived}
                                                        onChange={(e) => updateChannel(channel, { sync_enabled: e.target.checked })}
                                                        aria-label={`Turn new messages in ${channel.name} into tasks`}
                                                    />
                                                </td>
                                                <td className="py-2">
                                                    <select
                                                        value={channel.project || ''}
                                                        disabled={savingChannelId === channel.id}
                                                        onChange={(e) => updateChannel(channel, {
                                                            project: e.target.value ? Number(e.target.value) : null,
                                                        })}
                                                        aria-label={`Project for ${channel.name}`}
                                                        className="px-2 py-1 border border-[#E3E6EB] rounded text-xs bg-white max-w-[220px]"
                                                    >
                                                        <option value="">No project</option>
                                                        {projects.map(project => (
                                                            <option key={project.id} value={project.id}>{project.name}</option>
                                                        ))}
                                                    </select>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default SlackAppSync;
