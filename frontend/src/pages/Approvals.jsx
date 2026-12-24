import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
    Check, X, Clock, Edit2, Plus, Search, CheckCircle2, XCircle,
    AlertCircle, RefreshCw, Ban, FileText, ClipboardList
} from 'lucide-react';
import api from '../services/api';
import EditTimeEntryModal from '../components/EditTimeEntryModal';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';
import useAuthStore from '../store/authStore';
import Breadcrumbs from '../components/Breadcrumbs';

const APPROVAL_STATUS_STYLE = {
    PENDING: 'bg-[#FBF6E7] text-[#8A6218]',
    APPROVED: 'bg-[#E6F4EC] text-[#1F6B4A]',
    REJECTED: 'bg-[#FBEAE7] text-[#9E3523]',
    CANCELLED: 'bg-[#EEF0F4] text-[#4B5563]',
};

const unwrapList = (response) => {
    const data = response?.data;
    return Array.isArray(data) ? data : (data?.results || []);
};

const errorMessage = (error, fallback) => {
    const data = error?.response?.data;
    if (!data) return fallback;
    if (typeof data === 'string') return data;
    if (Array.isArray(data)) return data[0] || fallback;
    return (
        data.detail
        || data.error
        || data.task?.[0]
        || data.project?.[0]
        || data.non_field_errors?.[0]
        || fallback
    );
};

const formatDate = (value) => {
    if (!value) return '—';
    return new Date(value).toLocaleString(undefined, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
};

const TimeApprovals = () => {
    const { showToast } = useToast();
    const [entries, setEntries] = useState([]);
    const [filter, setFilter] = useState('PENDING');
    const [editingEntry, setEditingEntry] = useState(null);

    const fetchEntries = async () => {
        try {
            const res = await api.get('/timetracking/entries/');
            setEntries(unwrapList(res));
        } catch (err) {
            console.error(err);
        }
    };

    useEffect(() => {
        fetchEntries();
    }, []);

    const handleAction = async (id, action) => {
        try {
            await api.post(`/timetracking/entries/${id}/${action}/`, {});
            fetchEntries();
        } catch (err) {
            showToast(err.response?.data?.error || `Failed to ${action} entry`, 'error');
        }
    };

    const filtered = entries.filter(e => filter === 'ALL' || (e.approval_status || 'PENDING') === filter);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="meta">Review and approve team time entries.</p>
                <div className="flex gap-2">
                    {['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map(st => (
                        <button
                            key={st}
                            onClick={() => setFilter(st)}
                            className={`px-3 py-1.5 rounded text-xs font-bold ${filter === st ? 'bg-[#3B54D6] text-white' : 'bg-white border border-[#E3E6EB] text-[#697180]'}`}
                        >
                            {st}
                        </button>
                    ))}
                </div>
            </div>

            <div className="bg-white border border-[#E3E6EB] rounded-lg overflow-hidden overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[680px]">
                    <thead className="bg-[#F6F7F9] border-b border-[#E3E6EB] text-xs uppercase text-[#697180]">
                        <tr>
                            <th className="px-4 py-3">User</th>
                            <th className="px-4 py-3">Description</th>
                            <th className="px-4 py-3">Duration</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6EB]">
                        {filtered.map(entry => (
                            <tr key={entry.id}>
                                <td className="px-4 py-3 font-medium">{entry.user_name || entry.user}</td>
                                <td className="px-4 py-3 text-[#697180]">{entry.description || '—'}</td>
                                <td className="px-4 py-3 font-semibold">{entry.duration_minutes}m</td>
                                <td className="px-4 py-3">
                                    <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                                        entry.approval_status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                                        entry.approval_status === 'REJECTED' ? 'bg-rose-100 text-rose-700' :
                                        'bg-amber-100 text-amber-700'
                                    }`}>
                                        {entry.approval_status || 'PENDING'}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                                    <button
                                        onClick={() => setEditingEntry(entry)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-[#F6F7F9] border border-[#E3E6EB] text-[#4B5563] rounded text-xs font-semibold transition"
                                        title="Edit Entry"
                                    >
                                        <Edit2 size={12} /> Edit
                                    </button>
                                    {(entry.approval_status || 'PENDING') === 'PENDING' && (
                                        <>
                                            <button
                                                onClick={() => handleAction(entry.id, 'approve')}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 text-white rounded text-xs font-semibold hover:bg-emerald-700"
                                            >
                                                <Check size={12} /> Approve
                                            </button>
                                            <button
                                                onClick={() => handleAction(entry.id, 'reject')}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-600 text-white rounded text-xs font-semibold hover:bg-rose-700"
                                            >
                                                <X size={12} /> Reject
                                            </button>
                                        </>
                                    )}
                                </td>
                            </tr>
                        ))}
                        {filtered.length === 0 && (
                            <tr>
                                <td colSpan={5} className="px-4 py-10 text-center text-[#697180]">
                                    No time entries in this status.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <EditTimeEntryModal
                isOpen={Boolean(editingEntry)}
                onClose={() => setEditingEntry(null)}
                entry={editingEntry}
                onSaved={fetchEntries}
            />
        </div>
    );
};

const WorkApprovals = ({ canCreate }) => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [approvals, setApprovals] = useState([]);
    const [projects, setProjects] = useState([]);
    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [statusFilter, setStatusFilter] = useState('PENDING');
    const [search, setSearch] = useState('');
    const [showCreate, setShowCreate] = useState(false);
    const [form, setForm] = useState({ project: '', task: '', title: '', note: '' });
    const [submitting, setSubmitting] = useState(false);
    const [decision, setDecision] = useState(null);
    const [decisionNote, setDecisionNote] = useState('');
    const [deciding, setDeciding] = useState(false);

    const loadData = async (showLoader = false) => {
        if (showLoader) setLoading(true);
        try {
            const [approvalRes, projectRes, taskRes] = await Promise.all([
                api.get('/projects/approvals/'),
                api.get('/projects/projects/'),
                api.get('/projects/tasks/'),
            ]);
            setApprovals(unwrapList(approvalRes));
            setProjects(unwrapList(projectRes).filter(p => !p.is_template && !p.is_archived));
            setTasks(unwrapList(taskRes));
            setError('');
        } catch (err) {
            console.error(err);
            setError('Could not load approvals. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData(true);
    }, []);

    const projectTasks = tasks.filter(
        task => String(task.project) === String(form.project) && !task.is_archived
    );

    const handleCreate = async (event) => {
        event.preventDefault();
        if (!form.project || !form.title.trim()) return;
        setSubmitting(true);
        try {
            await api.post('/projects/approvals/', {
                project: Number(form.project),
                task: form.task ? Number(form.task) : null,
                title: form.title.trim(),
                note: form.note.trim(),
            });
            showToast('Approval request created', 'success');
            setShowCreate(false);
            setForm({ project: '', task: '', title: '', note: '' });
            loadData();
        } catch (err) {
            showToast(errorMessage(err, 'Could not create the approval request.'), 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const openDecision = (approval, action) => {
        setDecision({ approval, action });
        setDecisionNote('');
    };

    const handleDecision = async (event) => {
        event.preventDefault();
        if (!decision) return;
        setDeciding(true);
        try {
            await api.post(
                `/projects/approvals/${decision.approval.id}/${decision.action}/`,
                { note: decisionNote.trim() },
            );
            showToast(
                decision.action === 'approve' ? 'Request approved' : 'Request rejected',
                'success',
            );
            setDecision(null);
            setDecisionNote('');
            loadData();
        } catch (err) {
            showToast(errorMessage(err, 'Could not save the decision.'), 'error');
        } finally {
            setDeciding(false);
        }
    };

    const handleCancel = async (approval) => {
        const ok = await confirm({
            title: 'Cancel approval request',
            message: `Cancel "${approval.title}"? The request will show as cancelled in the history.`,
            confirmText: 'Cancel request',
        });
        if (!ok) return;
        try {
            await api.post(`/projects/approvals/${approval.id}/cancel/`, {});
            showToast('Request cancelled', 'info');
            loadData();
        } catch (err) {
            showToast(errorMessage(err, 'Could not cancel the request.'), 'error');
        }
    };

    const counts = {
        ALL: approvals.length,
        PENDING: approvals.filter(a => a.status === 'PENDING').length,
        APPROVED: approvals.filter(a => a.status === 'APPROVED').length,
        REJECTED: approvals.filter(a => a.status === 'REJECTED').length,
        CANCELLED: approvals.filter(a => a.status === 'CANCELLED').length,
    };

    const filtered = approvals.filter(approval => {
        if (statusFilter !== 'ALL' && approval.status !== statusFilter) return false;
        const query = search.trim().toLowerCase();
        if (!query) return true;
        const haystack = `${approval.title || ''} ${approval.note || ''} ${approval.project_name || ''} ${approval.task_title || ''} ${approval.requested_by_details?.username || ''}`.toLowerCase();
        return haystack.includes(query);
    });

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="meta">Request sign-off on a project or task. A project manager or admin decides it.</p>
                {canCreate && (
                    <button
                        onClick={() => setShowCreate(true)}
                        className="btn btn-primary"
                    >
                        <Plus size={14} /> New request
                    </button>
                )}
            </div>

            <div className="panel p-3 flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#697180]" />
                    <input
                        type="text"
                        placeholder="Search approvals"
                        aria-label="Search approvals"
                        className="field pl-8"
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                    />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                    {['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'ALL'].map(status => (
                        <button
                            key={status}
                            onClick={() => setStatusFilter(status)}
                            className="chip shrink-0"
                            data-active={statusFilter === status}
                        >
                            {status === 'ALL' ? 'All' : status.charAt(0) + status.slice(1).toLowerCase()}
                            <span className="tabular opacity-60">{counts[status]}</span>
                        </button>
                    ))}
                </div>
                <button
                    onClick={() => loadData()}
                    className="btn btn-ghost btn-sm ml-auto"
                    title="Refresh approvals"
                >
                    <RefreshCw size={13} /> Refresh
                </button>
            </div>

            {loading ? (
                <div className="panel p-4 space-y-3">
                    {[0, 1, 2, 3].map(index => <div key={index} className="h-10 skeleton" />)}
                </div>
            ) : error ? (
                <div className="panel empty-state">
                    <AlertCircle size={24} className="text-[#B43E34] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">Approvals could not be loaded</p>
                    <p className="meta mt-1">{error}</p>
                    <button onClick={() => loadData(true)} className="btn btn-secondary mt-4">
                        <RefreshCw size={13} /> Try again
                    </button>
                </div>
            ) : approvals.length === 0 ? (
                <div className="panel empty-state">
                    <CheckCircle2 size={24} className="text-[#C9CFD9] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">No approval requests yet</p>
                    <p className="meta mt-1">Create a request when a project or task needs sign-off.</p>
                    {canCreate && (
                        <button onClick={() => setShowCreate(true)} className="btn btn-secondary mt-4">
                            <Plus size={13} /> New request
                        </button>
                    )}
                </div>
            ) : filtered.length === 0 ? (
                <div className="panel empty-state">
                    <Search size={22} className="text-[#C9CFD9] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">No approval requests match these filters</p>
                    <p className="meta mt-1">Try another status or clear the search text.</p>
                    <button
                        onClick={() => { setStatusFilter('ALL'); setSearch(''); }}
                        className="btn btn-secondary mt-4"
                    >
                        Show all requests
                    </button>
                </div>
            ) : (
                <div className="panel overflow-hidden overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[900px]">
                        <thead className="bg-[#F6F7F9] border-b border-[#E3E6EB] text-[11px] uppercase text-[#697180]">
                            <tr>
                                <th className="px-4 py-2.5">Request</th>
                                <th className="px-4 py-2.5">Type</th>
                                <th className="px-4 py-2.5">Project</th>
                                <th className="px-4 py-2.5">Requested by</th>
                                <th className="px-4 py-2.5">Status</th>
                                <th className="px-4 py-2.5">Decision</th>
                                <th className="px-4 py-2.5">Created</th>
                                <th className="px-4 py-2.5 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3E6EB]">
                            {filtered.map(approval => (
                                <tr key={approval.id} className="align-top hover:bg-[#FBFBFC]">
                                    <td className="px-4 py-3 max-w-[260px]">
                                        {approval.task ? (
                                            <Link
                                                to={`/projects/${approval.project}/tasks/${approval.task}`}
                                                className="font-medium text-[#1B1F27] hover:text-[#3B54D6] hover:underline"
                                            >
                                                {approval.title}
                                            </Link>
                                        ) : (
                                            <span className="font-medium text-[#1B1F27]">{approval.title}</span>
                                        )}
                                        {approval.note && (
                                            <p className="text-[11.5px] text-[#697180] mt-0.5 line-clamp-2">{approval.note}</p>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        <span className="badge bg-[#EEF0F4] text-[#4B5563]">
                                            {approval.kind === 'TASK' ? 'Task' : 'Project'}
                                        </span>
                                        {approval.task_key && (
                                            <p className="text-[11px] text-[#697180] mt-1 tabular">{approval.task_key}</p>
                                        )}
                                    </td>
                                    <td className="px-4 py-3">
                                        <Link
                                            to={`/projects/${approval.project}`}
                                            className="text-[#3B54D6] hover:underline"
                                        >
                                            {approval.project_name}
                                        </Link>
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        {approval.requested_by_details?.username || '—'}
                                    </td>
                                    <td className="px-4 py-3">
                                        <span className={`badge ${APPROVAL_STATUS_STYLE[approval.status] || APPROVAL_STATUS_STYLE.PENDING}`}>
                                            {approval.status.charAt(0) + approval.status.slice(1).toLowerCase()}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-[12px] text-[#697180] max-w-[220px]">
                                        {approval.decided_by_details?.username ? (
                                            <>
                                                <span className="text-[#1B1F27] font-medium">
                                                    {approval.decided_by_details.username}
                                                </span>
                                                <span className="block text-[11px] text-[#697180]">
                                                    {formatDate(approval.decided_at)}
                                                </span>
                                                {approval.decision_note && (
                                                    <span className="block mt-0.5">{approval.decision_note}</span>
                                                )}
                                            </>
                                        ) : approval.status === 'CANCELLED' ? (
                                            <span>By requester · {formatDate(approval.decided_at)}</span>
                                        ) : (
                                            '—'
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-[12px] text-[#697180] whitespace-nowrap">
                                        {formatDate(approval.created_at)}
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                                            {approval.can_decide && (
                                                <>
                                                    <button
                                                        onClick={() => openDecision(approval, 'approve')}
                                                        className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 text-white rounded text-[11px] font-semibold hover:bg-emerald-700"
                                                    >
                                                        <Check size={12} /> Approve
                                                    </button>
                                                    <button
                                                        onClick={() => openDecision(approval, 'reject')}
                                                        className="inline-flex items-center gap-1 px-2 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold hover:bg-rose-700"
                                                    >
                                                        <X size={12} /> Reject
                                                    </button>
                                                </>
                                            )}
                                            {approval.can_cancel && (
                                                <button
                                                    onClick={() => handleCancel(approval)}
                                                    className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-[#E3E6EB] text-[#4B5563] rounded text-[11px] font-semibold hover:bg-[#F6F7F9]"
                                                >
                                                    <Ban size={12} /> Cancel
                                                </button>
                                            )}
                                            {!approval.can_decide && !approval.can_cancel && (
                                                <span className="text-[11px] text-[#697180]">No action</span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {showCreate && (
                <div
                    className="fixed inset-0 z-50 bg-[#14181D]/40 flex items-center justify-center p-4"
                    onClick={() => setShowCreate(false)}
                >
                    <div className="trello-modal w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={event => event.stopPropagation()}>
                        <form onSubmit={handleCreate}>
                            <div className="px-5 h-12 border-b border-[#E3E6EB] flex items-center justify-between">
                                <div>
                                    <h3 className="text-[14px] font-semibold">New approval request</h3>
                                    <p className="text-[11px] text-[#697180] -mt-0.5">Ask a project manager or admin to review this item.</p>
                                </div>
                                <button type="button" onClick={() => setShowCreate(false)} className="p-1 rounded hover:bg-[#F6F7F9] text-[#697180]">
                                    <X size={16} />
                                </button>
                            </div>
                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="field-label" htmlFor="approval-project">Project</label>
                                    <select
                                        id="approval-project"
                                        required
                                        className="field"
                                        value={form.project}
                                        onChange={event => setForm({ ...form, project: event.target.value, task: '' })}
                                    >
                                        <option value="">Choose a project</option>
                                        {projects.map(project => (
                                            <option key={project.id} value={project.id}>{project.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="field-label" htmlFor="approval-task">Task (optional)</label>
                                    <select
                                        id="approval-task"
                                        className="field"
                                        value={form.task}
                                        disabled={!form.project}
                                        onChange={event => {
                                            const task = tasks.find(t => String(t.id) === String(event.target.value));
                                            setForm(prev => ({
                                                ...prev,
                                                task: event.target.value,
                                                title: prev.title.trim() ? prev.title : (task?.title || ''),
                                            }));
                                        }}
                                    >
                                        <option value="">Project-level approval</option>
                                        {projectTasks.map(task => (
                                            <option key={task.id} value={task.id}>
                                                {task.key ? `${task.key} · ` : ''}{task.title}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="field-label" htmlFor="approval-title">Title</label>
                                    <input
                                        id="approval-title"
                                        type="text"
                                        required
                                        className="field"
                                        placeholder="e.g. Approve release plan"
                                        value={form.title}
                                        onChange={event => setForm({ ...form, title: event.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="field-label" htmlFor="approval-note">Note</label>
                                    <textarea
                                        id="approval-note"
                                        className="field min-h-[80px]"
                                        placeholder="Add context for the reviewer"
                                        value={form.note}
                                        onChange={event => setForm({ ...form, note: event.target.value })}
                                    />
                                </div>
                            </div>
                            <div className="px-5 h-14 border-t border-[#E3E6EB] flex items-center justify-end gap-2">
                                <button type="button" onClick={() => setShowCreate(false)} className="btn btn-ghost">Cancel</button>
                                <button type="submit" disabled={submitting} className="btn btn-primary">
                                    {submitting ? 'Sending...' : 'Send request'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {decision && (
                <div
                    className="fixed inset-0 z-50 bg-[#14181D]/40 flex items-center justify-center p-4"
                    onClick={() => setDecision(null)}
                >
                    <div className="trello-modal w-full max-w-md" onClick={event => event.stopPropagation()}>
                        <form onSubmit={handleDecision}>
                            <div className="px-5 h-12 border-b border-[#E3E6EB] flex items-center justify-between">
                                <h3 className="text-[14px] font-semibold">
                                    {decision.action === 'approve' ? 'Approve request' : 'Reject request'}
                                </h3>
                                <button type="button" onClick={() => setDecision(null)} className="p-1 rounded hover:bg-[#F6F7F9] text-[#697180]">
                                    <X size={16} />
                                </button>
                            </div>
                            <div className="p-5 space-y-4">
                                <div className="flex items-start gap-2.5">
                                    {decision.action === 'approve'
                                        ? <CheckCircle2 size={18} className="text-[#2F9E63] mt-0.5 shrink-0" />
                                        : <XCircle size={18} className="text-[#B43E34] mt-0.5 shrink-0" />}
                                    <div>
                                        <p className="text-[13px] font-medium text-[#1B1F27]">{decision.approval.title}</p>
                                        <p className="text-[11.5px] text-[#697180] mt-0.5">
                                            {decision.approval.project_name}
                                            {decision.approval.requested_by_details?.username
                                                && ` · requested by ${decision.approval.requested_by_details.username}`}
                                        </p>
                                    </div>
                                </div>
                                <div>
                                    <label className="field-label" htmlFor="decision-note">Decision note (optional)</label>
                                    <textarea
                                        id="decision-note"
                                        className="field min-h-[80px]"
                                        placeholder={decision.action === 'approve' ? 'Add a note for the requester' : 'Say what needs to change'}
                                        value={decisionNote}
                                        onChange={event => setDecisionNote(event.target.value)}
                                    />
                                </div>
                            </div>
                            <div className="px-5 h-14 border-t border-[#E3E6EB] flex items-center justify-end gap-2">
                                <button type="button" onClick={() => setDecision(null)} className="btn btn-ghost">Cancel</button>
                                <button
                                    type="submit"
                                    disabled={deciding}
                                    className={`btn ${decision.action === 'approve' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'btn-danger'}`}
                                >
                                    {deciding ? 'Saving...' : (decision.action === 'approve' ? 'Approve request' : 'Reject request')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

const SHEET_STATUS_STYLE = {
    DRAFT: 'bg-[#EEF0F4] text-[#4B5563]',
    SUBMITTED: 'bg-[#FBF6E7] text-[#8A6218]',
    APPROVED: 'bg-[#E6F4EC] text-[#1F6B4A]',
    REJECTED: 'bg-[#FBEAE7] text-[#9E3523]',
};

const formatWeek = (value) => {
    if (!value) return '—';
    return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
        month: 'short', day: 'numeric', year: 'numeric',
    });
};

const WeeklyTimesheets = () => {
    const { showToast } = useToast();
    const [sheets, setSheets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [weekDate, setWeekDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [submitting, setSubmitting] = useState(false);
    const [rejecting, setRejecting] = useState(null);
    const [reason, setReason] = useState('');
    const [deciding, setDeciding] = useState(false);

    const load = async (showLoader = false) => {
        if (showLoader) setLoading(true);
        try {
            const res = await api.get('/timetracking/timesheets/');
            setSheets(unwrapList(res));
            setError('');
        } catch (err) {
            console.error(err);
            setError('Could not load timesheets. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load(true);
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!weekDate) return;
        setSubmitting(true);
        try {
            await api.post('/timetracking/timesheets/submit/', { week_start: weekDate });
            showToast('Week submitted for approval', 'success');
            load();
        } catch (err) {
            showToast(errorMessage(err, 'Could not submit this week.'), 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDecision = async (sheet, action) => {
        if (action === 'reject') {
            setRejecting(sheet);
            setReason('');
            return;
        }
        setDeciding(true);
        try {
            await api.post(`/timetracking/timesheets/${sheet.id}/approve/`, {});
            showToast('Timesheet approved', 'success');
            load();
        } catch (err) {
            showToast(errorMessage(err, 'Could not approve the timesheet.'), 'error');
        } finally {
            setDeciding(false);
        }
    };

    const confirmReject = async (event) => {
        event.preventDefault();
        if (!rejecting) return;
        setDeciding(true);
        try {
            await api.post(
                `/timetracking/timesheets/${rejecting.id}/reject/`,
                { reason: reason.trim() },
            );
            showToast('Timesheet rejected', 'success');
            setRejecting(null);
            setReason('');
            load();
        } catch (err) {
            showToast(errorMessage(err, 'Could not reject the timesheet.'), 'error');
        } finally {
            setDeciding(false);
        }
    };

    return (
        <div className="space-y-4">
            <form onSubmit={handleSubmit} className="panel p-3 flex flex-wrap items-end gap-3">
                <div>
                    <label className="field-label" htmlFor="timesheet-week">Week of</label>
                    <input
                        id="timesheet-week"
                        type="date"
                        required
                        className="field w-full sm:w-48"
                        value={weekDate}
                        onChange={event => setWeekDate(event.target.value)}
                    />
                </div>
                <button type="submit" disabled={submitting} className="btn btn-primary">
                    {submitting ? 'Submitting...' : 'Submit my week'}
                </button>
                <p className="meta sm:ml-auto">
                    Any date in the week selects that Monday to Sunday week.
                </p>
            </form>

            {loading ? (
                <div className="panel p-4 space-y-3">
                    {[0, 1, 2].map(index => <div key={index} className="h-10 skeleton" />)}
                </div>
            ) : error ? (
                <div className="panel empty-state">
                    <AlertCircle size={24} className="text-[#B43E34] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">Timesheets could not be loaded</p>
                    <p className="meta mt-1">{error}</p>
                    <button onClick={() => load(true)} className="btn btn-secondary mt-4">
                        <RefreshCw size={13} /> Try again
                    </button>
                </div>
            ) : sheets.length === 0 ? (
                <div className="panel empty-state">
                    <Clock size={24} className="text-[#C9CFD9] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">No timesheets yet</p>
                    <p className="meta mt-1">Log time, then submit the week for approval.</p>
                </div>
            ) : (
                <div className="panel overflow-hidden overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[760px]">
                        <thead className="bg-[#F6F7F9] border-b border-[#E3E6EB] text-[11px] uppercase text-[#697180]">
                            <tr>
                                <th className="px-4 py-2.5">Week</th>
                                <th className="px-4 py-2.5">User</th>
                                <th className="px-4 py-2.5">Hours</th>
                                <th className="px-4 py-2.5">Status</th>
                                <th className="px-4 py-2.5">Submitted</th>
                                <th className="px-4 py-2.5">Decision</th>
                                <th className="px-4 py-2.5 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3E6EB]">
                            {sheets.map(sheet => (
                                <tr key={sheet.id} className="align-top hover:bg-[#FBFBFC]">
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        <span className="font-medium text-[#1B1F27]">{formatWeek(sheet.week_start)}</span>
                                        <span className="block text-[11px] text-[#697180]">to {formatWeek(sheet.week_end)}</span>
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        {sheet.user_details?.username || '—'}
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap tabular">
                                        {((sheet.total_minutes || 0) / 60).toFixed(2)} h
                                        <span className="block text-[11px] text-[#697180]">{sheet.entry_count} entries</span>
                                    </td>
                                    <td className="px-4 py-3">
                                        <span className={`badge ${SHEET_STATUS_STYLE[sheet.status] || SHEET_STATUS_STYLE.DRAFT}`}>
                                            {sheet.status.charAt(0) + sheet.status.slice(1).toLowerCase()}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-[12px] text-[#697180] whitespace-nowrap">
                                        {formatDate(sheet.submitted_at)}
                                    </td>
                                    <td className="px-4 py-3 text-[12px] text-[#697180] max-w-[220px]">
                                        {sheet.reviewed_by_details?.username ? (
                                            <>
                                                <span className="text-[#1B1F27] font-medium">
                                                    {sheet.reviewed_by_details.username}
                                                </span>
                                                <span className="block text-[11px] text-[#697180]">
                                                    {formatDate(sheet.reviewed_at)}
                                                </span>
                                                {sheet.rejection_reason && (
                                                    <span className="block mt-0.5">{sheet.rejection_reason}</span>
                                                )}
                                            </>
                                        ) : '—'}
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                                            {sheet.can_decide && sheet.status === 'SUBMITTED' ? (
                                                <>
                                                    <button
                                                        onClick={() => handleDecision(sheet, 'approve')}
                                                        disabled={deciding}
                                                        className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 text-white rounded text-[11px] font-semibold hover:bg-emerald-700"
                                                    >
                                                        <Check size={12} /> Approve
                                                    </button>
                                                    <button
                                                        onClick={() => handleDecision(sheet, 'reject')}
                                                        disabled={deciding}
                                                        className="inline-flex items-center gap-1 px-2 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold hover:bg-rose-700"
                                                    >
                                                        <X size={12} /> Reject
                                                    </button>
                                                </>
                                            ) : (
                                                <span className="text-[11px] text-[#697180]">No action</span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {rejecting && (
                <div
                    className="fixed inset-0 z-50 bg-[#14181D]/40 flex items-center justify-center p-4"
                    onClick={() => setRejecting(null)}
                >
                    <div className="trello-modal w-full max-w-md" onClick={event => event.stopPropagation()}>
                        <form onSubmit={confirmReject}>
                            <div className="px-5 h-12 border-b border-[#E3E6EB] flex items-center justify-between">
                                <h3 className="text-[14px] font-semibold">Reject timesheet</h3>
                                <button type="button" onClick={() => setRejecting(null)} className="p-1 rounded hover:bg-[#F6F7F9] text-[#697180]">
                                    <X size={16} />
                                </button>
                            </div>
                            <div className="p-5 space-y-4">
                                <p className="text-[12px] text-[#697180]">
                                    {rejecting.user_details?.username} · week of {formatWeek(rejecting.week_start)}
                                </p>
                                <div>
                                    <label className="field-label" htmlFor="timesheet-reason">Reason</label>
                                    <textarea
                                        id="timesheet-reason"
                                        className="field min-h-[80px]"
                                        placeholder="Say what needs to change"
                                        value={reason}
                                        onChange={event => setReason(event.target.value)}
                                    />
                                </div>
                            </div>
                            <div className="px-5 h-14 border-t border-[#E3E6EB] flex items-center justify-end gap-2">
                                <button type="button" onClick={() => setRejecting(null)} className="btn btn-ghost">Cancel</button>
                                <button type="submit" disabled={deciding} className="btn btn-danger">
                                    {deciding ? 'Saving...' : 'Reject timesheet'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

const DOC_STATUS_STYLE = {
    PENDING: 'bg-[#FBF6E7] text-[#8A6218]',
    APPROVED: 'bg-[#E6F4EC] text-[#1F6B4A]',
    REJECTED: 'bg-[#FBEAE7] text-[#9E3523]',
    CANCELLED: 'bg-[#EEF0F4] text-[#4B5563]',
};

const DocumentApprovals = ({ canCreate }) => {
    const { showToast } = useToast();
    const [approvals, setApprovals] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [statusFilter, setStatusFilter] = useState('PENDING');
    const [showCreate, setShowCreate] = useState(false);
    const [form, setForm] = useState({ document: '', note: '' });
    const [saving, setSaving] = useState(false);
    const [notes, setNotes] = useState({});
    const [busyId, setBusyId] = useState(null);

    const load = async () => {
        try {
            setError('');
            setLoading(true);
            const res = await api.get('/knowledge/document-approvals/');
            setApprovals(unwrapList(res));
        } catch (err) {
            setError(errorMessage(err, 'Could not load document approvals.'));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
        api.get('/knowledge/documents/')
            .then(res => setDocuments(unwrapList(res)))
            .catch(() => {});
    }, []);

    const createRequest = async (e) => {
        e.preventDefault();
        if (!form.document) {
            showToast('Choose a document', 'info');
            return;
        }
        try {
            setSaving(true);
            await api.post('/knowledge/document-approvals/', {
                document: Number(form.document),
                note: form.note,
            });
            setShowCreate(false);
            setForm({ document: '', note: '' });
            showToast('Document approval requested', 'success');
            load();
        } catch (err) {
            showToast(errorMessage(err, 'Could not request approval.'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const runAction = async (item, verb) => {
        try {
            setBusyId(item.id);
            await api.post(`/knowledge/document-approvals/${item.id}/${verb}/`, {
                note: notes[item.id] || '',
            });
            showToast(
                verb === 'approve' ? 'Document approved'
                    : verb === 'reject' ? 'Document rejected'
                    : 'Request cancelled',
                'success',
            );
            setNotes(prev => ({ ...prev, [item.id]: '' }));
            load();
        } catch (err) {
            showToast(errorMessage(err, 'Action failed.'), 'error');
        } finally {
            setBusyId(null);
        }
    };

    const filtered = approvals.filter(
        item => statusFilter === 'ALL' || item.status === statusFilter,
    );

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="meta">Request approval for documents and let managers decide.</p>
                <div className="flex flex-wrap gap-2">
                    {['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'ALL'].map(state => (
                        <button
                            key={state}
                            onClick={() => setStatusFilter(state)}
                            className={`px-3 py-1.5 rounded text-xs font-bold ${
                                statusFilter === state
                                    ? 'bg-[#3B54D6] text-white'
                                    : 'bg-white border border-[#E3E6EB] text-[#697180]'
                            }`}
                        >
                            {state}
                        </button>
                    ))}
                    {canCreate && (
                        <button
                            onClick={() => setShowCreate(true)}
                            className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-xs font-bold flex items-center gap-1.5"
                        >
                            <Plus size={13} /> Request approval
                        </button>
                    )}
                </div>
            </div>

            {loading ? (
                <div className="panel p-4"><SkeletonList items={3} /></div>
            ) : error ? (
                <div className="panel empty-state">
                    <AlertCircle size={24} className="text-[#B43E34] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">Document approvals could not be loaded</p>
                    <p className="meta mt-1">{error}</p>
                    <button onClick={load} className="btn btn-secondary mt-4">
                        <RefreshCw size={13} /> Try again
                    </button>
                </div>
            ) : filtered.length === 0 ? (
                <div className="panel empty-state">
                    <FileText size={24} className="text-[#C9CFD9] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">No document approvals here</p>
                    <p className="meta mt-1">Request approval for a document, or choose another filter.</p>
                </div>
            ) : (
                <div className="panel overflow-hidden overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[820px]">
                        <thead className="bg-[#F6F7F9] border-b border-[#E3E6EB] text-[11px] uppercase text-[#697180]">
                            <tr>
                                <th className="px-4 py-2.5">Document</th>
                                <th className="px-4 py-2.5">Requested by</th>
                                <th className="px-4 py-2.5">Note</th>
                                <th className="px-4 py-2.5">Status</th>
                                <th className="px-4 py-2.5">Decision</th>
                                <th className="px-4 py-2.5 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3E6EB]">
                            {filtered.map(item => (
                                <tr key={item.id} className="align-top hover:bg-[#FBFBFC]">
                                    <td className="px-4 py-3">
                                        <span className="font-medium text-[#1B1F27]">{item.document_title}</span>
                                        <span className="block text-[11px] text-[#697180]">
                                            v{item.document_version || 1} · {item.document_category || 'Document'}
                                        </span>
                                        {item.document_file_url && (
                                            <a
                                                href={item.document_file_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-[11px] text-[#3B54D6] hover:underline"
                                            >
                                                Open file
                                            </a>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        {item.requested_by_details?.username || '—'}
                                        <span className="block text-[11px] text-[#697180]">{formatDate(item.created_at)}</span>
                                    </td>
                                    <td className="px-4 py-3 text-[#697180] max-w-[200px]">{item.note || '—'}</td>
                                    <td className="px-4 py-3">
                                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${DOC_STATUS_STYLE[item.status] || DOC_STATUS_STYLE.PENDING}`}>
                                            {item.status}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-[12px] text-[#697180] max-w-[200px]">
                                        {item.decided_by_details?.username ? (
                                            <>
                                                <span className="text-[#1B1F27] font-medium">
                                                    {item.decided_by_details.username}
                                                </span>
                                                <span className="block text-[11px] text-[#697180]">
                                                    {formatDate(item.decided_at)}
                                                </span>
                                                {item.decision_note && (
                                                    <span className="block mt-0.5">{item.decision_note}</span>
                                                )}
                                            </>
                                        ) : '—'}
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex flex-col items-end gap-1.5 whitespace-nowrap">
                                            {item.status === 'PENDING' && item.can_decide && (
                                                <>
                                                    <input
                                                        type="text"
                                                        placeholder="Decision note (optional)"
                                                        value={notes[item.id] || ''}
                                                        onChange={event => setNotes(prev => ({
                                                            ...prev, [item.id]: event.target.value,
                                                        }))}
                                                        className="w-44 px-2 py-1 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                    />
                                                    <div className="flex gap-1.5">
                                                        <button
                                                            onClick={() => runAction(item, 'approve')}
                                                            disabled={busyId === item.id}
                                                            className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 text-white rounded text-[11px] font-semibold hover:bg-emerald-700"
                                                        >
                                                            <Check size={12} /> Approve
                                                        </button>
                                                        <button
                                                            onClick={() => runAction(item, 'reject')}
                                                            disabled={busyId === item.id}
                                                            className="inline-flex items-center gap-1 px-2 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold hover:bg-rose-700"
                                                        >
                                                            <X size={12} /> Reject
                                                        </button>
                                                    </div>
                                                </>
                                            )}
                                            {item.status === 'PENDING' && item.can_cancel && (
                                                <button
                                                    onClick={() => runAction(item, 'cancel')}
                                                    disabled={busyId === item.id}
                                                    className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 text-slate-700 rounded text-[11px] font-semibold hover:bg-slate-200"
                                                >
                                                    <Ban size={12} /> Cancel
                                                </button>
                                            )}
                                            {item.status !== 'PENDING' && (
                                                <span className="text-[11px] text-[#697180]">Closed</span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {showCreate && (
                <div
                    className="fixed inset-0 z-50 bg-[#14181D]/40 flex items-center justify-center p-4"
                    onClick={() => setShowCreate(false)}
                >
                    <div className="trello-modal w-full max-w-md" onClick={event => event.stopPropagation()}>
                        <form onSubmit={createRequest}>
                            <div className="px-5 h-12 border-b border-[#E3E6EB] flex items-center justify-between">
                                <h3 className="text-[14px] font-semibold">Request document approval</h3>
                                <button type="button" onClick={() => setShowCreate(false)} className="p-1 rounded hover:bg-[#F6F7F9] text-[#697180]">
                                    <X size={16} />
                                </button>
                            </div>
                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="field-label" htmlFor="document-approval-doc">Document</label>
                                    <select
                                        id="document-approval-doc"
                                        required
                                        className="field bg-white"
                                        value={form.document}
                                        onChange={event => setForm({ ...form, document: event.target.value })}
                                    >
                                        <option value="">Select a document</option>
                                        {documents.map(doc => (
                                            <option key={doc.id} value={doc.id}>
                                                {doc.title} (v{doc.version || 1})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="field-label" htmlFor="document-approval-note">Note</label>
                                    <textarea
                                        id="document-approval-note"
                                        rows={3}
                                        className="field"
                                        placeholder="What should the approver check?"
                                        value={form.note}
                                        onChange={event => setForm({ ...form, note: event.target.value })}
                                    />
                                </div>
                            </div>
                            <div className="px-5 h-14 border-t border-[#E3E6EB] flex items-center justify-end gap-2">
                                <button type="button" onClick={() => setShowCreate(false)} className="btn btn-ghost">Cancel</button>
                                <button type="submit" disabled={saving} className="btn btn-primary">
                                    {saving ? 'Sending...' : 'Request approval'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

const FormApprovals = () => {
    const { showToast } = useToast();
    const [submissions, setSubmissions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [statusFilter, setStatusFilter] = useState('PENDING');
    const [notes, setNotes] = useState({});
    const [busyId, setBusyId] = useState(null);

    const load = async (showLoader = false) => {
        if (showLoader) setLoading(true);
        try {
            const res = await api.get('/forms/submissions/');
            setSubmissions(unwrapList(res));
            setError('');
        } catch (err) {
            console.error(err);
            setError('Could not load form submissions. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load(true);
    }, []);

    const decide = async (item, action) => {
        setBusyId(item.id);
        try {
            await api.post(`/forms/submissions/${item.id}/${action}/`, {
                note: (notes[item.id] || '').trim(),
            });
            showToast(
                action === 'approve' ? 'Form submission approved' : 'Form submission rejected',
                'success',
            );
            setNotes(prev => ({ ...prev, [item.id]: '' }));
            load();
        } catch (err) {
            showToast(errorMessage(err, 'Could not save the decision.'), 'error');
        } finally {
            setBusyId(null);
        }
    };

    const filtered = submissions.filter(
        item => statusFilter === 'ALL' || item.status === statusFilter,
    );

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="meta">Approve or reject form submissions before they create a task or ticket.</p>
                <div className="flex flex-wrap gap-2">
                    {['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map(state => (
                        <button
                            key={state}
                            onClick={() => setStatusFilter(state)}
                            className={`px-3 py-1.5 rounded text-xs font-bold ${
                                statusFilter === state
                                    ? 'bg-[#3B54D6] text-white'
                                    : 'bg-white border border-[#E3E6EB] text-[#697180]'
                            }`}
                        >
                            {state}
                        </button>
                    ))}
                </div>
            </div>

            {loading ? (
                <div className="panel p-4 space-y-3">
                    {[0, 1, 2].map(index => <div key={index} className="h-10 skeleton" />)}
                </div>
            ) : error ? (
                <div className="panel empty-state">
                    <AlertCircle size={24} className="text-[#B43E34] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">Form submissions could not be loaded</p>
                    <p className="meta mt-1">{error}</p>
                    <button onClick={() => load(true)} className="btn btn-secondary mt-4">
                        <RefreshCw size={13} /> Try again
                    </button>
                </div>
            ) : filtered.length === 0 ? (
                <div className="panel empty-state">
                    <ClipboardList size={24} className="text-[#C9CFD9] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">No form submissions here</p>
                    <p className="meta mt-1">Turn on approval in a form, or choose another filter.</p>
                </div>
            ) : (
                <div className="panel overflow-hidden overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[860px]">
                        <thead className="bg-[#F6F7F9] border-b border-[#E3E6EB] text-[11px] uppercase text-[#697180]">
                            <tr>
                                <th className="px-4 py-2.5">Form</th>
                                <th className="px-4 py-2.5">Submission</th>
                                <th className="px-4 py-2.5">Submitted by</th>
                                <th className="px-4 py-2.5">Status</th>
                                <th className="px-4 py-2.5">Decision</th>
                                <th className="px-4 py-2.5 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3E6EB]">
                            {filtered.map(item => (
                                <tr key={item.id} className="align-top hover:bg-[#FBFBFC]">
                                    <td className="px-4 py-3">
                                        <span className="font-medium text-[#1B1F27]">{item.form_name}</span>
                                        <span className="block text-[11px] text-[#697180]">{formatDate(item.created_at)}</span>
                                    </td>
                                    <td className="px-4 py-3 max-w-[260px]">
                                        {item.category && (
                                            <span className="block text-[11px] font-medium text-[#1B1F27]">
                                                {item.category}
                                            </span>
                                        )}
                                        <span className="text-[12px] text-[#697180]">
                                            {Object.values(item.data || {}).find(Boolean) || '—'}
                                        </span>
                                        {item.task_title && (
                                            <span className="block text-[11px] text-[#3B54D6]">Task: {item.task_title}</span>
                                        )}
                                        {item.ticket_number && (
                                            <span className="block text-[11px] text-[#3B54D6]">Ticket: {item.ticket_number}</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-[12px] text-[#697180]">
                                        {[item.submitter_name, item.submitter_email].filter(Boolean).join(' · ')
                                            || item.submitted_by_username || 'Guest'}
                                    </td>
                                    <td className="px-4 py-3">
                                        <span className={`badge ${APPROVAL_STATUS_STYLE[item.status] || APPROVAL_STATUS_STYLE.PENDING}`}>
                                            {item.status.charAt(0) + item.status.slice(1).toLowerCase()}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-[12px] text-[#697180] max-w-[200px]">
                                        {item.decided_by_username ? (
                                            <>
                                                <span className="text-[#1B1F27] font-medium">{item.decided_by_username}</span>
                                                <span className="block text-[11px] text-[#697180]">{formatDate(item.decided_at)}</span>
                                                {item.decision_note && (
                                                    <span className="block mt-0.5">{item.decision_note}</span>
                                                )}
                                            </>
                                        ) : '—'}
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex flex-col items-end gap-1.5 whitespace-nowrap">
                                            {item.status === 'PENDING' && item.can_decide && (
                                                <>
                                                    <input
                                                        type="text"
                                                        placeholder="Decision note (optional)"
                                                        value={notes[item.id] || ''}
                                                        onChange={event => setNotes(prev => ({
                                                            ...prev, [item.id]: event.target.value,
                                                        }))}
                                                        className="w-44 px-2 py-1 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                    />
                                                    <div className="flex gap-1.5">
                                                        <button
                                                            onClick={() => decide(item, 'approve')}
                                                            disabled={busyId === item.id}
                                                            className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 text-white rounded text-[11px] font-semibold hover:bg-emerald-700"
                                                        >
                                                            <Check size={12} /> Approve
                                                        </button>
                                                        <button
                                                            onClick={() => decide(item, 'reject')}
                                                            disabled={busyId === item.id}
                                                            className="inline-flex items-center gap-1 px-2 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold hover:bg-rose-700"
                                                        >
                                                            <X size={12} /> Reject
                                                        </button>
                                                    </div>
                                                </>
                                            )}
                                            {item.status === 'PENDING' && !item.can_decide && (
                                                <span className="text-[11px] text-[#697180]">Waiting for reviewer</span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

const Approvals = () => {
    const { user } = useAuthStore();
    const canApproveTime = ['ADMIN', 'PROJECT_MANAGER', 'MANAGER'].includes(user?.role);
    const [tab, setTab] = useState('work');

    return (
        <div className="page">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Approvals' }]} />
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                <div>
                    <p className="eyebrow mb-1">Review</p>
                    <h1 className="page-title">Approvals</h1>
                    <p className="meta mt-0.5">Review project, task, form and time requests.</p>
                </div>
            </header>

            <div className="flex gap-6 border-b border-[#E3E6EB] mb-5 overflow-x-auto scrollbar-hide">
                <button
                    onClick={() => setTab('work')}
                    className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                        tab === 'work'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    Work approvals
                </button>
                <button
                    onClick={() => setTab('timesheets')}
                    className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                        tab === 'timesheets'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    <span className="inline-flex items-center gap-1.5">
                        <Clock size={14} /> Weekly timesheets
                    </span>
                </button>
                <button
                    onClick={() => setTab('documents')}
                    className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                        tab === 'documents'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    <span className="inline-flex items-center gap-1.5">
                        <FileText size={14} /> Document approvals
                    </span>
                </button>
                <button
                    onClick={() => setTab('forms')}
                    className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                        tab === 'forms'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    <span className="inline-flex items-center gap-1.5">
                        <ClipboardList size={14} /> Form approvals
                    </span>
                </button>
                {canApproveTime && (
                    <button
                        onClick={() => setTab('time')}
                        className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                            tab === 'time'
                                ? 'border-[#3B54D6] text-[#3B54D6]'
                                : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5">
                            <Clock size={14} /> Time entries
                        </span>
                    </button>
                )}
            </div>

            {tab === 'work' && <WorkApprovals canCreate={user?.role !== 'GUEST'} />}
            {tab === 'timesheets' && <WeeklyTimesheets />}
            {tab === 'documents' && <DocumentApprovals canCreate={user?.role !== 'GUEST'} />}
            {tab === 'forms' && <FormApprovals />}
            {tab === 'time' && canApproveTime && <TimeApprovals />}
        </div>
    );
};

export default Approvals;
