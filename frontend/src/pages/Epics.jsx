import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
    Layers, Plus, ChevronRight, ChevronDown, Circle, CheckCircle2,
    AlertTriangle, Clock, Tag, Users, Calendar, BarChart2, X, Search
} from 'lucide-react';
import api from '../services/api';
import { SkeletonList } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import Breadcrumbs from '../components/Breadcrumbs';

const STATUS_COLORS = {
    TODO:        { bg: 'bg-slate-100',   text: 'text-slate-600',   label: 'To Do'       },
    IN_PROGRESS: { bg: 'bg-blue-100',    text: 'text-blue-700',    label: 'In Progress' },
    IN_REVIEW:   { bg: 'bg-amber-100',   text: 'text-amber-700',   label: 'In Review'   },
    DONE:        { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Done'        },
    BLOCKED:     { bg: 'bg-red-100',     text: 'text-red-700',     label: 'Blocked'     },
};

const PRIORITY_COLORS = {
    LOW:      'text-slate-500',
    MEDIUM:   'text-blue-500',
    HIGH:     'text-amber-500',
    CRITICAL: 'text-red-600',
    URGENT:   'text-red-700 font-bold',
};

const EpicRow = ({ epic, allTasks }) => {
    const [expanded, setExpanded] = useState(false);
    const childTasks = allTasks.filter(t => t.parent_task === epic.id && t.issue_type !== 'EPIC');
    const done = childTasks.filter(t => t.status === 'DONE').length;
    const pct = childTasks.length ? Math.round((done / childTasks.length) * 100) : 0;
    const st = STATUS_COLORS[epic.status] || STATUS_COLORS.TODO;

    return (
        <>
            <tr className="border-b border-slate-100 hover:bg-slate-50 transition-colors group">
                {/* Expand + name */}
                <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setExpanded(e => !e)}
                            className="text-slate-500 hover:text-slate-700 transition-colors shrink-0"
                        >
                            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                        <div className="w-3 h-3 rounded-sm bg-[#6B5285] shrink-0 flex items-center justify-center">
                            <Layers size={8} className="text-white" />
                        </div>
                        <Link
                            to={`/projects/${epic.project}`}
                            className="font-semibold text-[#1B1F27] hover:text-[#3B54D6] hover:underline text-sm truncate max-w-xs"
                        >
                            {epic.title}
                        </Link>
                    </div>
                </td>

                {/* Project */}
                <td className="py-3 px-4 text-xs text-slate-500 truncate max-w-[140px]">
                    {epic.project_name || `Project #${epic.project}`}
                </td>

                {/* Status */}
                <td className="py-3 px-4">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${st.bg} ${st.text}`}>
                        {st.label}
                    </span>
                </td>

                {/* Priority */}
                <td className="py-3 px-4">
                    <span className={`text-xs font-semibold ${PRIORITY_COLORS[epic.priority] || 'text-slate-500'}`}>
                        {epic.priority}
                    </span>
                </td>

                {/* Progress */}
                <td className="py-3 px-4 min-w-[120px]">
                    <div className="flex items-center gap-2">
                        <div className="flex-1 bg-slate-200 rounded-full h-1.5 overflow-hidden">
                            <div
                                className="h-full bg-[#6B5285] rounded-full transition-all"
                                style={{ width: `${pct}%` }}
                            />
                        </div>
                        <span className="text-[11px] text-slate-500 shrink-0">{done}/{childTasks.length}</span>
                    </div>
                </td>

                {/* Assignee */}
                <td className="py-3 px-4 text-xs text-slate-500">
                    {epic.assigned_to_details?.username || <span className="text-slate-300">—</span>}
                </td>

                {/* Due */}
                <td className="py-3 px-4 text-xs text-slate-500">
                    {epic.due_date
                        ? <span className={new Date(epic.due_date) < new Date() && epic.status !== 'DONE' ? 'text-red-500 font-semibold' : ''}>
                            {new Date(epic.due_date).toLocaleDateString()}
                          </span>
                        : <span className="text-slate-300">No due date</span>
                    }
                </td>
            </tr>

            {/* Child tasks */}
            {expanded && childTasks.map(task => {
                const tst = STATUS_COLORS[task.status] || STATUS_COLORS.TODO;
                return (
                    <tr key={task.id} className="border-b border-slate-50 bg-slate-50/50 hover:bg-slate-100/50 transition-colors">
                        <td className="py-2 px-4 pl-12">
                            <div className="flex items-center gap-2">
                                <div className={`w-2 h-2 rounded-full ${task.status === 'DONE' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                                <span className="text-xs text-[#1B1F27] truncate max-w-xs">{task.title}</span>
                            </div>
                        </td>
                        <td className="py-2 px-4" />
                        <td className="py-2 px-4">
                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${tst.bg} ${tst.text}`}>
                                {tst.label}
                            </span>
                        </td>
                        <td className="py-2 px-4">
                            <span className={`text-[11px] font-semibold ${PRIORITY_COLORS[task.priority] || 'text-slate-500'}`}>
                                {task.priority}
                            </span>
                        </td>
                        <td className="py-2 px-4" />
                        <td className="py-2 px-4 text-[11px] text-slate-500">{task.assigned_to_details?.username || '—'}</td>
                        <td className="py-2 px-4 text-[11px] text-slate-500">{task.due_date ? new Date(task.due_date).toLocaleDateString() : '—'}</td>
                    </tr>
                );
            })}
        </>
    );
};

const Epics = () => {
    const { showToast } = useToast();
    const [epics, setEpics] = useState([]);
    const [allTasks, setAllTasks] = useState([]);
    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [filterProject, setFilterProject] = useState('');
    const [filterStatus, setFilterStatus] = useState('');
    const [showCreate, setShowCreate] = useState(false);
    const [newEpic, setNewEpic] = useState({ title: '', project: '', priority: 'MEDIUM', due_date: '', description: '' });
    const [creating, setCreating] = useState(false);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [taskRes, projRes] = await Promise.all([
                api.get('/projects/tasks/'),
                api.get('/projects/projects/'),
            ]);
            const tasks = taskRes.data;
            setAllTasks(tasks);
            setEpics(tasks.filter(t => t.issue_type === 'EPIC'));
            setProjects(projRes.data.filter(p => !p.is_template && !p.is_archived));
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchData(); }, []);

    const handleCreate = async (e) => {
        e.preventDefault();
        if (!newEpic.project || !newEpic.title.trim()) return;
        setCreating(true);
        try {
            await api.post('/projects/tasks/', {
                ...newEpic,
                issue_type: 'EPIC',
                status: 'TODO',
            });
            showToast('Epic created!', 'success');
            setShowCreate(false);
            setNewEpic({ title: '', project: '', priority: 'MEDIUM', due_date: '', description: '' });
            fetchData();
        } catch (e) {
            showToast('Failed to create epic.', 'error');
        } finally {
            setCreating(false);
        }
    };

    const filtered = epics.filter(e =>
        (!search || e.title.toLowerCase().includes(search.toLowerCase())) &&
        (!filterProject || String(e.project) === filterProject) &&
        (!filterStatus || e.status === filterStatus)
    );

    // stats
    const total = filtered.length;
    const done = filtered.filter(e => e.status === 'DONE').length;
    const inProgress = filtered.filter(e => e.status === 'IN_PROGRESS').length;
    const blocked = filtered.filter(e => e.status === 'BLOCKED').length;

    return (
        <div className="min-h-screen bg-[#FBFBFC] p-4 md:p-6 pb-24">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Epics' }]} />
            {/* Header */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <div className="w-7 h-7 rounded-lg bg-[#6B5285] flex items-center justify-center">
                            <Layers size={15} className="text-white" />
                        </div>
                        <h1 className="text-[16px] font-semibold text-[#1B1F27]">Epics Board</h1>
                    </div>
                    <p className="text-sm text-[#697180]">Track large features and initiatives across all your projects</p>
                </div>
                <button
                    onClick={() => setShowCreate(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-[#6B5285] hover:bg-[#7a4e8e] text-white rounded-lg text-sm font-bold transition-colors shadow-sm"
                >
                    <Plus size={16} /> Create Epic
                </button>
            </header>

            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                {[
                    { label: 'Total Epics', value: total, icon: <Layers size={18} className="text-[#6B5285]" />, color: 'bg-purple-50' },
                    { label: 'In Progress', value: inProgress, icon: <Clock size={18} className="text-blue-500" />, color: 'bg-blue-50' },
                    { label: 'Completed', value: done, icon: <CheckCircle2 size={18} className="text-emerald-600" />, color: 'bg-emerald-50' },
                    { label: 'Blocked', value: blocked, icon: <AlertTriangle size={18} className="text-red-500" />, color: 'bg-red-50' },
                ].map(stat => (
                    <div key={stat.label} className={`${stat.color} border border-slate-200 rounded-lg p-4 flex items-center gap-3`}>
                        <div className="p-2 bg-white rounded-lg shadow-sm">{stat.icon}</div>
                        <div>
                            <p className="text-[20px] font-semibold text-[#1B1F27]">{stat.value}</p>
                            <p className="text-xs text-slate-500">{stat.label}</p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3 mb-5">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                        type="text"
                        placeholder="Search epics..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#6B5285] bg-white"
                    />
                </div>
                <select
                    value={filterProject}
                    onChange={e => setFilterProject(e.target.value)}
                    className="border border-slate-200 rounded-lg text-sm px-3 py-2 bg-white focus:outline-none focus:border-[#6B5285]"
                >
                    <option value="">All Projects</option>
                    {projects.map(p => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
                </select>
                <select
                    value={filterStatus}
                    onChange={e => setFilterStatus(e.target.value)}
                    className="border border-slate-200 rounded-lg text-sm px-3 py-2 bg-white focus:outline-none focus:border-[#6B5285]"
                >
                    <option value="">All Statuses</option>
                    {Object.entries(STATUS_COLORS).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                    ))}
                </select>
            </div>

            {/* Table */}
            <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
                {loading ? (
                    <div className="p-12 text-center text-slate-500">
                        <Layers size={32} className="mx-auto mb-3 text-slate-200 animate-pulse" />
                        <div className="p-4"><SkeletonList items={4} /></div>
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="p-12 text-center text-slate-500">
                        <Layers size={32} className="mx-auto mb-3 text-slate-200" />
                        <p className="font-medium text-slate-600">No epics found</p>
                        <p className="text-sm mt-1">Create your first epic to track large features across projects.</p>
                        <button
                            onClick={() => setShowCreate(true)}
                            className="mt-4 px-4 py-2 bg-[#6B5285] text-white rounded-lg text-sm font-bold hover:bg-[#7a4e8e] transition-colors"
                        >
                            <Plus size={14} className="inline mr-1" />Create Epic
                        </button>
                    </div>
                ) : (
                    <table className="w-full text-left">
                        <thead>
                            <tr className="bg-[#F6F7F9] border-b border-slate-200">
                                <th className="py-2.5 px-4 text-xs font-bold text-[#697180] uppercase tracking-wider">Epic</th>
                                <th className="py-2.5 px-4 text-xs font-bold text-[#697180] uppercase tracking-wider">Project</th>
                                <th className="py-2.5 px-4 text-xs font-bold text-[#697180] uppercase tracking-wider">Status</th>
                                <th className="py-2.5 px-4 text-xs font-bold text-[#697180] uppercase tracking-wider">Priority</th>
                                <th className="py-2.5 px-4 text-xs font-bold text-[#697180] uppercase tracking-wider">Progress</th>
                                <th className="py-2.5 px-4 text-xs font-bold text-[#697180] uppercase tracking-wider">Assignee</th>
                                <th className="py-2.5 px-4 text-xs font-bold text-[#697180] uppercase tracking-wider">Due Date</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map(epic => (
                                <EpicRow key={epic.id} epic={epic} allTasks={allTasks} />
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Create Epic Modal */}
            {showCreate && (
                <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setShowCreate(false)}>
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-[#FBFBFC] rounded-t-xl">
                            <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded bg-[#6B5285] flex items-center justify-center">
                                    <Layers size={12} className="text-white" />
                                </div>
                                <h3 className="font-bold text-[#1B1F27] text-sm">Create Epic</h3>
                            </div>
                            <button onClick={() => setShowCreate(false)} className="p-1 hover:bg-slate-100 rounded text-slate-500">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={handleCreate} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Epic Title *</label>
                                <input
                                    type="text"
                                    required
                                    autoFocus
                                    value={newEpic.title}
                                    onChange={e => setNewEpic({ ...newEpic, title: e.target.value })}
                                    placeholder="e.g. User Authentication Overhaul"
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:border-[#6B5285] outline-none"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Project *</label>
                                    <select
                                        required
                                        value={newEpic.project}
                                        onChange={e => setNewEpic({ ...newEpic, project: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:border-[#6B5285] outline-none bg-white"
                                    >
                                        <option value="">Select project...</option>
                                        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Priority</label>
                                    <select
                                        value={newEpic.priority}
                                        onChange={e => setNewEpic({ ...newEpic, priority: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:border-[#6B5285] outline-none bg-white"
                                    >
                                        <option value="LOW">Low</option>
                                        <option value="MEDIUM">Medium</option>
                                        <option value="HIGH">High</option>
                                        <option value="CRITICAL">Critical</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Due Date</label>
                                <input
                                    type="date"
                                    value={newEpic.due_date}
                                    onChange={e => setNewEpic({ ...newEpic, due_date: e.target.value })}
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:border-[#6B5285] outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                <textarea
                                    value={newEpic.description}
                                    onChange={e => setNewEpic({ ...newEpic, description: e.target.value })}
                                    placeholder="Describe what this epic covers..."
                                    rows={3}
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:border-[#6B5285] outline-none resize-none"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-sm font-bold hover:bg-slate-50">Cancel</button>
                                <button type="submit" disabled={creating} className="px-4 py-2 bg-[#6B5285] hover:bg-[#7a4e8e] text-white rounded-lg text-sm font-bold disabled:opacity-50 transition-colors">
                                    {creating ? 'Creating...' : 'Create Epic'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Epics;
