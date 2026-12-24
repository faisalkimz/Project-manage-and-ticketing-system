import { useMemo, useState, useEffect } from 'react';
import {
    ArrowRight, SlidersHorizontal, X, RotateCcw, AlertCircle, CalendarClock,
    CheckCircle2, Circle, Timer, Plus, Inbox
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import useAuthStore from '../store/authStore';
import TimerWidget from '../components/TimerWidget';
import RemindersCard from '../components/RemindersCard';
import Breadcrumbs from '../components/Breadcrumbs';

const defaultSections = {
    tasks: true,
    tickets: true,
    projects: true,
    activity: true,
    timetracking: true,
    reminders: true,
};

const STATUS_STYLE = {
    TODO: 'bg-[#EEF0F4] text-[#4B5563]',
    IN_PROGRESS: 'bg-[#EAEDFB] text-[#2E42B4]',
    REVIEW: 'bg-[#FBF6E7] text-[#8A6218]',
    DONE: 'bg-[#E6F4EC] text-[#1F6B4A]',
};

const PRIORITY_DOT = {
    LOW: 'bg-[#C9CFD9]',
    MEDIUM: 'bg-[#D08A2C]',
    HIGH: 'bg-[#CF4E42]',
    CRITICAL: 'bg-[#9E3523]',
};

const ACTION_LABELS = {
    update_task: 'updated a task',
    create_task: 'created a task',
    delete_task: 'deleted a task',
    update_project: 'updated a project',
    create_project: 'created a project',
    login: 'signed in',
    logout: 'signed out',
};

const actionLabel = (action) =>
    ACTION_LABELS[action] || (action || 'made a change').replace(/_/g, ' ').toLowerCase();

const startOfDay = (d) => {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
};

const dueLabel = (dateStr) => {
    if (!dateStr) return null;
    const due = startOfDay(new Date(dateStr));
    const today = startOfDay(new Date());
    const diff = Math.round((due - today) / 86400000);
    if (diff < 0) return { text: `${Math.abs(diff)}d overdue`, tone: 'text-[#B43E34]' };
    if (diff === 0) return { text: 'Today', tone: 'text-[#8A6218]' };
    if (diff === 1) return { text: 'Tomorrow', tone: 'text-[#697180]' };
    if (diff <= 7) return { text: `${diff}d`, tone: 'text-[#697180]' };
    return {
        text: due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        tone: 'text-[#697180]',
    };
};

const TaskRow = ({ task, project }) => {
    const due = dueLabel(task.due_date);
    return (
        <Link
            to={project ? `/projects/${project.id}/tasks/${task.key || task.id}` : '/projects'}
            className="group flex items-center gap-3 h-10 px-4 hover:bg-[#F6F7F9] transition-colors"
        >
            {task.status === 'IN_PROGRESS'
                ? <Circle size={13} className="text-[#3B54D6] shrink-0" fill="#3B54D6" fillOpacity={0.15} />
                : <Circle size={13} className="text-[#C9CFD9] shrink-0" />}
            <span className="text-[13px] text-[#1B1F27] truncate flex-1 group-hover:text-[#3B54D6] transition-colors">
                {task.key && <span className="text-[11px] text-[#697180] mr-1.5 tabular">{task.key}</span>}
                {task.title}
            </span>
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_DOT[task.priority] || PRIORITY_DOT.MEDIUM}`}
                title={`${(task.priority || 'MEDIUM').toLowerCase()} priority`} />
            {project && (
                <span className="hidden sm:inline text-[11px] text-[#697180] tabular shrink-0 w-14 text-right truncate">
                    {project.key}
                </span>
            )}
            <span className={`hidden md:inline-flex badge shrink-0 ${STATUS_STYLE[task.status] || STATUS_STYLE.TODO}`}>
                {(task.status || 'TODO').replace('_', ' ').toLowerCase()}
            </span>
            {due && <span className={`text-[11.5px] tabular shrink-0 w-20 text-right ${due.tone}`}>{due.text}</span>}
        </Link>
    );
};

const TaskGroup = ({ title, list, tone, projectsById }) => {
    if (!list.length) return null;
    return (
        <div>
            <div className="flex items-center gap-2 px-4 h-8 bg-[#FBFBFC] border-y border-[#E3E6EB] first:border-t-0">
                <span className={`text-[11px] font-semibold uppercase tracking-[0.06em] ${tone}`}>{title}</span>
                <span className="text-[11px] text-[#697180] tabular">{list.length}</span>
            </div>
            {list.map(task => (
                <TaskRow key={task.id} task={task} project={projectsById[task.project]} />
            ))}
        </div>
    );
};

const Dashboard = () => {
    const { user } = useAuthStore();
    const [tasks, setTasks] = useState([]);
    const [projects, setProjects] = useState([]);
    const [tickets, setTickets] = useState([]);
    const [activity, setActivity] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showLayout, setShowLayout] = useState(false);
    const [sections, setSections] = useState(() => {
        try {
            const saved = JSON.parse(localStorage.getItem('kimz_dashboard_widgets') || 'null');
            return saved ? { ...defaultSections, ...saved } : defaultSections;
        } catch {
            return defaultSections;
        }
    });

    const toggleSection = (key) => {
        setSections(prev => {
            const next = { ...prev, [key]: !prev[key] };
            localStorage.setItem('kimz_dashboard_widgets', JSON.stringify(next));
            return next;
        });
    };

    const resetSections = () => {
        setSections(defaultSections);
        localStorage.setItem('kimz_dashboard_widgets', JSON.stringify(defaultSections));
    };

    useEffect(() => {
        let cancelled = false;
        const fetchData = async () => {
            const [tasksRes, projectsRes, ticketsRes, activityRes] = await Promise.allSettled([
                api.get('/projects/tasks/'),
                api.get('/projects/projects/'),
                api.get('/tickets/tickets/'),
                api.get('/activity/audit-logs/'),
            ]);
            if (cancelled) return;

            const unwrap = (res) => {
                if (res.status !== 'fulfilled') return [];
                const data = res.value.data;
                return Array.isArray(data) ? data : (data?.results || []);
            };

            setTasks(unwrap(tasksRes).filter(t => !t.is_archived));
            setProjects(unwrap(projectsRes).filter(p => !p.is_template && !p.is_archived));
            setTickets(unwrap(ticketsRes));
            setActivity(unwrap(activityRes));
            setLoading(false);
        };
        fetchData();
        return () => { cancelled = true; };
    }, []);

    const projectById = useMemo(
        () => Object.fromEntries(projects.map(p => [p.id, p])),
        [projects]
    );

    const myTasks = useMemo(() => {
        const mine = tasks.filter(t => {
            if (t.status === 'DONE') return false;
            const isAssignee = (t.assignees || []).some(a => (a?.id ?? a) === user?.id);
            return t.assigned_to === user?.id || isAssignee;
        });
        return mine.length ? mine : tasks.filter(t => t.status !== 'DONE' && !t.assigned_to);
    }, [tasks, user]);

    const groups = useMemo(() => {
        const today = startOfDay(new Date());
        const buckets = { overdue: [], today: [], week: [], later: [] };
        myTasks.forEach(task => {
            if (!task.due_date) return buckets.later.push(task);
            const diff = Math.round((startOfDay(new Date(task.due_date)) - today) / 86400000);
            if (diff < 0) buckets.overdue.push(task);
            else if (diff === 0) buckets.today.push(task);
            else if (diff <= 7) buckets.week.push(task);
            else buckets.later.push(task);
        });
        const byDate = (a, b) => new Date(a.due_date || 0) - new Date(b.due_date || 0);
        Object.values(buckets).forEach(list => list.sort(byDate));
        return buckets;
    }, [myTasks]);

    const openTickets = useMemo(
        () => tickets.filter(t => !['RESOLVED', 'CLOSED'].includes(t.status)),
        [tickets]
    );
    const myTickets = useMemo(() => {
        const mine = openTickets.filter(t => t.assigned_to === user?.id);
        return mine.length ? mine : openTickets;
    }, [openTickets, user]);

    const activeProjects = useMemo(() => {
        const score = (p) => (p.task_stats?.in_progress || 0) * 2 + (p.is_starred ? 3 : 0);
        return [...projects]
            .filter(p => p.status !== 'COMPLETED')
            .sort((a, b) => score(b) - score(a))
            .slice(0, 6);
    }, [projects]);

    const overdueCount = groups.overdue.length;
    const dueTodayCount = groups.today.length;
    const inProgressCount = myTasks.filter(t => t.status === 'IN_PROGRESS').length;

    const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';
    const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

    return (
        <div className="page">
            <Breadcrumbs items={[{ label: 'Home' }]} />
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                <div>
                    <p className="eyebrow mb-1">{today}</p>
                    <h1 className="page-title">
                        {greeting}{user?.username ? `, ${user.username}` : ''}
                    </h1>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={() => setShowLayout(true)} className="btn btn-secondary">
                        <SlidersHorizontal size={14} />
                        <span className="hidden sm:inline">Layout</span>
                    </button>
                    <Link to="/projects" className="btn btn-primary">
                        <Plus size={14} />
                        New project
                    </Link>
                </div>
            </header>

            {/* At a glance — a single line of real counts, not a row of cards */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pb-5 mb-6 border-b border-[#E3E6EB]">
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#CF4E42]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{overdueCount}</strong> overdue
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E8B33A]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{dueTodayCount}</strong> due today
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3B54D6]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{inProgressCount}</strong> in progress
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#9AA2B1]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{activeProjects.length}</strong> active projects
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D08A2C]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{openTickets.length}</strong> open tickets
                </span>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6">
                <div className="space-y-6 min-w-0">
                    {sections.tasks && (
                        <section className="panel">
                            <div className="panel-header">
                                <h2 className="panel-title">Assigned to you</h2>
                                <Link to="/my-tasks" className="text-[12px] text-[#697180] hover:text-[#3B54D6] flex items-center gap-1">
                                    View all <ArrowRight size={12} />
                                </Link>
                            </div>
                            {loading ? (
                                <div className="p-4 space-y-2">
                                    {[0, 1, 2, 3].map(i => <div key={i} className="h-8 skeleton" />)}
                                </div>
                            ) : myTasks.length === 0 ? (
                                <div className="empty-state">
                                    <CheckCircle2 size={22} className="text-[#2F9E63] mb-2" />
                                    <p className="text-[13px] font-medium text-[#1B1F27]">Nothing open is assigned to you</p>
                                    <p className="meta mt-0.5">Pick something up from a project board when you have capacity.</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-transparent">
                                    <TaskGroup title="Overdue" list={groups.overdue} tone="text-[#B43E34]" projectsById={projectById} />
                                    <TaskGroup title="Today" list={groups.today} tone="text-[#8A6218]" projectsById={projectById} />
                                    <TaskGroup title="Next 7 days" list={groups.week} tone="text-[#697180]" projectsById={projectById} />
                                    <TaskGroup title="Later" list={groups.later.slice(0, 8)} tone="text-[#697180]" projectsById={projectById} />
                                </div>
                            )}
                        </section>
                    )}

                    {sections.tickets && (
                        <section className="panel">
                            <div className="panel-header">
                                <h2 className="panel-title">Support queue</h2>
                                <Link to="/tickets" className="text-[12px] text-[#697180] hover:text-[#3B54D6] flex items-center gap-1">
                                    All tickets <ArrowRight size={12} />
                                </Link>
                            </div>
                            {loading ? (
                                <div className="p-4 space-y-2">{[0, 1, 2].map(i => <div key={i} className="h-8 skeleton" />)}</div>
                            ) : myTickets.length === 0 ? (
                                <div className="empty-state">
                                    <Inbox size={20} className="text-[#C9CFD9] mb-2" />
                                    <p className="text-[13px] text-[#697180]">No open tickets right now.</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-[#E3E6EB]">
                                    {myTickets.slice(0, 5).map(ticket => {
                                        const sla = ticket.sla_status;
                                        const atRisk = sla === 'BREACHED' || sla === 'AT_RISK' || sla === 'OVERDUE';
                                        return (
                                            <Link
                                                key={ticket.id}
                                                to={`/tickets/${ticket.id}`}
                                                className="flex items-center gap-3 h-10 px-4 hover:bg-[#F6F7F9] transition-colors"
                                            >
                                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${atRisk ? 'bg-[#CF4E42]' : 'bg-[#9AA2B1]'}`} />
                                                <span className="text-[11px] text-[#697180] tabular w-20 shrink-0">
                                                    {ticket.ticket_number || `#${ticket.id}`}
                                                </span>
                                                <span className="text-[13px] text-[#1B1F27] truncate flex-1">{ticket.title}</span>
                                                <span className="hidden sm:inline badge bg-[#EEF0F4] text-[#4B5563] shrink-0">
                                                    {(ticket.status || '').replace(/_/g, ' ').toLowerCase()}
                                                </span>
                                                {atRisk && (
                                                    <span className="badge bg-[#FBEAE7] text-[#9E3523] shrink-0">
                                                        <AlertCircle size={10} /> SLA
                                                    </span>
                                                )}
                                            </Link>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    )}

                    {sections.activity && (
                        <section className="panel">
                            <div className="panel-header">
                                <h2 className="panel-title">Recent activity</h2>
                            </div>
                            {activity.length === 0 ? (
                                <div className="empty-state">
                                    <p className="text-[13px] text-[#697180]">Workspace changes will appear here.</p>
                                </div>
                            ) : (
                                <ul className="divide-y divide-[#E3E6EB]">
                                    {activity.slice(0, 6).map(log => (
                                        <li key={log.id} className="flex items-start gap-3 px-4 py-2.5">
                                            <span className="w-6 h-6 rounded-full bg-[#F6F7F9] border border-[#E3E6EB] text-[10px] font-semibold text-[#4B5563] flex items-center justify-center shrink-0">
                                                {(log.user_details?.username || 'S')[0].toUpperCase()}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-[12.5px] text-[#4B5563] leading-snug">
                                                    <span className="font-medium text-[#1B1F27]">{log.user_details?.username || 'System'}</span>
                                                    {' '}{actionLabel(log.action)}
                                                    {log.details?.title && <span className="text-[#1B1F27]"> · {log.details.title}</span>}
                                                </p>
                                                <span className="text-[11px] text-[#697180]">
                                                    {log.timestamp ? new Date(log.timestamp).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                                                </span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    )}
                </div>

                <aside className="space-y-4 min-w-0">
                    {sections.projects && (
                        <section className="panel">
                            <div className="panel-header">
                                <h2 className="panel-title">Active projects</h2>
                                <Link to="/projects" className="text-[12px] text-[#697180] hover:text-[#3B54D6]">View all</Link>
                            </div>
                            {loading ? (
                                <div className="p-4 space-y-3">{[0, 1, 2].map(i => <div key={i} className="h-9 skeleton" />)}</div>
                            ) : activeProjects.length === 0 ? (
                                <div className="empty-state">
                                    <p className="text-[13px] text-[#697180]">No active projects yet.</p>
                                    <Link to="/projects" className="mt-2 text-[12.5px] font-medium text-[#3B54D6]">Create the first one</Link>
                                </div>
                            ) : (
                                <div className="divide-y divide-[#E3E6EB]">
                                    {activeProjects.map(project => {
                                        const stats = project.task_stats || {};
                                        const pct = Math.round(stats.percentage || 0);
                                        const risk = project.health_status === 'AT_RISK' ? 'bg-[#D08A2C]'
                                            : project.health_status === 'OFF_TRACK' ? 'bg-[#CF4E42]' : 'bg-[#2F9E63]';
                                        return (
                                            <Link key={project.id} to={`/projects/${project.id}`}
                                                className="block px-4 py-2.5 hover:bg-[#F6F7F9] transition-colors">
                                                <div className="flex items-center gap-2 mb-1.5">
                                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${risk}`} />
                                                    <span className="text-[12.5px] font-medium text-[#1B1F27] truncate flex-1">
                                                        {project.name}
                                                    </span>
                                                    <span className="text-[11px] text-[#697180] tabular shrink-0">{pct}%</span>
                                                </div>
                                                <div className="progress-track">
                                                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                                                </div>
                                                <div className="flex items-center justify-between mt-1.5">
                                                    <span className="text-[11px] text-[#697180] tabular">
                                                        {stats.done || 0}/{stats.total || 0} tasks
                                                    </span>
                                                    <span className="flex -space-x-1">
                                                        {(project.members_details || []).slice(0, 3).map((m, i) => (
                                                            <span key={i}
                                                                className="w-4 h-4 rounded-full bg-[#EEF0F4] border border-white text-[8px] font-semibold text-[#4B5563] flex items-center justify-center"
                                                                title={m.username}>
                                                                {m.username?.[0]?.toUpperCase()}
                                                            </span>
                                                        ))}
                                                    </span>
                                                </div>
                                            </Link>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    )}

                    {sections.reminders && <RemindersCard />}

                    {sections.timetracking && (
                        <section className="panel p-4">
                            <div className="flex items-center gap-2 mb-3">
                                <Timer size={14} className="text-[#697180]" />
                                <h3 className="panel-title">Time tracking</h3>
                            </div>
                            <TimerWidget />
                        </section>
                    )}

                    <div className="flex items-center gap-2 px-1 text-[11.5px] text-[#697180]">
                        <CalendarClock size={13} />
                        <span>Deadlines are based on each task's due date.</span>
                    </div>
                </aside>
            </div>

            {showLayout && (
                <div className="fixed inset-0 z-50 bg-[#14181D]/40 flex items-center justify-center p-4" onClick={() => setShowLayout(false)}>
                    <div className="trello-modal w-full max-w-sm" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-5 h-12 border-b border-[#E3E6EB]">
                            <h3 className="text-[14px] font-semibold">Home layout</h3>
                            <button onClick={() => setShowLayout(false)} className="p-1 rounded hover:bg-[#F6F7F9] text-[#697180]">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-3">
                            {[
                                { key: 'tasks', label: 'Assigned to you', desc: 'Open tasks grouped by due date' },
                                { key: 'tickets', label: 'Support queue', desc: 'Tickets that need a response' },
                                { key: 'projects', label: 'Active projects', desc: 'Progress on the projects you work in' },
                                { key: 'activity', label: 'Recent activity', desc: 'What changed in the workspace' },
                                { key: 'timetracking', label: 'Time tracking', desc: 'Running timer and today\'s entries' },
                                { key: 'reminders', label: 'Reminders', desc: 'Tasks and tickets due within 24 hours' },
                            ].map(item => (
                                <label key={item.key}
                                    className="flex items-start gap-2.5 p-2.5 rounded hover:bg-[#F6F7F9] cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={!!sections[item.key]}
                                        onChange={() => toggleSection(item.key)}
                                        className="mt-0.5 w-3.5 h-3.5 rounded border-[#D5D9E0] text-[#3B54D6] focus:ring-[#3B54D6]"
                                    />
                                    <span>
                                        <span className="block text-[12.5px] font-medium text-[#1B1F27]">{item.label}</span>
                                        <span className="block text-[11.5px] text-[#697180]">{item.desc}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                        <div className="flex items-center justify-between px-5 h-12 border-t border-[#E3E6EB]">
                            <button onClick={resetSections} className="text-[12px] text-[#697180] hover:text-[#1B1F27] flex items-center gap-1">
                                <RotateCcw size={12} /> Reset
                            </button>
                            <button onClick={() => setShowLayout(false)} className="btn btn-primary">Done</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Dashboard;
