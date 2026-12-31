import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
    Check, X, Clock, Edit2, Plus, Search, CheckCircle2, XCircle,
    AlertCircle, RefreshCw, Ban, FileText, ClipboardList
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/ConfirmModal';

import { unwrapList, errorMessage, formatDate, formatWeek, APPROVAL_STATUS_STYLE, SHEET_STATUS_STYLE, DOC_STATUS_STYLE } from './shared';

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



export default WorkApprovals;
