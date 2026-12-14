import { useState, useEffect } from 'react';
import { Play, Square, Clock, Download, Edit2 } from 'lucide-react';
import api from '../services/api';
import EditTimeEntryModal from './EditTimeEntryModal';

const TimerWidget = () => {
    const [currentEntry, setCurrentEntry] = useState(null);
    const [elapsed, setElapsed] = useState(0);
    const [loading, setLoading] = useState(false);
    const [recentTasks, setRecentTasks] = useState([]);
    const [recentEntries, setRecentEntries] = useState([]);
    const [editingEntry, setEditingEntry] = useState(null);

    useEffect(() => {
        fetchCurrentTimer();
        fetchRecentTasks();
        fetchRecentEntries();
    }, []);

    useEffect(() => {
        let interval;
        if (currentEntry && currentEntry.is_running) {
            interval = setInterval(() => {
                const start = new Date(currentEntry.start_time).getTime();
                const now = new Date().getTime();
                setElapsed(Math.floor((now - start) / 1000));
            }, 1000);
        } else {
            setElapsed(0);
        }
        return () => clearInterval(interval);
    }, [currentEntry]);

    const fetchCurrentTimer = async () => {
        try {
            const res = await api.get('/timetracking/entries/current/');
            if (res.data) setCurrentEntry(res.data);
            else setCurrentEntry(null);
        } catch (error) { }
    };

    const fetchRecentTasks = async () => {
        try {
            const res = await api.get('/projects/tasks/');
            const tasks = res.data.filter(t => (t.status_category || t.status) !== 'DONE').slice(0, 5);
            setRecentTasks(tasks);
        } catch (error) { }
    };

    const fetchRecentEntries = async () => {
        try {
            const res = await api.get('/timetracking/entries/');
            const list = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            setRecentEntries(list.filter(e => !e.is_running).slice(0, 3));
        } catch (error) { }
    };

    const startTimer = async (taskId) => {
        setLoading(true);
        try {
            const res = await api.post('/timetracking/entries/start_timer/', { task_id: taskId });
            setCurrentEntry(res.data);
        } catch (error) { } finally { setLoading(false); }
    };

    const stopTimer = async () => {
        setLoading(true);
        try {
            await api.post('/timetracking/entries/stop_timer/');
            setCurrentEntry(null);
            setElapsed(0);
            fetchRecentEntries();
        } catch (error) { } finally { setLoading(false); }
    };

    const handleExportCsv = async () => {
        try {
            const res = await api.get('/timetracking/entries/export-csv/', { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([res.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', 'timesheet_export.csv');
            document.body.appendChild(link);
            link.click();
            link.remove();
        } catch (err) {
            console.error('Failed to export timesheet', err);
        }
    };

    const formatTime = (seconds) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    };

    return (
        <div className="space-y-3">
            {currentEntry ? (
                <div className="bg-white border border-[#E3E6EB] rounded-sm p-4">
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-[#2F9E63] animate-pulse" />
                            <span className="text-xs font-semibold text-[#697180] uppercase">Active</span>
                        </div>
                    </div>
                    <div className="text-3xl font-mono font-semibold text-[#1B1F27] mb-3 tabular-nums">
                        {formatTime(elapsed)}
                    </div>
                    <p className="text-sm text-[#1B1F27] font-medium mb-3 truncate">
                        {currentEntry.task_details?.title || 'Untitled Task'}
                    </p>
                    <button
                        onClick={stopTimer}
                        disabled={loading}
                        className="w-full trello-btn bg-[#CF4E42] text-white hover:bg-[#CF513D] disabled:opacity-50"
                    >
                        <Square size={14} />
                        <span>Stop</span>
                    </button>
                </div>
            ) : (
                <div>
                    <div className="bg-[#F6F7F9] border border-[#E3E6EB] rounded-sm p-4 mb-3">
                        <div className="text-3xl font-mono font-semibold text-[#E3E6EB] mb-2 tabular-nums">
                            00:00:00
                        </div>
                        <p className="text-xs text-[#697180]">No active timer</p>
                    </div>

                    {recentTasks.length > 0 ? (
                        <div className="space-y-2">
                            <p className="text-xs font-semibold text-[#697180] uppercase mb-2">Quick Start</p>
                            {recentTasks.map(task => (
                                <button
                                    key={task.id}
                                    onClick={() => startTimer(task.id)}
                                    disabled={loading}
                                    className="w-full text-left p-2 bg-white border border-[#E3E6EB] rounded-sm hover:bg-[#F6F7F9] transition-colors disabled:opacity-50 group"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-sm text-[#1B1F27] truncate">{task.title}</span>
                                        <Play size={12} className="text-[var(--trello-primary)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                                    </div>
                                </button>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs text-[#697180]">No open tasks to start a timer.</p>
                    )}
                </div>
            )}

            <button
                onClick={handleExportCsv}
                className="w-full py-1.5 px-2 bg-gray-50 hover:bg-gray-100 border border-[#E3E6EB] rounded text-xs font-semibold text-[#1B1F27] flex items-center justify-center gap-1.5 transition"
                title="Export Timesheet CSV"
            >
                <Download size={13} className="text-[#697180]" />
                <span>Export Timesheet CSV</span>
            </button>

            {recentEntries.length > 0 ? (
                <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-bold text-[#697180] uppercase">Recent Logs</p>
                    {recentEntries.map(entry => (
                        <div key={entry.id} className="p-2 bg-white border border-[#E3E6EB] rounded-sm flex items-center justify-between text-xs">
                            <div className="min-w-0 flex-1 pr-2">
                                <p className="font-medium text-[#1B1F27] truncate">{entry.description || entry.task_details?.title || 'Log'}</p>
                                <p className="text-[10px] text-[#697180]">{entry.duration_minutes}m • {entry.is_billable ? 'Billable' : 'Non-billable'}</p>
                            </div>
                            <button
                                onClick={() => setEditingEntry(entry)}
                                className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180] hover:text-[#3B54D6]"
                                title="Edit Time Entry"
                            >
                                <Edit2 size={12} />
                            </button>
                        </div>
                                        ))}
                </div>
            ) : (
                <p className="text-xs text-[#697180]">No recent time logs yet.</p>
            )}


            <EditTimeEntryModal
                isOpen={Boolean(editingEntry)}
                onClose={() => setEditingEntry(null)}
                entry={editingEntry}
                onSaved={() => {
                    fetchRecentEntries();
                }}
            />
        </div>
    );
};

export default TimerWidget;
