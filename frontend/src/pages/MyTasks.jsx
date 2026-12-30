import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertCircle, CheckCircle2, CheckSquare, ChevronRight, Circle,
    RefreshCw, Search, X
} from 'lucide-react';
import api from '../services/api';
import Breadcrumbs from '../components/Breadcrumbs';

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

const PRIORITY_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

const FILTERS = [
    { id: 'open', label: 'Open' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'today', label: 'Today' },
    { id: 'week', label: 'Next 7 days' },
    { id: 'done', label: 'Completed' },
    { id: 'all', label: 'All' },
];

const startOfDay = (value) => {
    const copy = new Date(value);
    copy.setHours(0, 0, 0, 0);
    return copy;
};

const unwrapList = (response) => {
    const data = response?.data;
    return Array.isArray(data) ? data : (data?.results || []);
};

const dueLabel = (dateStr, done) => {
    if (!dateStr) return { text: 'No due date', tone: 'text-[#697180]' };
    const due = startOfDay(dateStr);
    const today = startOfDay(new Date());
    const diff = Math.round((due - today) / 86400000);
    if (done) {
        return {
            text: due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
            tone: 'text-[#697180]',
        };
    }
    if (diff < 0) return { text: `${Math.abs(diff)}d overdue`, tone: 'text-[#B43E34]' };
    if (diff === 0) return { text: 'Today', tone: 'text-[#8A6218]' };
    if (diff === 1) return { text: 'Tomorrow', tone: 'text-[#697180]' };
    if (diff <= 7) return { text: `${diff}d`, tone: 'text-[#697180]' };
    return {
        text: due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        tone: 'text-[#697180]',
    };
};

const TaskRow = ({ row }) => {
    const { task, project, done } = row;
    const due = dueLabel(task.due_date, done);
    const statusStyle = STATUS_STYLE[task.status_category] || STATUS_STYLE.TODO;
    const statusText = String(task.status || 'TODO').replace(/_/g, ' ').toLowerCase();

    return (
        <Link
            to={project ? `/projects/${project.id}/tasks/${task.id}` : '/projects'}
            className="group flex items-center gap-3 px-4 py-2.5 hover:bg-[#F6F7F9] transition-colors"
        >
            <span className="shrink-0" title={done ? 'Completed' : 'Open'}>
                {done
                    ? <CheckCircle2 size={15} className="text-[#2F9E63]" />
                    : <Circle size={15} className="text-[#C9CFD9]" />}
            </span>

            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                    {task.key && (
                        <span className="text-[11px] text-[#697180] tabular shrink-0">{task.key}</span>
                    )}
                    <span className={`text-[13px] truncate group-hover:text-[#3B54D6] transition-colors ${
                        done ? 'line-through text-[#697180]' : 'text-[#1B1F27]'
                    }`}>
                        {task.title}
                    </span>
                    {task.is_blocked && (
                        <span
                            className="px-1.5 py-0.5 rounded bg-[#FBEAE7] text-[#9E3523] border border-[#FFBDAD] text-[10px] font-bold uppercase shrink-0"
                            title="This task waits for another task"
                        >
                            Blocked
                        </span>
                    )}
                    {task.dependents_details?.length > 0 && (
                        <span
                            className="px-1.5 py-0.5 rounded bg-[#FFF4E5] text-[#8A6218] border border-[#F0D8A8] text-[10px] font-bold uppercase shrink-0"
                            title="Other tasks wait for this task"
                        >
                            Blocks {task.dependents_details.length}
                        </span>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                    <span className="text-[11px] text-[#697180] truncate">
                        {project?.name || 'Project unavailable'}
                    </span>
                    {task.issue_type && task.issue_type !== 'TASK' && (
                        <span className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#697180]">
                            {task.issue_type.toLowerCase()}
                        </span>
                    )}
                </div>
            </div>

            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-[#697180] shrink-0">
                <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_DOT[task.priority] || PRIORITY_DOT.MEDIUM}`} />
                {(task.priority || 'MEDIUM').toLowerCase()}
            </span>
            <span className={`hidden md:inline-flex badge shrink-0 ${statusStyle}`}>
                {statusText}
            </span>
            <span className={`hidden lg:inline-block text-[11.5px] tabular shrink-0 w-20 text-right ${due.tone}`}>
                {due.text}
            </span>
            <ChevronRight size={14} className="text-[#C9CFD9] group-hover:text-[#697180] shrink-0" />
        </Link>
    );
};

const MyTasks = () => {
    const [tasks, setTasks] = useState([]);
    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [reloadToken, setReloadToken] = useState(0);
    const [activeFilter, setActiveFilter] = useState('open');
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [priorityFilter, setPriorityFilter] = useState('');

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');

        Promise.allSettled([
            api.get('/projects/tasks/my-tasks/'),
            api.get('/projects/projects/'),
        ]).then(([tasksRes, projectsRes]) => {
            if (!active) return;
            if (tasksRes.status === 'fulfilled') {
                setTasks(unwrapList(tasksRes.value));
            } else {
                setTasks([]);
                setError('Could not load your tasks. Check your connection and try again.');
            }
            if (projectsRes.status === 'fulfilled') {
                setProjects(unwrapList(projectsRes.value));
            } else {
                setProjects([]);
            }
            setLoading(false);
        });

        return () => { active = false; };
    }, [reloadToken]);

    const projectById = useMemo(
        () => Object.fromEntries(projects.map(project => [project.id, project])),
        [projects],
    );

    const decorated = useMemo(() => {
        const today = startOfDay(new Date());
        return tasks.map(task => {
            const done = task.status_category === 'DONE';
            const due = task.due_date ? startOfDay(task.due_date) : null;
            const diff = due ? Math.round((due - today) / 86400000) : null;
            return { task, done, diff, project: projectById[task.project] };
        });
    }, [tasks, projectById]);

    const counts = useMemo(() => ({
        open: decorated.filter(row => !row.done).length,
        overdue: decorated.filter(row => !row.done && row.diff !== null && row.diff < 0).length,
        today: decorated.filter(row => !row.done && row.diff === 0).length,
        week: decorated.filter(row => !row.done && row.diff !== null && row.diff > 0 && row.diff <= 7).length,
        done: decorated.filter(row => row.done).length,
        all: decorated.length,
    }), [decorated]);

    const inProgressCount = decorated.filter(
        row => !row.done && row.task.status_category === 'IN_PROGRESS'
    ).length;

    const statusOptions = useMemo(
        () => Array.from(new Set(tasks.map(task => task.status).filter(Boolean))).sort(),
        [tasks],
    );

    const filtered = useMemo(() => {
        const query = search.trim().toLowerCase();
        const matchesFilter = (row) => {
            if (activeFilter === 'open') return !row.done;
            if (activeFilter === 'overdue') return !row.done && row.diff !== null && row.diff < 0;
            if (activeFilter === 'today') return !row.done && row.diff === 0;
            if (activeFilter === 'week') return !row.done && row.diff !== null && row.diff > 0 && row.diff <= 7;
            if (activeFilter === 'done') return row.done;
            return true;
        };

        return decorated
            .filter(row => {
                if (!matchesFilter(row)) return false;
                if (statusFilter && row.task.status !== statusFilter) return false;
                if (priorityFilter && row.task.priority !== priorityFilter) return false;
                if (query) {
                    const haystack = `${row.task.title || ''} ${row.task.key || ''} ${row.project?.name || ''}`.toLowerCase();
                    if (!haystack.includes(query)) return false;
                }
                return true;
            })
            .sort((a, b) => {
                const aDue = a.task.due_date ? new Date(a.task.due_date).getTime() : Number.POSITIVE_INFINITY;
                const bDue = b.task.due_date ? new Date(b.task.due_date).getTime() : Number.POSITIVE_INFINITY;
                if (aDue !== bDue) return aDue - bDue;
                const priorityDelta = (PRIORITY_ORDER[a.task.priority] ?? 9) - (PRIORITY_ORDER[b.task.priority] ?? 9);
                if (priorityDelta !== 0) return priorityDelta;
                return a.task.id - b.task.id;
            });
    }, [decorated, activeFilter, search, statusFilter, priorityFilter]);

    const groups = useMemo(() => {
        if (activeFilter === 'done') {
            return [{ key: 'done', title: 'Completed', tone: 'text-[#1F6B4A]', rows: filtered }]
                .filter(group => group.rows.length);
        }
        const buckets = { overdue: [], today: [], week: [], later: [], nodue: [], done: [] };
        filtered.forEach(row => {
            if (row.done) buckets.done.push(row);
            else if (row.diff === null) buckets.nodue.push(row);
            else if (row.diff < 0) buckets.overdue.push(row);
            else if (row.diff === 0) buckets.today.push(row);
            else if (row.diff <= 7) buckets.week.push(row);
            else buckets.later.push(row);
        });
        return [
            { key: 'overdue', title: 'Overdue', tone: 'text-[#B43E34]', rows: buckets.overdue },
            { key: 'today', title: 'Today', tone: 'text-[#8A6218]', rows: buckets.today },
            { key: 'week', title: 'Next 7 days', tone: 'text-[#3B54D6]', rows: buckets.week },
            { key: 'later', title: 'Later', tone: 'text-[#697180]', rows: buckets.later },
            { key: 'nodue', title: 'No due date', tone: 'text-[#697180]', rows: buckets.nodue },
            { key: 'done', title: 'Completed', tone: 'text-[#1F6B4A]', rows: buckets.done },
        ].filter(group => group.rows.length);
    }, [filtered, activeFilter]);

    const hasFilters = search.trim() || statusFilter || priorityFilter;

    const clearFilters = () => {
        setSearch('');
        setStatusFilter('');
        setPriorityFilter('');
    };

    return (
        <div className="page">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'My Tasks' }]} />
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                <div>
                    <p className="eyebrow mb-1">Your work</p>
                    <h1 className="page-title">My Tasks</h1>
                    <p className="meta mt-0.5">Tasks assigned to you in projects you can open.</p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setReloadToken(value => value + 1)}
                        disabled={loading}
                        className="btn btn-secondary"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                        Refresh
                    </button>
                    <Link to="/projects" className="btn btn-primary">Projects</Link>
                </div>
            </header>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pb-5 mb-6 border-b border-[#E3E6EB]">
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#CF4E42]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{counts.overdue}</strong> overdue
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E8B33A]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{counts.today}</strong> due today
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3B54D6]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{inProgressCount}</strong> in progress
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#9AA2B1]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{counts.open}</strong> open
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#697180]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2F9E63]" />
                    <strong className="font-semibold text-[#1B1F27] tabular">{counts.done}</strong> completed
                </span>
            </div>

            <section className="panel mb-4">
                <div className="p-3 border-b border-[#E3E6EB] flex flex-wrap items-center gap-2">
                    <div className="relative w-full sm:w-64">
                        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#697180]" />
                        <input
                            type="text"
                            placeholder="Search your tasks"
                            aria-label="Search your tasks"
                            className="field pl-8"
                            value={search}
                            onChange={event => setSearch(event.target.value)}
                        />
                    </div>
                    <select
                        aria-label="Filter by status"
                        value={statusFilter}
                        onChange={event => setStatusFilter(event.target.value)}
                        className="h-9 px-2.5 bg-white border border-[#D5D9E0] rounded text-[13px] text-[#1B1F27]"
                    >
                        <option value="">All statuses</option>
                        {statusOptions.map(status => (
                            <option key={status} value={status}>{status.replace(/_/g, ' ').toLowerCase()}</option>
                        ))}
                    </select>
                    <select
                        aria-label="Filter by priority"
                        value={priorityFilter}
                        onChange={event => setPriorityFilter(event.target.value)}
                        className="h-9 px-2.5 bg-white border border-[#D5D9E0] rounded text-[13px] text-[#1B1F27]"
                    >
                        <option value="">All priorities</option>
                        <option value="CRITICAL">Critical</option>
                        <option value="HIGH">High</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="LOW">Low</option>
                    </select>
                    {hasFilters && (
                        <button type="button" onClick={clearFilters} className="btn btn-ghost btn-sm">
                            <X size={13} /> Clear filters
                        </button>
                    )}
                    <span className="ml-auto text-[12px] text-[#697180] tabular">
                        {filtered.length} of {tasks.length} tasks
                    </span>
                </div>

                <div className="p-2 flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                    {FILTERS.map(filter => (
                        <button
                            key={filter.id}
                            type="button"
                            onClick={() => setActiveFilter(filter.id)}
                            className="chip shrink-0"
                            data-active={activeFilter === filter.id}
                        >
                            {filter.label}
                            <span className="tabular opacity-60">{counts[filter.id]}</span>
                        </button>
                    ))}
                </div>
            </section>

            {loading ? (
                <section className="panel p-4 space-y-3">
                    {[0, 1, 2, 3, 4].map(index => (
                        <div key={index} className="h-10 skeleton" />
                    ))}
                </section>
            ) : error ? (
                <section className="panel empty-state">
                    <AlertCircle size={24} className="text-[#B43E34] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">Tasks could not be loaded</p>
                    <p className="meta mt-1">{error}</p>
                    <button
                        type="button"
                        onClick={() => setReloadToken(value => value + 1)}
                        className="btn btn-secondary mt-4"
                    >
                        <RefreshCw size={13} /> Try again
                    </button>
                </section>
            ) : tasks.length === 0 ? (
                <section className="panel empty-state">
                    <CheckSquare size={24} className="text-[#C9CFD9] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">No tasks are assigned to you</p>
                    <p className="meta mt-1">Open a project board to assign work to yourself.</p>
                    <Link to="/projects" className="btn btn-secondary mt-4">View projects</Link>
                </section>
            ) : filtered.length === 0 ? (
                <section className="panel empty-state">
                    <Search size={22} className="text-[#C9CFD9] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">No tasks match these filters</p>
                    <p className="meta mt-1">Change the filter or search text to see more work.</p>
                    <button
                        type="button"
                        onClick={() => {
                            clearFilters();
                            setActiveFilter('all');
                        }}
                        className="btn btn-secondary mt-4"
                    >
                        Show all tasks
                    </button>
                </section>
            ) : (
                <section className="panel overflow-hidden">
                    {groups.map((group, index) => (
                        <div key={group.key} className={index > 0 ? 'border-t border-[#E3E6EB]' : ''}>
                            <div className="flex items-center gap-2 px-4 h-8 bg-[#FBFBFC] border-b border-[#E3E6EB]">
                                <span className={`text-[11px] font-semibold uppercase tracking-[0.06em] ${group.tone}`}>
                                    {group.title}
                                </span>
                                <span className="text-[11px] text-[#697180] tabular">{group.rows.length}</span>
                            </div>
                            <div className="divide-y divide-[#E3E6EB]">
                                {group.rows.map(row => (
                                    <TaskRow key={row.task.id} row={row} />
                                ))}
                            </div>
                        </div>
                    ))}
                </section>
            )}
        </div>
    );
};

export default MyTasks;
