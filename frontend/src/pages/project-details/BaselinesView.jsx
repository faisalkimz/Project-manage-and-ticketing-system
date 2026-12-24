import { useEffect, useState } from 'react';
import { Calendar, GitCompare, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/ConfirmModal';

const formatDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const varianceText = (days) => {
    if (days === null || days === undefined) return '—';
    if (days === 0) return '0d';
    return `${days > 0 ? '+' : ''}${days}d`;
};

const varianceClass = (days) => {
    if (days === null || days === undefined) return 'text-[#697180]';
    if (days > 0) return 'text-[#C24734]';
    if (days < 0) return 'text-[#2F9E63]';
    return 'text-[#697180]';
};

const changeBadge = (change) => {
    if (change === 'CHANGED') return 'bg-amber-100 text-amber-700';
    if (change === 'ADDED') return 'bg-green-100 text-green-700';
    if (change === 'REMOVED') return 'bg-red-100 text-red-700';
    return 'bg-[#EEF0F4] text-[#697180]';
};

export function BaselinesView({ project }) {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [baselines, setBaselines] = useState([]);
    const [selectedId, setSelectedId] = useState('');
    const [detail, setDetail] = useState(null);
    const [newName, setNewName] = useState('');
    const [newNote, setNewNote] = useState('');
    const [loadingList, setLoadingList] = useState(true);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [creating, setCreating] = useState(false);
    const [deletingId, setDeletingId] = useState(null);

    const projectId = project?.id;

    const fetchBaselines = async (nextSelectedId = null) => {
        if (!projectId) return;
        setLoadingList(true);
        try {
            const res = await api.get(`/projects/projects/${projectId}/baselines/`);
            const rows = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            setBaselines(rows);
            if (nextSelectedId) {
                setSelectedId(String(nextSelectedId));
            } else if (rows.length > 0) {
                setSelectedId(prev => (
                    rows.some(row => String(row.id) === String(prev))
                        ? prev
                        : String(rows[0].id)
                ));
            } else {
                setSelectedId('');
                setDetail(null);
            }
        } catch {
            showToast('Could not load baselines', 'error');
        } finally {
            setLoadingList(false);
        }
    };

    useEffect(() => {
        setBaselines([]);
        setSelectedId('');
        setDetail(null);
        if (projectId) fetchBaselines();
    }, [projectId]);

    useEffect(() => {
        if (!projectId || !selectedId) {
            setDetail(null);
            return;
        }
        let active = true;
        setLoadingDetail(true);
        api.get(`/projects/projects/${projectId}/baselines/${selectedId}/`)
            .then(res => { if (active) setDetail(res.data); })
            .catch(() => {
                if (!active) return;
                setDetail(null);
                showToast('Could not load baseline comparison', 'error');
            })
            .finally(() => { if (active) setLoadingDetail(false); });
        return () => { active = false; };
    }, [projectId, selectedId]);

    const handleCreate = async (e) => {
        e.preventDefault();
        setCreating(true);
        try {
            const res = await api.post(`/projects/projects/${projectId}/baselines/`, {
                name: newName.trim(),
                note: newNote.trim(),
            });
            setNewName('');
            setNewNote('');
            showToast('Baseline saved', 'success');
            await fetchBaselines(res.data.id);
        } catch (err) {
            showToast(err?.response?.data?.name || err?.response?.data?.error || 'Could not save baseline', 'error');
        } finally {
            setCreating(false);
        }
    };

    const handleDelete = async (baseline) => {
        const ok = await confirm({
            title: 'Delete baseline',
            message: `Delete "${baseline.name}"? The saved snapshot will be removed.`,
            confirmText: 'Delete',
            isDanger: true,
        });
        if (!ok) return;
        setDeletingId(baseline.id);
        try {
            await api.delete(`/projects/projects/${projectId}/baselines/${baseline.id}/`);
            showToast('Baseline deleted', 'success');
            if (String(selectedId) === String(baseline.id)) {
                setSelectedId('');
                setDetail(null);
            }
            await fetchBaselines();
        } catch {
            showToast('Could not delete baseline', 'error');
        } finally {
            setDeletingId(null);
        }
    };

    const readOnly = project?.my_role === 'VIEWER';

    return (
        <div className="flex-1 overflow-auto p-6 bg-[#F6F7F9]">
            <div className="max-w-6xl mx-auto space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h2 className="text-[20px] font-semibold text-[#1B1F27] flex items-center gap-2">
                            <GitCompare size={20} className="text-[#3B54D6]" />
                            Baseline schedules
                        </h2>
                        <p className="text-sm text-[#697180] mt-1">
                            Save the current dates and estimates, then compare them with the live plan.
                        </p>
                    </div>
                </div>

                {!readOnly && (
                    <form onSubmit={handleCreate} className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                        <div className="flex flex-wrap items-end gap-3">
                            <div className="flex-1 min-w-[200px]">
                                <label className="block text-[10px] font-bold text-[#697180] uppercase mb-1">Baseline name</label>
                                <input
                                    value={newName}
                                    onChange={(e) => setNewName(e.target.value)}
                                    placeholder="For example: Plan v1"
                                    maxLength={255}
                                    className="w-full h-9 px-3 rounded border border-[#D5D9E0] bg-white text-sm text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                />
                            </div>
                            <div className="flex-[2] min-w-[220px]">
                                <label className="block text-[10px] font-bold text-[#697180] uppercase mb-1">Note</label>
                                <input
                                    value={newNote}
                                    onChange={(e) => setNewNote(e.target.value)}
                                    placeholder="Optional note about this snapshot"
                                    className="w-full h-9 px-3 rounded border border-[#D5D9E0] bg-white text-sm text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={creating}
                                className="trello-btn trello-btn-primary h-9 disabled:opacity-60"
                            >
                                {creating ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                Save baseline
                            </button>
                        </div>
                    </form>
                )}

                {loadingList ? (
                    <div className="bg-white border border-[#E3E6EB] rounded-lg p-8 text-sm text-[#697180] flex items-center gap-2">
                        <Loader2 size={16} className="animate-spin" /> Loading baselines…
                    </div>
                ) : baselines.length === 0 ? (
                    <div className="bg-white border border-dashed border-[#D5D9E0] rounded-lg p-12 text-center">
                        <GitCompare size={38} className="mx-auto mb-3 text-[#C9CFD9]" />
                        <h3 className="text-base font-semibold text-[#1B1F27]">No baselines yet</h3>
                        <p className="text-sm text-[#697180] mt-1">
                            Save a baseline to record the current task dates and estimates.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 items-start">
                        <div className="bg-white border border-[#E3E6EB] rounded-lg shadow-sm overflow-hidden">
                            <div className="px-4 py-3 border-b border-[#E3E6EB] bg-[#FBFBFC] text-[10px] font-bold text-[#697180] uppercase tracking-wider">
                                Saved snapshots ({baselines.length})
                            </div>
                            <div className="divide-y divide-[#E3E6EB] max-h-[520px] overflow-auto">
                                {baselines.map(baseline => {
                                    const isSelected = String(selectedId) === String(baseline.id);
                                    return (
                                        <div
                                            key={baseline.id}
                                            className={`p-3 flex items-start gap-2 transition-colors ${isSelected ? 'bg-[#F0F3FE]' : 'hover:bg-[#F6F7F9]'}`}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => setSelectedId(String(baseline.id))}
                                                className="min-w-0 flex-1 text-left"
                                            >
                                                <p className={`text-sm font-semibold truncate ${isSelected ? 'text-[#3B54D6]' : 'text-[#1B1F27]'}`}>
                                                    {baseline.name}
                                                </p>
                                                <p className="text-[11px] text-[#697180] mt-0.5 flex items-center gap-1">
                                                    <Calendar size={11} /> {formatDate(baseline.created_at)}
                                                </p>
                                                <p className="text-[11px] text-[#697180] mt-0.5">
                                                    {baseline.task_count} tasks
                                                    {baseline.note ? ` · ${baseline.note}` : ''}
                                                </p>
                                            </button>
                                            {!readOnly && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(baseline)}
                                                    disabled={deletingId === baseline.id}
                                                    className="p-1.5 rounded text-[#697180] hover:text-[#C24734] hover:bg-[#FBEAE7] shrink-0 disabled:opacity-50"
                                                    title="Delete baseline"
                                                >
                                                    {deletingId === baseline.id
                                                        ? <Loader2 size={13} className="animate-spin" />
                                                        : <Trash2 size={13} />}
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="min-w-0 space-y-4">
                            {loadingDetail || !detail ? (
                                <div className="bg-white border border-[#E3E6EB] rounded-lg p-8 text-sm text-[#697180] flex items-center gap-2">
                                    <Loader2 size={16} className="animate-spin" /> Loading comparison…
                                </div>
                            ) : (
                                <>
                                    <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div>
                                                <h3 className="text-base font-semibold text-[#1B1F27]">{detail.name}</h3>
                                                <p className="text-xs text-[#697180] mt-0.5">
                                                    Saved {formatDate(detail.created_at)}
                                                    {detail.created_by?.username ? ` by ${detail.created_by.username}` : ''}
                                                    {detail.note ? ` · ${detail.note}` : ''}
                                                </p>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#697180]">
                                                <span className="inline-flex items-center gap-1 bg-[#F6F7F9] border border-[#E3E6EB] rounded px-2 py-1">
                                                    <Calendar size={11} />
                                                    Project: {formatDate(detail.project_dates.current_start_date)} → {formatDate(detail.project_dates.current_end_date)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-3 shadow-sm">
                                            <p className="text-[10px] font-bold text-[#697180] uppercase">Changed</p>
                                            <p className="text-xl font-bold text-amber-700 mt-1">{detail.summary.changed_tasks}</p>
                                        </div>
                                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-3 shadow-sm">
                                            <p className="text-[10px] font-bold text-[#697180] uppercase">Added</p>
                                            <p className="text-xl font-bold text-green-700 mt-1">{detail.summary.added_tasks}</p>
                                        </div>
                                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-3 shadow-sm">
                                            <p className="text-[10px] font-bold text-[#697180] uppercase">Removed</p>
                                            <p className="text-xl font-bold text-red-700 mt-1">{detail.summary.removed_tasks}</p>
                                        </div>
                                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-3 shadow-sm">
                                            <p className="text-[10px] font-bold text-[#697180] uppercase">Delayed</p>
                                            <p className="text-xl font-bold text-[#C24734] mt-1">{detail.summary.delayed_tasks}</p>
                                        </div>
                                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-3 shadow-sm">
                                            <p className="text-[10px] font-bold text-[#697180] uppercase">Finish variance</p>
                                            <p className={`text-xl font-bold mt-1 ${varianceClass(detail.summary.finish_variance_days)}`}>
                                                {varianceText(detail.summary.finish_variance_days)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="bg-white border border-[#E3E6EB] rounded-lg shadow-sm overflow-hidden">
                                        <div className="px-4 py-3 border-b border-[#E3E6EB] bg-[#FBFBFC] flex items-center justify-between">
                                            <h4 className="text-sm font-semibold text-[#1B1F27]">Schedule comparison</h4>
                                            <span className="text-[11px] text-[#697180]">
                                                {detail.summary.current_task_count} current tasks · {detail.summary.baseline_task_count} in baseline
                                            </span>
                                        </div>
                                        {detail.tasks?.length ? (
                                            <div className="overflow-x-auto">
                                                <table className="w-full min-w-[900px] text-left">
                                                    <thead className="border-b border-[#E3E6EB]">
                                                        <tr>
                                                            {['Task', 'Change', 'Baseline start', 'Baseline due', 'Current start', 'Current due', 'Start variance', 'Due variance'].map(head => (
                                                                <th key={head} className="px-4 py-2.5 text-[10px] font-bold text-[#697180] uppercase tracking-wider whitespace-nowrap">
                                                                    {head}
                                                                </th>
                                                            ))}
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-[#E3E6EB]">
                                                        {detail.tasks.map((row, index) => (
                                                            <tr key={`${row.task_id || 'removed'}-${row.task_key || index}`} className="hover:bg-[#F6F7F9]">
                                                                <td className="px-4 py-3">
                                                                    <p className="text-sm font-semibold text-[#1B1F27]">
                                                                        {row.task_key && <span className="text-[#697180] text-xs mr-1.5">{row.task_key}</span>}
                                                                        {row.title}
                                                                    </p>
                                                                </td>
                                                                <td className="px-4 py-3">
                                                                    <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase ${changeBadge(row.change)}`}>
                                                                        {row.change}
                                                                    </span>
                                                                </td>
                                                                <td className="px-4 py-3 text-xs text-[#697180] whitespace-nowrap">{formatDate(row.baseline?.start_date)}</td>
                                                                <td className="px-4 py-3 text-xs text-[#697180] whitespace-nowrap">{formatDate(row.baseline?.due_date)}</td>
                                                                <td className="px-4 py-3 text-xs text-[#1B1F27] whitespace-nowrap">{formatDate(row.current?.start_date)}</td>
                                                                <td className="px-4 py-3 text-xs text-[#1B1F27] whitespace-nowrap">{formatDate(row.current?.due_date)}</td>
                                                                <td className={`px-4 py-3 text-xs font-bold whitespace-nowrap ${varianceClass(row.start_variance_days)}`}>
                                                                    {varianceText(row.start_variance_days)}
                                                                </td>
                                                                <td className={`px-4 py-3 text-xs font-bold whitespace-nowrap ${varianceClass(row.due_variance_days)}`}>
                                                                    {varianceText(row.due_variance_days)}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        ) : (
                                            <div className="p-10 text-center text-sm text-[#697180]">
                                                No tasks in this snapshot or the current project.
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default BaselinesView;
