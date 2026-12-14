import { useEffect, useState } from 'react';
import { Bell, AlertCircle, Calendar, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useToast } from '../components/Toast';
import { SkeletonList } from '../components/Skeleton';

const RemindersCard = () => {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);

    const { showToast } = useToast();

    useEffect(() => {
        const fetchReminders = async () => {
            try {
                const res = await api.get('/projects/reminders/');
                const data = res.data || [];
                const mapped = data.map(d => ({
                    id: d.id,
                    type: d.type,
                    title: d.title,
                    priority: d.priority,
                    due_date: d.due_date,
                    link: d.link,
                    assigned_to: d.assigned_to_details,
                    raw: d
                }));
                setItems(mapped.slice(0, 6));
            } catch (error) {
                console.error('Failed to fetch reminders', error);
                showToast('Failed to load reminders', 'error');
            } finally {
                setLoading(false);
            }
        };

        fetchReminders();
    }, []);

    const handleAcknowledge = async (item) => {
        try {
            await api.post(`/projects/tasks/${item.id}/acknowledge/`);
            setItems(prev => prev.filter(i => !(i.type === item.type && i.id === item.id)));
            showToast('Acknowledged', 'success');
        } catch (error) {
            console.error('Acknowledge failed', error);
            showToast('Failed to acknowledge', 'error');
        }
    };

    const handleSnooze = async (item) => {
        try {
            const duration = 1; // default 1 day
            await api.post(`/projects/tasks/${item.id}/snooze/`, { duration, unit: 'days' });
            setItems(prev => prev.map(i => i.id === item.id ? { ...i, due_date: new Date(new Date(i.due_date).getTime() + duration * 24 * 60 * 60 * 1000).toISOString() } : i));
            showToast('Snoozed for 1 day', 'success');
        } catch (error) {
            console.error('Snooze failed', error);
            showToast('Failed to snooze', 'error');
        }
    };

    const handleMarkDone = async (item) => {
        try {
            await api.post(`/projects/tasks/${item.id}/mark_done/`);
            setItems(prev => prev.filter(i => !(i.type === item.type && i.id === item.id)));
            showToast('Marked done', 'success');
        } catch (error) {
            console.error('Mark done failed', error);
            showToast('Failed to mark done', 'error');
        }
    };

    return (
        <section className="bg-white border border-[#E3E6EB] rounded-sm p-4">
            <div className="flex items-center gap-2 mb-3">
                <Bell size={16} className="text-[var(--trello-primary)]" />
                <h3 className="text-xs font-semibold text-[#697180] uppercase">Reminders</h3>
            </div>

            {loading ? (
                <div className="p-1"><SkeletonList items={3} /></div>
            ) : items.length === 0 ? (
                <div className="text-sm text-[#697180]">No critical reminders — great job! ✅</div>
            ) : (
                <div className="space-y-2">
                    {items.map(item => (
                        <div key={`${item.type}-${item.id}`} className="rounded border border-[#E3E6EB] p-2 space-y-1.5">
                            <div className="flex items-start gap-2 min-w-0">
                                <div className="w-8 h-8 shrink-0 rounded bg-[#F8FAFC] flex items-center justify-center text-[12px] font-semibold text-[#1B1F27]">
                                    {item.type === 'ticket' ? <Ticket size={14} /> : <AlertCircle size={14} />}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <Link to={item.link} title={item.title} className="block truncate text-[13px] font-medium text-[#1B1F27] hover:text-[var(--trello-primary)] transition-colors">
                                        {item.title}
                                    </Link>
                                    <div className="text-[11px] text-[#697180] truncate">{item.type.toUpperCase()} • {item.priority}</div>
                                </div>
                                <Link to={item.link} className="shrink-0 text-[var(--trello-primary)] text-[12px] font-medium hover:underline">View</Link>
                            </div>
                            {item.type === 'task' && (
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                    <button onClick={() => handleAcknowledge(item)} className="text-[11px] px-2 py-1 bg-[#F3F4F6] rounded text-[#1B1F27]">Ack</button>
                                    <button onClick={() => handleSnooze(item)} className="text-[11px] px-2 py-1 bg-[#F3F4F6] rounded text-[#1B1F27]">Snooze</button>
                                    <button onClick={() => handleMarkDone(item)} className="text-[11px] px-2 py-1 bg-[var(--trello-primary)] text-white rounded">Done</button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
};

export default RemindersCard;
