import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
    Check, X, Clock, Edit2, Plus, Search, CheckCircle2, XCircle,
    AlertCircle, RefreshCw, Ban, FileText, ClipboardList
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/ConfirmModal';
import EditTimeEntryModal from '../../components/EditTimeEntryModal';
import { unwrapList, errorMessage, formatDate, formatWeek, APPROVAL_STATUS_STYLE, SHEET_STATUS_STYLE, DOC_STATUS_STYLE } from './shared';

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


export default TimeApprovals;
