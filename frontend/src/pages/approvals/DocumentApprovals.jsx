import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
    Check, X, Clock, Edit2, Plus, Search, CheckCircle2, XCircle,
    AlertCircle, RefreshCw, Ban, FileText, ClipboardList
} from 'lucide-react';
import api from '../../services/api';
import { SkeletonList } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/ConfirmModal';

import { unwrapList, errorMessage, formatDate, formatWeek, APPROVAL_STATUS_STYLE, SHEET_STATUS_STYLE, DOC_STATUS_STYLE } from './shared';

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


export default DocumentApprovals;
