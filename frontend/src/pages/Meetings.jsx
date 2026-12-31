import { useEffect, useState } from 'react';
import {
    CalendarClock, Plus, X, Edit3, Trash2, Users, CheckCircle2,
    Clock, Play, RefreshCw, Send, AlertCircle, ListTodo,
} from 'lucide-react';
import AiMeetingActionsModal from './meetings/AiMeetingActionsModal';
import api from '../services/api';
import { SkeletonList } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';
import useAuthStore from '../store/authStore';
import Breadcrumbs from '../components/Breadcrumbs';

const unwrap = (res) => {
    const data = res?.data;
    return Array.isArray(data) ? data : (data?.results || []);
};

const errorText = (err, fallback) => {
    const data = err?.response?.data;
    if (!data) return fallback;
    if (typeof data === 'string') return data;
    if (Array.isArray(data)) return data[0] || fallback;
    return data.detail || data.error || data.non_field_errors?.[0] || fallback;
};

const toDateTimeInput = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const formatDate = (value) => {
    if (!value) return '—';
    return new Date(value).toLocaleString(undefined, {
        month: 'short', day: 'numeric', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
};

const emptyMeeting = { project: '', title: '', meeting_date: '', attendees: [], agenda: '', notes: '', action_items: '' };
const emptySchedule = { project: '', title: '', question: '', frequency: 'WEEKLY', is_active: true };

const Meetings = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const { user } = useAuthStore();

    const [tab, setTab] = useState('meetings');
    const [projects, setProjects] = useState([]);
    const [meetings, setMeetings] = useState([]);
    const [schedules, setSchedules] = useState([]);
    const [checkIns, setCheckIns] = useState([]);
    const [loading, setLoading] = useState(true);
    const [projectFilter, setProjectFilter] = useState('');

    const [showMeetingModal, setShowMeetingModal] = useState(false);
    const [editingMeeting, setEditingMeeting] = useState(null);
    const [meetingForm, setMeetingForm] = useState(emptyMeeting);

    const [showScheduleModal, setShowScheduleModal] = useState(false);
    const [editingSchedule, setEditingSchedule] = useState(null);
    const [scheduleForm, setScheduleForm] = useState(emptySchedule);

    const [responses, setResponses] = useState({});
    const [blockers, setBlockers] = useState({});
    const [running, setRunning] = useState(false);

    const [showAiActionsModal, setShowAiActionsModal] = useState(false);
    const [aiMeeting, setAiMeeting] = useState(null);
    const [aiActionItems, setAiActionItems] = useState([]);
    const [aiSelectedActions, setAiSelectedActions] = useState([]);
    const [aiActionsLoading, setAiActionsLoading] = useState(false);
    const [aiActionsSaving, setAiActionsSaving] = useState(false);

    const loadAll = async () => {
        try {
            setLoading(true);
            const [projectRes, meetingRes, scheduleRes, checkInRes] = await Promise.all([
                api.get('/projects/projects/'),
                api.get('/collaboration/meetings/'),
                api.get('/collaboration/check-in-schedules/'),
                api.get('/collaboration/check-ins/'),
            ]);
            setProjects(unwrap(projectRes));
            setMeetings(unwrap(meetingRes));
            setSchedules(unwrap(scheduleRes));
            setCheckIns(unwrap(checkInRes));
        } catch (err) {
            showToast(errorText(err, 'Failed to load meetings and check-ins'), 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadAll();
    }, []);

    const projectMembers = (projectId) => {
        const project = projects.find(p => String(p.id) === String(projectId));
        return project?.members_details || [];
    };

    const openNewMeeting = () => {
        const firstProject = projectFilter || (projects[0]?.id ?? '');
        setEditingMeeting(null);
        setMeetingForm({
            ...emptyMeeting,
            project: firstProject ? String(firstProject) : '',
            meeting_date: toDateTimeInput(new Date().toISOString()),
        });
        setShowMeetingModal(true);
    };

    const openEditMeeting = (meeting) => {
        setEditingMeeting(meeting);
        setMeetingForm({
            project: String(meeting.project),
            title: meeting.title || '',
            meeting_date: toDateTimeInput(meeting.meeting_date),
            attendees: (meeting.attendees || []).map(Number),
            agenda: meeting.agenda || '',
            notes: meeting.notes || '',
            action_items: meeting.action_items || '',
        });
        setShowMeetingModal(true);
    };

    const saveMeeting = async (e) => {
        e.preventDefault();
        if (!meetingForm.project || !meetingForm.title.trim()) {
            showToast('Choose a project and enter a title', 'info');
            return;
        }
        const payload = {
            project: Number(meetingForm.project),
            title: meetingForm.title.trim(),
            attendees: meetingForm.attendees.map(Number),
            agenda: meetingForm.agenda,
            notes: meetingForm.notes,
            action_items: meetingForm.action_items,
        };
        if (meetingForm.meeting_date) {
            payload.meeting_date = new Date(meetingForm.meeting_date).toISOString();
        }
        try {
            if (editingMeeting) {
                const res = await api.patch(`/collaboration/meetings/${editingMeeting.id}/`, payload);
                setMeetings(prev => prev.map(m => m.id === editingMeeting.id ? res.data : m));
                showToast('Meeting notes saved', 'success');
            } else {
                const res = await api.post('/collaboration/meetings/', payload);
                setMeetings(prev => [res.data, ...prev]);
                showToast('Meeting notes created', 'success');
            }
            setShowMeetingModal(false);
        } catch (err) {
            showToast(errorText(err, 'Failed to save meeting notes'), 'error');
        }
    };

    const deleteMeeting = async (meeting) => {
        const ok = await confirm({
            title: 'Delete Meeting Notes',
            message: `Delete "${meeting.title}"? This cannot be undone.`,
            confirmText: 'Delete',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/collaboration/meetings/${meeting.id}/`);
            setMeetings(prev => prev.filter(m => m.id !== meeting.id));
            showToast('Meeting notes deleted', 'info');
        } catch (err) {
            showToast(errorText(err, 'Failed to delete meeting notes'), 'error');
        }
    };

    const openAiMeetingActions = async (meeting) => {
        setAiMeeting(meeting);
        setAiActionItems([]);
        setAiSelectedActions([]);
        setShowAiActionsModal(true);
        setAiActionsLoading(true);
        try {
            const res = await api.post('/ai/meeting-action-items/', { meeting_id: meeting.id });
            const items = res.data.items || [];
            setAiActionItems(items);
            setAiSelectedActions(items.map((_, index) => index));
            if (items.length === 0) {
                showToast('No clear action items were found in this meeting', 'info');
            }
        } catch (err) {
            showToast(errorText(err, 'Failed to extract action items'), 'error');
            setShowAiActionsModal(false);
        } finally {
            setAiActionsLoading(false);
        }
    };

    const saveAiMeetingActions = async () => {
        if (!aiMeeting || aiSelectedActions.length === 0) return;
        const lines = aiActionItems
            .filter((_, index) => aiSelectedActions.includes(index))
            .map(item => {
                const extras = [
                    item.owner && `Owner: ${item.owner}`,
                    item.due_date && `Due: ${item.due_date}`,
                ].filter(Boolean);
                return `- ${item.title}${extras.length ? ` (${extras.join(', ')})` : ''}`;
            });
        const existing = (aiMeeting.action_items || '').trim();
        const action_items = [existing, ...lines].filter(Boolean).join('\n');
        setAiActionsSaving(true);
        try {
            const res = await api.patch(`/collaboration/meetings/${aiMeeting.id}/`, { action_items });
            setMeetings(prev => prev.map(m => m.id === aiMeeting.id ? res.data : m));
            setShowAiActionsModal(false);
            showToast(`Added ${lines.length} action item${lines.length === 1 ? '' : 's'} to the meeting`, 'success');
        } catch (err) {
            showToast(errorText(err, 'Failed to save action items'), 'error');
        } finally {
            setAiActionsSaving(false);
        }
    };

    const openNewSchedule = () => {
        const firstProject = projectFilter || (projects[0]?.id ?? '');
        setEditingSchedule(null);
        setScheduleForm({ ...emptySchedule, project: firstProject ? String(firstProject) : '' });
        setShowScheduleModal(true);
    };

    const openEditSchedule = (schedule) => {
        setEditingSchedule(schedule);
        setScheduleForm({
            project: String(schedule.project),
            title: schedule.title || '',
            question: schedule.question || '',
            frequency: schedule.frequency || 'WEEKLY',
            is_active: schedule.is_active,
        });
        setShowScheduleModal(true);
    };

    const saveSchedule = async (e) => {
        e.preventDefault();
        if (!scheduleForm.project || !scheduleForm.title.trim()) {
            showToast('Choose a project and enter a title', 'info');
            return;
        }
        const payload = {
            project: Number(scheduleForm.project),
            title: scheduleForm.title.trim(),
            question: scheduleForm.question,
            frequency: scheduleForm.frequency,
            is_active: scheduleForm.is_active,
        };
        try {
            if (editingSchedule) {
                const res = await api.patch(`/collaboration/check-in-schedules/${editingSchedule.id}/`, payload);
                setSchedules(prev => prev.map(s => s.id === editingSchedule.id ? res.data : s));
                showToast('Check-in schedule saved', 'success');
            } else {
                const res = await api.post('/collaboration/check-in-schedules/', payload);
                setSchedules(prev => [res.data, ...prev]);
                showToast('Check-in schedule created', 'success');
            }
            setShowScheduleModal(false);
        } catch (err) {
            showToast(errorText(err, 'Failed to save check-in schedule'), 'error');
        }
    };

    const deleteSchedule = async (schedule) => {
        const ok = await confirm({
            title: 'Delete Check-in Schedule',
            message: `Stop and delete "${schedule.title}"? Its past check-ins stay.`,
            confirmText: 'Delete',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/collaboration/check-in-schedules/${schedule.id}/`);
            setSchedules(prev => prev.filter(s => s.id !== schedule.id));
            showToast('Check-in schedule deleted', 'info');
        } catch (err) {
            showToast(errorText(err, 'Failed to delete check-in schedule'), 'error');
        }
    };

    const runSchedule = async (schedule) => {
        try {
            const res = await api.post(`/collaboration/check-in-schedules/${schedule.id}/run/`, {});
            showToast(
                res.data.created > 0
                    ? `Sent ${res.data.created} check-in(s)`
                    : 'Check-ins for this period already exist',
                'success',
            );
            const [scheduleRes, checkInRes] = await Promise.all([
                api.get('/collaboration/check-in-schedules/'),
                api.get('/collaboration/check-ins/'),
            ]);
            setSchedules(unwrap(scheduleRes));
            setCheckIns(unwrap(checkInRes));
        } catch (err) {
            showToast(errorText(err, 'Failed to send check-ins'), 'error');
        }
    };

    const submitResponse = async (checkIn) => {
        const text = (responses[checkIn.id] || '').trim();
        if (!text) {
            showToast('Write a response first', 'info');
            return;
        }
        try {
            const res = await api.post(`/collaboration/check-ins/${checkIn.id}/respond/`, {
                response: text,
                blockers: blockers[checkIn.id] || '',
            });
            setCheckIns(prev => prev.map(c => c.id === checkIn.id ? res.data : c));
            setResponses(prev => ({ ...prev, [checkIn.id]: '' }));
            setBlockers(prev => ({ ...prev, [checkIn.id]: '' }));
            showToast('Check-in sent', 'success');
        } catch (err) {
            showToast(errorText(err, 'Failed to send check-in'), 'error');
        }
    };

    const refresh = async () => {
        setRunning(true);
        await loadAll();
        setRunning(false);
    };

    const filteredMeetings = projectFilter
        ? meetings.filter(m => String(m.project) === String(projectFilter))
        : meetings;
    const filteredSchedules = projectFilter
        ? schedules.filter(s => String(s.project) === String(projectFilter))
        : schedules;
    const myCheckIns = checkIns.filter(c => c.user === user?.id);
    const pendingMine = myCheckIns.filter(c => c.status === 'PENDING');
    const answeredMine = myCheckIns.filter(c => c.status === 'RESPONDED');
    const otherCheckIns = checkIns.filter(c => c.user !== user?.id);

    return (
        <div className="p-8 max-w-7xl mx-auto space-y-6">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Meetings & Check-ins' }]} />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-[22px] font-semibold text-[#1B1F27] flex items-center gap-2">
                        <CalendarClock size={22} className="text-[#3B54D6]" /> Meetings & Check-ins
                    </h1>
                    <p className="text-[#697180] text-sm mt-0.5">
                        Keep meeting notes with action items and collect regular status check-ins from your team.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={refresh}
                        disabled={running}
                        className="px-3 py-2 border border-[#E3E6EB] bg-white rounded-lg text-xs font-semibold text-[#4B5563] hover:bg-[#F6F7F9] flex items-center gap-1.5 disabled:opacity-50"
                    >
                        <RefreshCw size={13} className={running ? 'animate-spin' : ''} /> Refresh
                    </button>
                    {tab === 'meetings' ? (
                        <button
                            onClick={openNewMeeting}
                            className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold flex items-center gap-2"
                        >
                            <Plus size={16} /> New Meeting Note
                        </button>
                    ) : (
                        <button
                            onClick={openNewSchedule}
                            className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold flex items-center gap-2"
                        >
                            <Plus size={16} /> New Check-in
                        </button>
                    )}
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E6EB]">
                <div className="flex gap-6">
                    <button
                        onClick={() => setTab('meetings')}
                        className={`pb-3 text-sm font-semibold relative ${
                            tab === 'meetings' ? 'text-[#3B54D6]' : 'text-[#697180] hover:text-[#1B1F27]'
                        }`}
                    >
                        Meeting Notes ({meetings.length})
                        {tab === 'meetings' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3B54D6]" />}
                    </button>
                    <button
                        onClick={() => setTab('checkins')}
                        className={`pb-3 text-sm font-semibold relative ${
                            tab === 'checkins' ? 'text-[#3B54D6]' : 'text-[#697180] hover:text-[#1B1F27]'
                        }`}
                    >
                        Automatic Check-ins ({pendingMine.length} pending)
                        {tab === 'checkins' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3B54D6]" />}
                    </button>
                </div>
                <select
                    value={projectFilter}
                    onChange={e => setProjectFilter(e.target.value)}
                    className="mb-2 px-3 py-1.5 border border-[#E3E6EB] rounded-lg text-xs bg-white text-[#4B5563] outline-none focus:border-[#3B54D6]"
                >
                    <option value="">All projects</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
            </div>

            {loading ? (
                <div className="p-4"><SkeletonList items={4} /></div>
            ) : tab === 'meetings' ? (
                <div className="space-y-4">
                    {filteredMeetings.length === 0 ? (
                        <div className="bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg p-10 text-center text-sm text-[#697180]">
                            No meeting notes yet. Create one to record the agenda, notes, and action items.
                        </div>
                    ) : filteredMeetings.map(meeting => (
                        <div key={meeting.id} className="bg-white border border-[#E3E6EB] rounded-lg p-5 shadow-sm space-y-3">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h3 className="font-bold text-[#1B1F27] text-base">{meeting.title}</h3>
                                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#697180] mt-1">
                                        <span className="font-semibold text-[#3B54D6]">{meeting.project_name}</span>
                                        <span className="flex items-center gap-1"><Clock size={12} /> {formatDate(meeting.meeting_date)}</span>
                                        {meeting.created_by_details && (
                                            <span>by {meeting.created_by_details.username}</span>
                                        )}
                                    </div>
                                </div>
                                {meeting.can_edit && (
                                    <div className="flex items-center gap-1 shrink-0">
                                        <button
                                            onClick={() => openAiMeetingActions(meeting)}
                                            className="px-2.5 py-1.5 border border-[#E3E6EB] bg-white text-[#4B5563] hover:bg-[#F6F7F9] rounded-lg text-[11px] font-semibold flex items-center gap-1"
                                            title="Extract action items from this meeting note"
                                        >
                                            <ListTodo size={13} /> Extract actions
                                        </button>
                                        <button
                                            onClick={() => openEditMeeting(meeting)}
                                            className="p-2 text-[#697180] hover:text-[#3B54D6] hover:bg-blue-50 rounded-lg"
                                            title="Edit meeting notes"
                                        >
                                            <Edit3 size={15} />
                                        </button>
                                        <button
                                            onClick={() => deleteMeeting(meeting)}
                                            className="p-2 text-[#697180] hover:text-[#C0442E] hover:bg-red-50 rounded-lg"
                                            title="Delete meeting notes"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                )}
                            </div>

                            {(meeting.attendees_details || []).length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#4B5563]">
                                    <Users size={13} className="text-[#697180]" />
                                    {meeting.attendees_details.map(person => (
                                        <span key={person.id} className="px-2 py-0.5 bg-[#F6F7F9] border border-[#E3E6EB] rounded">
                                            {person.username}
                                        </span>
                                    ))}
                                </div>
                            )}

                            {meeting.agenda && (
                                <div>
                                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#697180]">Agenda</p>
                                    <p className="text-sm text-[#1B1F27] whitespace-pre-line mt-0.5">{meeting.agenda}</p>
                                </div>
                            )}
                            {meeting.notes && (
                                <div>
                                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#697180]">Notes</p>
                                    <p className="text-sm text-[#1B1F27] whitespace-pre-line mt-0.5">{meeting.notes}</p>
                                </div>
                            )}
                            {meeting.action_items && (
                                <div className="bg-[#FBF6E7] border border-[#F0E4C2] rounded-lg p-3">
                                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#8A6218]">Action items</p>
                                    <p className="text-sm text-[#1B1F27] whitespace-pre-line mt-0.5">{meeting.action_items}</p>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            ) : (
                <div className="space-y-8">
                    <section className="space-y-3">
                        <h2 className="text-sm font-bold text-[#1B1F27] flex items-center gap-2">
                            <CheckCircle2 size={16} className="text-[#3B54D6]" /> My Check-ins
                        </h2>
                        {pendingMine.length === 0 && answeredMine.length === 0 ? (
                            <div className="bg-white border border-[#E3E6EB] rounded-lg p-6 text-sm text-[#697180]">
                                You have no check-ins yet. Project check-ins are created automatically by the scheduler or when a manager clicks "Send now".
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {pendingMine.map(checkIn => (
                                    <div key={checkIn.id} className="bg-white border border-[#E3E6EB] rounded-lg p-4 space-y-3">
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <p className="text-sm font-semibold text-[#1B1F27]">{checkIn.question}</p>
                                                <p className="text-xs text-[#697180] mt-1">
                                                    {checkIn.project_name} · due {checkIn.due_date}
                                                    {checkIn.schedule_title ? ` · ${checkIn.schedule_title}` : ''}
                                                </p>
                                            </div>
                                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#FBF6E7] text-[#8A6218]">PENDING</span>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                            <textarea
                                                rows={2}
                                                placeholder="Your update..."
                                                value={responses[checkIn.id] || ''}
                                                onChange={e => setResponses(prev => ({ ...prev, [checkIn.id]: e.target.value }))}
                                                className="w-full p-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6]"
                                            />
                                            <textarea
                                                rows={2}
                                                placeholder="Blockers (optional)"
                                                value={blockers[checkIn.id] || ''}
                                                onChange={e => setBlockers(prev => ({ ...prev, [checkIn.id]: e.target.value }))}
                                                className="w-full p-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6]"
                                            />
                                        </div>
                                        <div className="flex justify-end">
                                            <button
                                                onClick={() => submitResponse(checkIn)}
                                                className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                                            >
                                                <Send size={13} /> Send Response
                                            </button>
                                        </div>
                                    </div>
                                ))}
                                {answeredMine.map(checkIn => (
                                    <div key={checkIn.id} className="bg-white border border-[#E3E6EB] rounded-lg p-4 space-y-2">
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <p className="text-sm font-semibold text-[#1B1F27]">{checkIn.question}</p>
                                                <p className="text-xs text-[#697180] mt-1">
                                                    {checkIn.project_name} · due {checkIn.due_date}
                                                </p>
                                            </div>
                                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#E6F4EC] text-[#1F6B4A]">RESPONDED</span>
                                        </div>
                                        <p className="text-sm text-[#1B1F27] whitespace-pre-line"><strong>Update:</strong> {checkIn.response}</p>
                                        {checkIn.blockers && (
                                            <p className="text-sm text-[#9E3523] whitespace-pre-line"><strong>Blockers:</strong> {checkIn.blockers}</p>
                                        )}
                                        <p className="text-[11px] text-[#697180]">Answered {formatDate(checkIn.responded_at)}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    <section className="space-y-3">
                        <div className="flex items-center justify-between">
                            <h2 className="text-sm font-bold text-[#1B1F27] flex items-center gap-2">
                                <Clock size={16} className="text-[#3B54D6]" /> Check-in Schedules
                            </h2>
                        </div>
                        {filteredSchedules.length === 0 ? (
                            <div className="bg-white border border-[#E3E6EB] rounded-lg p-6 text-sm text-[#697180]">
                                No check-in schedules yet. A project manager can create a daily or weekly check-in for a project.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {filteredSchedules.map(schedule => (
                                    <div key={schedule.id} className="bg-white border border-[#E3E6EB] rounded-lg p-4 space-y-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <h3 className="font-bold text-[#1B1F27] text-sm">{schedule.title}</h3>
                                                <p className="text-xs text-[#697180] mt-0.5">
                                                    {schedule.project_name} · {schedule.frequency}
                                                    {' · '}
                                                    {schedule.is_active ? 'Active' : 'Paused'}
                                                </p>
                                            </div>
                                            {schedule.can_manage && (
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <button
                                                        onClick={() => runSchedule(schedule)}
                                                        disabled={!schedule.is_active}
                                                        className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-[11px] font-bold flex items-center gap-1 disabled:opacity-40"
                                                        title="Create check-ins now"
                                                    >
                                                        <Play size={11} /> Send now
                                                    </button>
                                                    <button
                                                        onClick={() => openEditSchedule(schedule)}
                                                        className="p-1.5 text-[#697180] hover:text-[#3B54D6] rounded"
                                                        title="Edit schedule"
                                                    >
                                                        <Edit3 size={13} />
                                                    </button>
                                                    <button
                                                        onClick={() => deleteSchedule(schedule)}
                                                        className="p-1.5 text-[#697180] hover:text-[#C0442E] rounded"
                                                        title="Delete schedule"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                        {schedule.question && (
                                            <p className="text-sm text-[#4B5563] whitespace-pre-line">{schedule.question}</p>
                                        )}
                                        <div className="text-[11px] text-[#697180] flex flex-wrap gap-3 border-t pt-2">
                                            <span>{schedule.pending_count} pending</span>
                                            <span>Last sent: {formatDate(schedule.last_run_at)}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {otherCheckIns.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="text-sm font-bold text-[#1B1F27] flex items-center gap-2">
                                <Users size={16} className="text-[#3B54D6]" /> Team Check-ins
                            </h2>
                            <div className="bg-white border border-[#E3E6EB] rounded-lg overflow-hidden overflow-x-auto">
                                <table className="w-full text-left text-sm min-w-[680px]">
                                    <thead className="bg-[#F6F7F9] border-b border-[#E3E6EB] text-xs uppercase text-[#697180]">
                                        <tr>
                                            <th className="px-4 py-3">Person</th>
                                            <th className="px-4 py-3">Project</th>
                                            <th className="px-4 py-3">Question</th>
                                            <th className="px-4 py-3">Status</th>
                                            <th className="px-4 py-3">Update</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E3E6EB]">
                                        {otherCheckIns.map(checkIn => (
                                            <tr key={checkIn.id}>
                                                <td className="px-4 py-3 font-medium">{checkIn.user_details?.username || checkIn.user}</td>
                                                <td className="px-4 py-3 text-[#697180]">{checkIn.project_name}</td>
                                                <td className="px-4 py-3 text-[#697180] max-w-xs">{checkIn.question}</td>
                                                <td className="px-4 py-3">
                                                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                                        checkIn.status === 'RESPONDED'
                                                            ? 'bg-[#E6F4EC] text-[#1F6B4A]'
                                                            : 'bg-[#FBF6E7] text-[#8A6218]'
                                                    }`}>
                                                        {checkIn.status}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-[#1B1F27] max-w-sm">
                                                    {checkIn.response || '—'}
                                                    {checkIn.blockers && (
                                                        <div className="text-xs text-[#9E3523] mt-1">Blockers: {checkIn.blockers}</div>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}
                </div>
            )}

            {showMeetingModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50 sticky top-0">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <CalendarClock size={18} className="text-blue-600" />
                                {editingMeeting ? 'Edit Meeting Notes' : 'New Meeting Notes'}
                            </h3>
                            <button onClick={() => setShowMeetingModal(false)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <form onSubmit={saveMeeting} className="p-6 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">Project</label>
                                    <select
                                        required
                                        value={meetingForm.project}
                                        onChange={e => setMeetingForm({ ...meetingForm, project: e.target.value, attendees: [] })}
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        <option value="">Select a project</option>
                                        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">Meeting Date</label>
                                    <input
                                        type="datetime-local"
                                        value={meetingForm.meeting_date}
                                        onChange={e => setMeetingForm({ ...meetingForm, meeting_date: e.target.value })}
                                        className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. Sprint planning"
                                    value={meetingForm.title}
                                    onChange={e => setMeetingForm({ ...meetingForm, title: e.target.value })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Attendees</label>
                                {projectMembers(meetingForm.project).length === 0 ? (
                                    <p className="text-xs text-[#697180]">Select a project to see its members.</p>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {projectMembers(meetingForm.project).map(person => {
                                            const checked = meetingForm.attendees.includes(person.id);
                                            return (
                                                <label
                                                    key={person.id}
                                                    className={`px-2.5 py-1 rounded border text-xs font-medium cursor-pointer ${
                                                        checked
                                                            ? 'bg-blue-50 border-blue-300 text-[#3B54D6]'
                                                            : 'bg-white border-[#E3E6EB] text-[#4B5563]'
                                                    }`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        className="hidden"
                                                        checked={checked}
                                                        onChange={() => setMeetingForm({
                                                            ...meetingForm,
                                                            attendees: checked
                                                                ? meetingForm.attendees.filter(id => id !== person.id)
                                                                : [...meetingForm.attendees, person.id],
                                                        })}
                                                    />
                                                    {person.username}
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Agenda</label>
                                <textarea
                                    rows={2}
                                    value={meetingForm.agenda}
                                    onChange={e => setMeetingForm({ ...meetingForm, agenda: e.target.value })}
                                    className="w-full p-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                                <textarea
                                    rows={4}
                                    value={meetingForm.notes}
                                    onChange={e => setMeetingForm({ ...meetingForm, notes: e.target.value })}
                                    className="w-full p-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Action Items</label>
                                <textarea
                                    rows={2}
                                    value={meetingForm.action_items}
                                    onChange={e => setMeetingForm({ ...meetingForm, action_items: e.target.value })}
                                    className="w-full p-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <button
                                    type="button"
                                    onClick={() => setShowMeetingModal(false)}
                                    className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold"
                                >
                                    {editingMeeting ? 'Save Changes' : 'Create Notes'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <AiMeetingActionsModal
                show={showAiActionsModal}
                onClose={() => setShowAiActionsModal(false)}
                loading={aiActionsLoading}
                items={aiActionItems}
                selected={aiSelectedActions}
                setSelected={setAiSelectedActions}
                saving={aiActionsSaving}
                onSave={saveAiMeetingActions}
                meetingTitle={aiMeeting?.title || ''}
            />

            {showScheduleModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-md">
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <AlertCircle size={18} className="text-blue-600" />
                                {editingSchedule ? 'Edit Check-in Schedule' : 'New Check-in Schedule'}
                            </h3>
                            <button onClick={() => setShowScheduleModal(false)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <form onSubmit={saveSchedule} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Project</label>
                                <select
                                    required
                                    value={scheduleForm.project}
                                    onChange={e => setScheduleForm({ ...scheduleForm, project: e.target.value })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="">Select a project</option>
                                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Name</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. Daily standup"
                                    value={scheduleForm.title}
                                    onChange={e => setScheduleForm({ ...scheduleForm, title: e.target.value })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Question</label>
                                <textarea
                                    rows={2}
                                    placeholder="What are you working on today?"
                                    value={scheduleForm.question}
                                    onChange={e => setScheduleForm({ ...scheduleForm, question: e.target.value })}
                                    className="w-full p-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">Frequency</label>
                                    <select
                                        value={scheduleForm.frequency}
                                        onChange={e => setScheduleForm({ ...scheduleForm, frequency: e.target.value })}
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        <option value="DAILY">Daily</option>
                                        <option value="WEEKLY">Weekly</option>
                                    </select>
                                </div>
                                <div className="flex items-end pb-2">
                                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                                        <input
                                            type="checkbox"
                                            checked={scheduleForm.is_active}
                                            onChange={e => setScheduleForm({ ...scheduleForm, is_active: e.target.checked })}
                                        />
                                        Active
                                    </label>
                                </div>
                            </div>
                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <button
                                    type="button"
                                    onClick={() => setShowScheduleModal(false)}
                                    className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold"
                                >
                                    {editingSchedule ? 'Save Changes' : 'Create Schedule'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Meetings;
