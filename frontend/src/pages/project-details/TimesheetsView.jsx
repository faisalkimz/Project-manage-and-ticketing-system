import { Plus, Edit2, Clock } from 'lucide-react';
import EditTimeEntryModal from '../../components/EditTimeEntryModal';

export function TimesheetsView({ id, navigate, timeEntries, setShowTimeModal, editingTimeEntry, setEditingTimeEntry, timeStats, fetchProjectDetails }) {
    return (
        <>
<div className="flex-1 p-8 overflow-y-auto bg-[#F6F7F9]">
                            <div className="max-w-6xl mx-auto space-y-6">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-[20px] font-semibold text-[#1B1F27]">Timesheets</h2>
                                        <p className="text-sm text-[#697180]">Track and manage time spent on project tasks.</p>
                                    </div>
                                    <div className="flex gap-3">
                                        <div className="flex items-center gap-4 px-4 py-2 bg-white border border-[#E3E6EB] rounded shadow-sm">
                                            <div>
                                                <p className="text-[10px] font-bold text-[#697180] uppercase">Today</p>
                                                <p className="text-[15px] font-semibold text-[#1B1F27]">{timeStats.today_formatted || '0h 0m'}</p>
                                            </div>
                                            <div className="w-px h-8 bg-[#E3E6EB]" />
                                            <div>
                                                <p className="text-[10px] font-bold text-[#697180] uppercase">This Week</p>
                                                <p className="text-[15px] font-semibold text-[#1B1F27]">{timeStats.week_formatted || '0h 0m'}</p>
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => setShowTimeModal(true)}
                                            className="px-4 py-2 bg-[#3B54D6] text-white rounded font-bold text-sm flex items-center gap-2"
                                        >
                                            <Plus size={16} /> Log Time
                                        </button>
                                    </div>
                                </div>

                                <div className="bg-white border border-[#E3E6EB] rounded-lg overflow-hidden shadow-sm">
                                    <table className="w-full text-left">
                                        <thead>
                                            <tr className="bg-[#FBFBFC] border-b border-[#E3E6EB]">
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase">Date</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase">User</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase">Task</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase">Description</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase text-right">Duration</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase text-center">Billable</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#E3E6EB]">
                                            {timeEntries.map(entry => (
                                                <tr key={entry.id} className="hover:bg-[#FBFBFC]">
                                                    <td className="px-6 py-4 text-sm text-[#1B1F27] font-medium">
                                                        {new Date(entry.start_time || entry.created_at).toLocaleDateString()}
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <div className="flex items-center gap-2">
                                                            <div className="w-6 h-6 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold">
                                                                {entry.user_details?.username[0].toUpperCase()}
                                                            </div>
                                                            <span className="text-sm text-[#1B1F27]">{entry.user_details?.username}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <span className="text-sm font-bold text-[#3B54D6] hover:underline cursor-pointer" onClick={() => navigate(`/projects/${id}?task=${entry.task}`)}>
                                                            {entry.task_details?.title || 'General'}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-4 text-sm text-[#697180] truncate max-w-xs">
                                                        {entry.description || '-'}
                                                    </td>
                                                    <td className="px-6 py-4 text-sm text-[#1B1F27] font-bold text-right">
                                                        {entry.duration_minutes}m
                                                    </td>
                                                    <td className="px-6 py-4 text-center">
                                                        <div className={`w-2 h-2 rounded-full mx-auto ${entry.is_billable ? 'bg-green-500' : 'bg-gray-300'}`} />
                                                    </td>
                                                    <td className="px-6 py-4 text-right">
                                                        <button
                                                            onClick={() => setEditingTimeEntry(entry)}
                                                            className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180] hover:text-[#3B54D6] inline-flex items-center gap-1 text-xs font-semibold transition"
                                                            title="Edit Time Log"
                                                        >
                                                            <Edit2 size={13} /> Edit
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                            {timeEntries.length === 0 && (
                                                <tr>
                                                    <td colSpan="7" className="px-6 py-20 text-center text-[#697180]">
                                                        <Clock size={48} className="mx-auto mb-4 opacity-20" />
                                                        <p>No time entries recorded for this project.</p>
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <EditTimeEntryModal
                                isOpen={Boolean(editingTimeEntry)}
                                onClose={() => setEditingTimeEntry(null)}
                                entry={editingTimeEntry}
                                onSaved={fetchProjectDetails}
                            />
                        </div>
        </>
    );
}

