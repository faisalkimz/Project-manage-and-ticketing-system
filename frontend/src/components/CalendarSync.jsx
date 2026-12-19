import { useEffect, useState } from 'react';
import {
    CalendarDays, RefreshCw, Trash2, Plus, CheckCircle2, AlertCircle, Clock, Pause, Play,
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

const statusStyle = (value) => {
    if (value === 'SUCCESS') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (value === 'PARTIAL') return 'bg-amber-50 text-amber-700 border-amber-200';
    if (value === 'FAILED') return 'bg-rose-50 text-rose-700 border-rose-200';
    return 'bg-slate-50 text-slate-600 border-slate-200';
};

const providerLabel = (provider) => (
    provider === 'OUTLOOK' ? 'Outlook Calendar' : 'Google Calendar'
);

const CalendarSync = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [connections, setConnections] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [syncingId, setSyncingId] = useState(null);
    const [form, setForm] = useState({
        provider: 'GOOGLE',
        access_token: '',
        refresh_token: '',
        calendar_id: '',
        sync_window_days: 30,
    });

    const loadConnections = async () => {
        try {
            const res = await api.get('/integrations/calendars/');
            setConnections(listOf(res.data));
        } catch (err) {
            showToast(errorText(err, 'Failed to load calendar connections.'), 'error');
        }
    };

    useEffect(() => {
        (async () => {
            await loadConnections();
            setLoading(false);
        })();
    }, []);

    const createConnection = async (e) => {
        e.preventDefault();
        if (!form.access_token.trim()) {
            showToast('Enter an access token for the calendar.', 'error');
            return;
        }
        setSaving(true);
        try {
            const res = await api.post('/integrations/calendars/', {
                provider: form.provider,
                access_token: form.access_token.trim(),
                refresh_token: form.refresh_token.trim(),
                calendar_id: form.calendar_id.trim(),
                sync_window_days: Number(form.sync_window_days) || 30,
            });
            setConnections(prev => [res.data, ...prev]);
            setForm(prev => ({
                ...prev, access_token: '', refresh_token: '', calendar_id: '',
            }));
            showToast('Calendar connected. Run Sync to add your due tasks.', 'success');
        } catch (err) {
            showToast(errorText(err, 'Could not connect the calendar.'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const syncNow = async (connection) => {
        setSyncingId(connection.id);
        try {
            const res = await api.post(`/integrations/calendars/${connection.id}/sync/`);
            const updated = res.data.connection || { ...connection, ...res.data };
            setConnections(prev => prev.map(row => row.id === connection.id ? updated : row));
            const s = res.data.summary || {};
            const tail = s.error_count ? ` ${s.error_count} event(s) had errors.` : '';
            showToast(
                `Calendar sync: ${s.created || 0} new, ${s.updated || 0} updated, ${s.deleted || 0} removed.${tail}`,
                s.error_count ? 'error' : 'success',
            );
        } catch (err) {
            showToast(errorText(err, 'Calendar sync failed.'), 'error');
            await loadConnections();
        } finally {
            setSyncingId(null);
        }
    };

    const toggleActive = async (connection) => {
        try {
            const res = await api.patch(
                `/integrations/calendars/${connection.id}/`,
                { is_active: !connection.is_active },
            );
            setConnections(prev => prev.map(row => row.id === connection.id ? res.data : row));
            showToast(res.data.is_active ? 'Calendar sync resumed.' : 'Calendar sync paused.', 'info');
        } catch (err) {
            showToast(errorText(err, 'Could not change the connection.'), 'error');
        }
    };

    const removeConnection = async (connection) => {
        const ok = await confirm({
            title: 'Disconnect calendar',
            message: `Remove ${providerLabel(connection.provider)}? Events already sent to the calendar are not deleted.`,
            confirmText: 'Remove',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/integrations/calendars/${connection.id}/`);
            setConnections(prev => prev.filter(row => row.id !== connection.id));
            showToast('Calendar connection removed.', 'info');
        } catch (err) {
            showToast(errorText(err, 'Could not remove the connection.'), 'error');
        }
    };

    return (
        <div className="space-y-8">
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 text-blue-900 flex items-start gap-3">
                <CalendarDays size={20} className="text-[#3B54D6] shrink-0 mt-0.5" />
                <div>
                    <h3 className="font-bold text-sm">Calendar sync</h3>
                    <p className="text-xs text-blue-800 mt-1 leading-relaxed">
                        Send your open tasks with a due date to your own Google Calendar or Outlook calendar.
                        Each task gets one event. A change updates that event, and a task that is done or
                        unassigned removes it. Tokens are stored hidden and never returned by the API.
                    </p>
                </div>
            </div>

            <section className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-5">
                <div>
                    <h2 className="text-[16px] font-semibold text-[#1B1F27]">Connect a calendar</h2>
                    <p className="text-xs text-[#697180] mt-0.5">
                        Supply an OAuth access token with calendar event permission. Add a refresh token and set
                        the OAuth client keys on the server to renew it automatically.
                    </p>
                </div>
                <form onSubmit={createConnection} className="grid grid-cols-1 md:grid-cols-6 gap-3">
                    <select
                        value={form.provider}
                        onChange={e => setForm({ ...form, provider: e.target.value })}
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm bg-white"
                        aria-label="Calendar provider"
                    >
                        <option value="GOOGLE">Google Calendar</option>
                        <option value="OUTLOOK">Outlook Calendar</option>
                    </select>
                    <input
                        type="password"
                        placeholder="Access token"
                        value={form.access_token}
                        onChange={e => setForm({ ...form, access_token: e.target.value })}
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm"
                        autoComplete="off"
                        required
                    />
                    <input
                        type="password"
                        placeholder="Refresh token (optional)"
                        value={form.refresh_token}
                        onChange={e => setForm({ ...form, refresh_token: e.target.value })}
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm"
                        autoComplete="off"
                    />
                    <input
                        type="text"
                        placeholder="Calendar id (default: primary)"
                        value={form.calendar_id}
                        onChange={e => setForm({ ...form, calendar_id: e.target.value })}
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm"
                    />
                    <input
                        type="number"
                        min="1"
                        max="365"
                        aria-label="Days ahead to sync"
                        value={form.sync_window_days}
                        onChange={e => setForm({ ...form, sync_window_days: e.target.value })}
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm"
                    />
                    <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                        <Plus size={15} /> {saving ? 'Connecting...' : 'Connect'}
                    </button>
                </form>
            </section>

            <section className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                <h2 className="text-[16px] font-semibold text-[#1B1F27]">Your calendar connections</h2>
                {loading && <p className="text-sm text-[#697180]">Loading connections...</p>}
                {!loading && connections.length === 0 && (
                    <p className="text-sm text-[#697180]">
                        No calendar is connected yet. Add one above to sync your due tasks.
                    </p>
                )}
                {connections.map(connection => {
                    const summary = connection.last_sync_summary || {};
                    return (
                        <div
                            key={connection.id}
                            className="flex flex-col lg:flex-row lg:items-start gap-4 p-4 border border-[#E3E6EB] rounded-lg"
                        >
                            <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-semibold text-sm text-[#1B1F27]">
                                        {providerLabel(connection.provider)}
                                    </h3>
                                    <span className="text-xs text-[#697180]">
                                        {connection.calendar_id || 'Main calendar'}
                                    </span>
                                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${statusStyle(connection.last_sync_status)}`}>
                                        {connection.last_sync_status === 'NEVER' ? 'Not synced' : connection.last_sync_status}
                                    </span>
                                    {!connection.is_active && (
                                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded border bg-slate-50 text-slate-600 border-slate-200">
                                            Paused
                                        </span>
                                    )}
                                </div>
                                <div className="text-xs text-[#697180] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <span className="inline-flex items-center gap-1">
                                        <Clock size={12} />
                                        {connection.last_synced_at
                                            ? `Last synced ${new Date(connection.last_synced_at).toLocaleString()}`
                                            : 'Never synced'}
                                    </span>
                                    <span>Next {connection.sync_window_days} days</span>
                                    <span className="inline-flex items-center gap-1">
                                        {connection.has_refresh_token ? (
                                            <><CheckCircle2 size={12} /> Refresh token saved</>
                                        ) : (
                                            <><AlertCircle size={12} /> No refresh token</>
                                        )}
                                    </span>
                                </div>
                                {connection.last_synced_at && (
                                    <p className="text-xs text-[#4B5563] mt-1">
                                        {summary.tasks || 0} task(s): {summary.created || 0} new,
                                        {' '}{summary.updated || 0} updated, {summary.deleted || 0} removed,
                                        {' '}{summary.error_count || 0} error(s).
                                    </p>
                                )}
                                {connection.last_sync_error && (
                                    <p className="text-xs text-rose-600 mt-1 break-words">
                                        {connection.last_sync_error}
                                    </p>
                                )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    onClick={() => syncNow(connection)}
                                    disabled={syncingId === connection.id || !connection.is_active}
                                    className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                                >
                                    <RefreshCw size={13} className={syncingId === connection.id ? 'animate-spin' : ''} />
                                    {syncingId === connection.id ? 'Syncing...' : 'Sync now'}
                                </button>
                                <button
                                    onClick={() => toggleActive(connection)}
                                    className="px-3 py-1.5 border border-[#E3E6EB] hover:bg-[#F6F7F9] rounded text-xs font-semibold text-[#4B5563] flex items-center gap-1.5"
                                >
                                    {connection.is_active
                                        ? <><Pause size={13} /> Pause</>
                                        : <><Play size={13} /> Resume</>}
                                </button>
                                <button
                                    onClick={() => removeConnection(connection)}
                                    className="p-1.5 text-[#697180] hover:text-rose-600 hover:bg-rose-50 rounded"
                                    aria-label="Remove calendar connection"
                                >
                                    <Trash2 size={15} />
                                </button>
                            </div>
                        </div>
                    );
                })}
            </section>
        </div>
    );
};

export default CalendarSync;
