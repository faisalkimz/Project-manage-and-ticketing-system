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


export default FormApprovals;
