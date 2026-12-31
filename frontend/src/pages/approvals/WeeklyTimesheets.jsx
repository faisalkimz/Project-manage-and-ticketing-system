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



export default WeeklyTimesheets;
