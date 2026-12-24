import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Search, X, Briefcase, User, Layers, ArrowRight, Loader,
    MessageSquare, BookOpen, Clock, Tag, Bookmark, Trash2,
    SlidersHorizontal, Plus
} from 'lucide-react';
import api from '../services/api';
import { Skeleton } from './Skeleton';

const CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'projects', label: 'Projects', icon: Layers },
    { id: 'tasks', label: 'Tasks', icon: Briefcase },
    { id: 'tickets', label: 'Tickets', icon: MessageSquare },
    { id: 'knowledge', label: 'Wiki & Docs', icon: BookOpen },
    { id: 'users', label: 'Team', icon: User },
];

const OPERATOR_LABELS = {
    contains: 'contains',
    not_contains: 'does not contain',
    equals: 'is',
    not_equals: 'is not',
    starts_with: 'starts with',
    is_empty: 'is empty',
    is_not_empty: 'is not empty',
    gt: 'is more than',
    gte: 'is at least',
    lt: 'is less than',
    lte: 'is at most',
    before: 'is before',
    after: 'is after',
    on: 'is on',
    overdue: 'is overdue',
};

const NO_VALUE_OPS = ['is_empty', 'is_not_empty', 'overdue'];

const KIND_OPERATORS = {
    text: ['contains', 'not_contains', 'equals', 'not_equals', 'starts_with', 'is_empty', 'is_not_empty'],
    enum: ['equals', 'not_equals', 'is_empty', 'is_not_empty'],
    number: ['equals', 'not_equals', 'gt', 'gte', 'lt', 'lte', 'is_empty', 'is_not_empty'],
    date: ['before', 'after', 'on', 'is_empty', 'is_not_empty'],
};

const TASK_FIELDS = [
    { value: 'title', label: 'Title', kind: 'text' },
    { value: 'key', label: 'Key', kind: 'text' },
    { value: 'description', label: 'Description', kind: 'text' },
    {
        value: 'status', label: 'Status', kind: 'enum',
        options: [['TODO', 'To Do'], ['IN_PROGRESS', 'In Progress'], ['REVIEW', 'Review'], ['DONE', 'Done']],
    },
    {
        value: 'priority', label: 'Priority', kind: 'enum',
        options: [['LOW', 'Low'], ['MEDIUM', 'Medium'], ['HIGH', 'High'], ['CRITICAL', 'Critical']],
    },
    {
        value: 'issue_type', label: 'Type', kind: 'enum',
        options: [['EPIC', 'Epic'], ['STORY', 'User Story'], ['TASK', 'Task'], ['BUG', 'Bug'], ['FEATURE', 'Feature Request']],
    },
    {
        value: 'assigned_to', label: 'Assignee', kind: 'enum',
        options: [['me', 'Me'], ['unassigned', 'Unassigned']],
    },
    { value: 'due_date', label: 'Due date', kind: 'date', extraOps: ['overdue'] },
    { value: 'story_points', label: 'Story points', kind: 'number' },
    { value: 'estimated_hours', label: 'Estimated hours', kind: 'number' },
];

const PROJECT_FIELDS = [
    { value: 'name', label: 'Name', kind: 'text' },
    { value: 'key', label: 'Key', kind: 'text' },
    { value: 'description', label: 'Description', kind: 'text' },
    {
        value: 'status', label: 'Status', kind: 'enum',
        options: [['PLANNING', 'Planning'], ['ACTIVE', 'Active'], ['ON_HOLD', 'On Hold'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled']],
    },
    {
        value: 'health_status', label: 'Health', kind: 'enum',
        options: [['HEALTHY', 'Healthy'], ['AT_RISK', 'At Risk'], ['OFF_TRACK', 'Off Track']],
    },
    {
        value: 'visibility', label: 'Visibility', kind: 'enum',
        options: [['PRIVATE', 'Private'], ['TEAM_ONLY', 'Team Only'], ['PUBLIC', 'Public']],
    },
];

const TICKET_FIELDS = [
    { value: 'title', label: 'Title', kind: 'text' },
    { value: 'ticket_number', label: 'Ticket number', kind: 'text' },
    { value: 'description', label: 'Description', kind: 'text' },
    {
        value: 'status', label: 'Status', kind: 'enum',
        options: [['OPEN', 'Open'], ['IN_PROGRESS', 'In Progress'], ['RESOLVED', 'Resolved'], ['CLOSED', 'Closed']],
    },
    {
        value: 'priority', label: 'Priority', kind: 'enum',
        options: [['LOW', 'Low'], ['MEDIUM', 'Medium'], ['HIGH', 'High'], ['CRITICAL', 'Critical']],
    },
    {
        value: 'category', label: 'Category', kind: 'enum',
        options: [['BUG', 'Bug'], ['FEATURE', 'Feature Request'], ['IT_SUPPORT', 'IT Support']],
    },
];

const fieldsForCategory = (category) => {
    if (category === 'projects') return PROJECT_FIELDS;
    if (category === 'tickets') return TICKET_FIELDS;
    return TASK_FIELDS;
};

const operatorsForField = (field) => [
    ...(KIND_OPERATORS[field.kind] || []),
    ...(field.extraOps || []),
];

const activeConditionsOf = (conditions) => conditions
    .filter(c => NO_VALUE_OPS.includes(c.operator) || String(c.value ?? '').trim() !== '')
    .map(c => ({ field: c.field, operator: c.operator, value: c.value }));

const QUICK_PRIORITIES = [['LOW', 'Low'], ['MEDIUM', 'Medium'], ['HIGH', 'High'], ['CRITICAL', 'Critical']];

const quickTaskError = (error) => {
    const data = error?.response?.data;
    if (!data) return 'Could not create the task. Try again.';
    if (typeof data === 'string') return data;
    if (Array.isArray(data)) return data.join(' ');
    if (typeof data.detail === 'string') return data.detail;
    for (const key of ['title', 'project', 'priority', 'status', 'non_field_errors']) {
        const value = data[key];
        if (Array.isArray(value)) return value.join(' ');
        if (typeof value === 'string') return value;
    }
    return 'Could not create the task. Try again.';
};

const QuickTaskForm = ({ initialTitle, onCancel, onCreated }) => {
    const [projects, setProjects] = useState([]);
    const [form, setForm] = useState({ title: initialTitle, project: '', priority: 'MEDIUM' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let active = true;
        api.get('/projects/projects/')
            .then(res => {
                if (!active) return;
                const list = Array.isArray(res.data) ? res.data : (res.data?.results || []);
                const writable = list.filter(project => (
                    !project.is_template
                    && !project.is_archived
                    && ['ADMIN', 'MANAGER', 'MEMBER'].includes(project.my_role)
                ));
                setProjects(writable);
                if (writable[0]) setForm(prev => ({ ...prev, project: String(writable[0].id) }));
            })
            .catch(() => { if (active) setProjects([]); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, []);

    const update = (patch) => {
        setError('');
        setForm(prev => ({ ...prev, ...patch }));
    };

    const submit = async (e) => {
        e.preventDefault();
        const title = form.title.trim();
        if (!title || !form.project) return;
        setSaving(true);
        setError('');
        try {
            const res = await api.post('/projects/tasks/', {
                project: Number(form.project),
                title,
                priority: form.priority,
                status: 'TODO',
            });
            onCreated(form.project, res.data.id);
        } catch (err) {
            setError(quickTaskError(err));
        } finally {
            setSaving(false);
        }
    };

    const fieldClass = 'w-full h-9 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white';
    const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-[#697180] mb-1';

    return (
        <div className="p-1 space-y-3">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-[13px] font-semibold text-[#1B1F27]">Quick create task</h3>
                    <p className="text-[11.5px] text-[#697180]">Add a task without leaving the command palette.</p>
                </div>
                <button
                    type="button"
                    onClick={onCancel}
                    className="p-1 rounded text-[#697180] hover:text-[#1B1F27] hover:bg-[#F6F7F9]"
                    aria-label="Close quick create"
                >
                    <X size={14} />
                </button>
            </div>
            {loading ? (
                <p className="text-[12.5px] text-[#697180]">Loading projects...</p>
            ) : projects.length === 0 ? (
                <p className="text-[12.5px] text-[#697180]">
                    You need a project where you can create tasks.
                </p>
            ) : (
                <form onSubmit={submit} className="space-y-3">
                    <div>
                        <label htmlFor="quick-task-title" className={labelClass}>Task title *</label>
                        <input
                            id="quick-task-title"
                            type="text"
                            required
                            autoFocus
                            maxLength={255}
                            value={form.title}
                            onChange={(e) => update({ title: e.target.value })}
                            placeholder="What needs to be done?"
                            className={`${fieldClass} px-2.5`}
                        />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="quick-task-project" className={labelClass}>Project *</label>
                            <select
                                id="quick-task-project"
                                required
                                value={form.project}
                                onChange={(e) => update({ project: e.target.value })}
                                className={`${fieldClass} px-2`}
                            >
                                <option value="">Select project...</option>
                                {projects.map(project => (
                                    <option key={project.id} value={String(project.id)}>{project.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="quick-task-priority" className={labelClass}>Priority</label>
                            <select
                                id="quick-task-priority"
                                value={form.priority}
                                onChange={(e) => update({ priority: e.target.value })}
                                className={`${fieldClass} px-2`}
                            >
                                {QUICK_PRIORITIES.map(([value, label]) => (
                                    <option key={value} value={value}>{label}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    {error && <p className="text-[12px] text-rose-700">{error}</p>}
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={onCancel}
                            className="h-8 px-3 rounded border border-[#E3E6EB] text-[12px] font-semibold text-[#4B5563] hover:bg-[#F6F7F9]"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={saving || !form.title.trim() || !form.project}
                            className="h-8 px-3 rounded bg-[#3B54D6] hover:bg-[#3248b8] text-white text-[12px] font-semibold disabled:opacity-50"
                        >
                            {saving ? 'Creating...' : 'Create task'}
                        </button>
                    </div>
                </form>
            )}
        </div>
    );
};

const GlobalSearch = ({ onClose }) => {
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('all');
    const [results, setResults] = useState([]);
    const [recentSearches, setRecentSearches] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem('kimz_recent_searches') || '[]');
        } catch {
            return [];
        }
    });
    const [recentItems, setRecentItems] = useState([]);
    const [savedSearches, setSavedSearches] = useState([]);
    const [loading, setLoading] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [showFilters, setShowFilters] = useState(false);
    const [matchMode, setMatchMode] = useState('all');
    const [conditions, setConditions] = useState([]);
    const [quickOpen, setQuickOpen] = useState(false);
    const navigate = useNavigate();
    const inputRef = useRef(null);

    const supportsFilters = ['all', 'tasks', 'projects', 'tickets'].includes(category);
    const filterFields = fieldsForCategory(category);
    const activeConditions = activeConditionsOf(conditions);

    // Saved search views and recent items belong to the server.
    useEffect(() => {
        api.get('/knowledge/saved-views/', { params: { view_type: 'search' } })
            .then(res => setSavedSearches(Array.isArray(res.data) ? res.data : (res.data?.results || [])))
            .catch(() => setSavedSearches([]));
        api.get('/activity/recent/')
            .then(res => setRecentItems(Array.isArray(res.data) ? res.data : []))
            .catch(() => setRecentItems([]));
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => inputRef.current?.focus(), 40);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        const text = query.trim();
        const active = activeConditionsOf(conditions);
        if (quickOpen || (text.length < 2 && active.length === 0)) {
            setResults([]);
            setLoading(false);
            return undefined;
        }
        let cancelled = false;
        const fetchResults = async () => {
            setLoading(true);
            try {
                const params = { q: text, type: category };
                if (active.length > 0) {
                    params.conditions = JSON.stringify(active);
                    params.match = matchMode;
                }
                const res = await api.get('/search/search/', { params });
                if (!cancelled) {
                    setResults(res.data || []);
                    setActiveIndex(0);
                }
            } catch (err) {
                console.error('Search query failed:', err);
                if (!cancelled) setResults([]);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        const timer = setTimeout(fetchResults, 250);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [query, category, conditions, matchMode, quickOpen]);

    const saveRecentSearch = (text) => {
        try {
            const updated = [text, ...recentSearches.filter(s => s !== text)].slice(0, 6);
            setRecentSearches(updated);
            localStorage.setItem('kimz_recent_searches', JSON.stringify(updated));
        } catch { /* storage may be unavailable in private mode */ }
    };

    const handleSaveSearch = async () => {
        if (query.trim().length < 2 && activeConditions.length === 0) return;
        try {
            const filters = { q: query.trim(), type: category };
            if (activeConditions.length > 0) {
                filters.conditions = activeConditions;
                filters.match = matchMode;
            }
            const res = await api.post('/knowledge/saved-views/', {
                name: query.trim() || `Filtered ${category}`,
                view_type: 'search',
                filters,
            });
            setSavedSearches(prev => [res.data, ...prev]);
        } catch (e) { console.error('Failed to save search', e); }
    };

    const applySavedSearch = (saved) => {
        const filters = saved.filters || {};
        setCategory(filters.type || 'all');
        setQuery(filters.q || '');
        setConditions(Array.isArray(filters.conditions) ? filters.conditions : []);
        setMatchMode(filters.match === 'any' ? 'any' : 'all');
        if (Array.isArray(filters.conditions) && filters.conditions.length > 0) setShowFilters(true);
    };

    const handleDeleteSavedSearch = async (id, e) => {
        e.stopPropagation();
        try {
            await api.delete(`/knowledge/saved-views/${id}/`);
            setSavedSearches(prev => prev.filter(s => s.id !== id));
        } catch (err) { console.error(err); }
    };

    const handleClearRecentItems = async () => {
        try {
            await api.delete('/activity/recent/clear/');
            setRecentItems([]);
        } catch (err) { console.error(err); }
    };

    const selectCategory = (next) => {
        setCategory(next);
        setConditions([]);
        if (!['all', 'tasks', 'projects', 'tickets'].includes(next)) setShowFilters(false);
    };

    const makeCondition = () => {
        const field = filterFields[0];
        const operator = operatorsForField(field)[0];
        return { field: field.value, operator, value: '' };
    };

    const addCondition = () => {
        setConditions(prev => [...prev, makeCondition()]);
        setShowFilters(true);
    };

    const updateCondition = (index, patch) => {
        setConditions(prev => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
    };

    const updateConditionField = (index, fieldValue) => {
        const field = filterFields.find(f => f.value === fieldValue) || filterFields[0];
        updateCondition(index, {
            field: field.value,
            operator: operatorsForField(field)[0],
            value: '',
        });
    };

    const removeCondition = (index) => {
        setConditions(prev => prev.filter((_, i) => i !== index));
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Escape' && quickOpen) {
            e.preventDefault();
            setQuickOpen(false);
            return;
        }
        if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'SELECT' || e.target?.tagName === 'TEXTAREA') {
            if (e.key === 'Escape') onClose();
            return;
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex(prev => (prev + 1) % (results.length || 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex(prev => (prev - 1 + results.length) % (results.length || 1));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (results[activeIndex]) {
                handleSelect(results[activeIndex]);
            }
        } else if (e.key === 'Escape') {
            onClose();
        }
    };

    const handleSelect = (item) => {
        if (query.trim()) saveRecentSearch(query.trim());
        onClose();
        if (item.url) {
            navigate(item.url);
        }
    };

    const getTypeIcon = (type) => {
        switch (type) {
            case 'PROJECT': return <Layers size={16} className="text-blue-600" />;
            case 'TASK': return <Briefcase size={16} className="text-indigo-600" />;
            case 'TICKET': return <MessageSquare size={16} className="text-amber-600" />;
            case 'USER': return <User size={16} className="text-emerald-600" />;
            case 'DOCUMENT':
            case 'WIKI': return <BookOpen size={16} className="text-purple-600" />;
            default: return <Tag size={16} className="text-slate-500" />;
        }
    };

    const showResultArea = query.trim().length >= 2 || activeConditions.length > 0;

    return (
        <div
            className="fixed inset-0 z-[120] flex items-start justify-center pt-[12vh] p-4 animate-fade-in"
            onKeyDown={handleKeyDown}
        >
            {/* Backdrop */}
            <div className="fixed inset-0 bg-[#14181D]/45" onClick={onClose}></div>

            {/* Modal Dialog */}
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Search workspace"
                className="relative w-full max-w-xl bg-white rounded-lg shadow-[0_24px_48px_-12px_rgba(20,24,29,0.28)] border border-[#E3E6EB] overflow-hidden flex flex-col max-h-[76vh] animate-scale-in"
            >
                {/* Search Bar */}
                <div className="flex items-center px-3.5 h-12 border-b border-[#E3E6EB] gap-2.5">
                    <Search className="text-[#697180] shrink-0" size={16} />
                    <input
                        ref={inputRef}
                        type="text"
                        aria-label="Search projects, tasks, tickets, docs and people"
                        placeholder="Search projects, tasks, tickets, docs and people"
                        className="flex-1 text-[#1B1F27] placeholder-[#697180] outline-none text-[14px] bg-transparent"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                    {loading && <Skeleton className="w-[15px] h-[15px] rounded-full shrink-0" />}
                    {supportsFilters && (
                        <button
                            type="button"
                            onClick={() => setShowFilters(v => !v)}
                            aria-label="Filter builder"
                            aria-expanded={showFilters}
                            title="Filter builder"
                            className={`relative flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium transition-colors ${
                                showFilters || activeConditions.length > 0
                                    ? 'bg-[#EAEDFB] text-[#3B54D6]'
                                    : 'text-[#697180] hover:text-[#1B1F27] hover:bg-[#F6F7F9]'
                            }`}
                        >
                            <SlidersHorizontal size={13} />
                            {activeConditions.length > 0 && (
                                <span className="tabular">{activeConditions.length}</span>
                            )}
                        </button>
                    )}
                    {showResultArea && (
                        <button
                            type="button"
                            onClick={handleSaveSearch}
                            aria-label="Save this search"
                            title="Save this search"
                            className="p-1 text-[#697180] hover:text-[#1B1F27] rounded hover:bg-[#F6F7F9] transition-colors"
                        >
                            <Bookmark size={14} />
                        </button>
                    )}
                    {query && (
                        <button
                            type="button"
                            onClick={() => setQuery('')}
                            aria-label="Clear search text"
                            className="p-1 text-[#697180] hover:text-[#4B5563] rounded hover:bg-[#F6F7F9] transition-colors"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                {/* Category Filter Chips */}
                <div className="flex items-center gap-1 px-3 h-10 bg-[#FBFBFC] border-b border-[#E3E6EB] overflow-x-auto scrollbar-hide">
                    {CATEGORIES.map((cat) => (
                        <button
                            key={cat.id}
                            onClick={() => selectCategory(cat.id)}
                            className={`chip shrink-0 border-transparent ${category === cat.id ? '!bg-[#1B1F27] !text-white' : 'bg-transparent'}`}
                        >
                            {cat.label}
                        </button>
                    ))}
                </div>

                {/* Multi-condition filter builder */}
                {showFilters && supportsFilters && (
                    <div className="px-3 py-2.5 border-b border-[#E3E6EB] bg-[#FBFBFC] space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 text-[11px] text-[#697180]">
                                <span>Match</span>
                                <select
                                    value={matchMode}
                                    onChange={(e) => setMatchMode(e.target.value)}
                                    className="h-7 px-1.5 border border-[#E3E6EB] rounded bg-white text-[11.5px] text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                >
                                    <option value="all">all conditions</option>
                                    <option value="any">any condition</option>
                                </select>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <button
                                    onClick={addCondition}
                                    className="inline-flex items-center gap-1 px-2 h-7 rounded border border-[#E3E6EB] bg-white text-[11.5px] font-medium text-[#4B5563] hover:border-[#3B54D6] hover:text-[#3B54D6]"
                                >
                                    <Plus size={12} /> Add condition
                                </button>
                                {conditions.length > 0 && (
                                    <button
                                        onClick={() => setConditions([])}
                                        className="text-[11px] text-[#697180] hover:text-[#4B5563] px-1"
                                    >
                                        Clear
                                    </button>
                                )}
                            </div>
                        </div>
                        {conditions.length === 0 ? (
                            <p className="text-[11.5px] text-[#697180]">
                                Add a condition to filter {category === 'projects' ? 'projects' : category === 'tickets' ? 'tickets' : 'tasks'} with or without a search word.
                            </p>
                        ) : conditions.map((condition, index) => {
                            const field = filterFields.find(f => f.value === condition.field) || filterFields[0];
                            const operators = operatorsForField(field);
                            const needsValue = !NO_VALUE_OPS.includes(condition.operator);
                            return (
                                <div key={index} className="flex items-center gap-1.5">
                                    <select
                                        value={condition.field}
                                        onChange={(e) => updateConditionField(index, e.target.value)}
                                        className="h-7 px-1.5 border border-[#E3E6EB] rounded bg-white text-[11.5px] text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                    >
                                        {filterFields.map(f => (
                                            <option key={f.value} value={f.value}>{f.label}</option>
                                        ))}
                                    </select>
                                    <select
                                        value={condition.operator}
                                        onChange={(e) => updateCondition(index, { operator: e.target.value })}
                                        className="h-7 px-1.5 border border-[#E3E6EB] rounded bg-white text-[11.5px] text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                    >
                                        {operators.map(op => (
                                            <option key={op} value={op}>{OPERATOR_LABELS[op] || op}</option>
                                        ))}
                                    </select>
                                    {needsValue && (field.options ? (
                                        <select
                                            value={condition.value}
                                            onChange={(e) => updateCondition(index, { value: e.target.value })}
                                            className="h-7 flex-1 min-w-0 px-1.5 border border-[#E3E6EB] rounded bg-white text-[11.5px] text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                        >
                                            <option value="">Select value...</option>
                                            {field.options.map(([value, label]) => (
                                                <option key={value} value={value}>{label}</option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
                                            value={condition.value}
                                            onChange={(e) => updateCondition(index, { value: e.target.value })}
                                            placeholder="Value"
                                            className="h-7 flex-1 min-w-0 px-1.5 border border-[#E3E6EB] rounded bg-white text-[11.5px] text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                        />
                                    ))}
                                    <button
                                        type="button"
                                        onClick={() => removeCondition(index)}
                                        aria-label="Remove condition"
                                        title="Remove condition"
                                        className="p-1 text-[#697180] hover:text-[#C0442E] rounded hover:bg-white"
                                    >
                                        <X size={12} />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* Content Area */}
                <div className="overflow-y-auto p-2 bg-white flex-1 min-h-[220px]">
                    {quickOpen ? (
                        <QuickTaskForm
                            initialTitle={query.trim()}
                            onCancel={() => setQuickOpen(false)}
                            onCreated={(projectId, taskId) => {
                                onClose();
                                navigate(`/projects/${projectId}/tasks/${taskId}`);
                            }}
                        />
                    ) : (
                        <>
                    <button
                        onClick={() => setQuickOpen(true)}
                        className="w-full flex items-center gap-2 px-2.5 py-2 mb-2 rounded border border-dashed border-[#D5D9E0] hover:border-[#3B54D6] hover:bg-[#F6F7F9] text-left transition-colors"
                    >
                        <span className="w-6 h-6 rounded bg-[#EAEDFB] text-[#3B54D6] flex items-center justify-center shrink-0">
                            <Plus size={14} />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[12.5px] font-medium text-[#1B1F27]">Quick create task</span>
                            <span className="block text-[11px] text-[#697180] truncate">
                                {query.trim() ? `Use “${query.trim()}” as the task title` : 'Create a task without leaving the palette'}
                            </span>
                        </span>
                    </button>
                    {/* Empty Query: Recent Items, Saved & Recent Searches */}
                    {!showResultArea && (
                        <div className="p-2 space-y-4">
                            {recentItems.length > 0 && (
                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                            Recent items
                                        </span>
                                        <button
                                            onClick={handleClearRecentItems}
                                            className="text-[11px] text-slate-500 hover:text-slate-600"
                                        >
                                            Clear
                                        </button>
                                    </div>
                                    <div className="space-y-0.5">
                                        {recentItems.map((item) => (
                                            <button
                                                key={`${item.item_type}-${item.object_id}`}
                                                onClick={() => handleSelect(item)}
                                                className="w-full flex items-center gap-2.5 px-2 h-9 text-left rounded hover:bg-[#F6F7F9] text-[#4B5563] transition-colors"
                                            >
                                                <div className="w-6 h-6 bg-white border border-[#E3E6EB] rounded flex items-center justify-center shrink-0">
                                                    {getTypeIcon(item.item_type)}
                                                </div>
                                                <span className="text-[12.5px] text-[#1B1F27] truncate flex-1">{item.title}</span>
                                                <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#697180]">
                                                    {item.item_type}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {savedSearches.length > 0 && (
                                <div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block mb-2">
                                        Saved Searches
                                    </span>
                                    <div className="flex flex-wrap gap-2">
                                        {savedSearches.map((s) => (
                                            <button
                                                key={s.id}
                                                onClick={() => applySavedSearch(s)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-lg transition"
                                            >
                                                <Bookmark size={12} />
                                                <span>{s.name}</span>
                                                <Trash2
                                                    size={11}
                                                    className="ml-1 text-indigo-400 hover:text-rose-600"
                                                    onClick={(e) => handleDeleteSavedSearch(s.id, e)}
                                                />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {recentSearches.length > 0 ? (
                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                            Recent Searches
                                        </span>
                                        <button
                                            onClick={() => {
                                                localStorage.removeItem('kimz_recent_searches');
                                                setRecentSearches([]);
                                            }}
                                            className="text-[11px] text-slate-500 hover:text-slate-600"
                                        >
                                            Clear
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {recentSearches.map((term, i) => (
                                            <button
                                                key={i}
                                                onClick={() => setQuery(term)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium rounded-lg transition"
                                            >
                                                <Clock size={12} className="text-slate-500" />
                                                <span>{term}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ) : recentItems.length === 0 && savedSearches.length === 0 && (
                                <div className="text-center py-10">
                                    <Search className="w-5 h-5 mx-auto text-[#C9CFD9] mb-2" />
                                    <p className="text-[12.5px] text-[#697180]">
                                        Type at least two characters to search the workspace.
                                    </p>
                                    <p className="text-[11.5px] text-[#697180] mt-1">
                                        Or open the filter builder to search without a word.
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Results Found */}
                    {showResultArea && results.length > 0 && (
                        <div className="space-y-1">
                            {results.map((item, index) => (
                                <button
                                    key={`${item.type}-${item.id}-${index}`}
                                    onMouseEnter={() => setActiveIndex(index)}
                                    onClick={() => handleSelect(item)}
                                    className={`w-full flex items-center gap-2.5 px-2.5 h-11 text-left rounded transition-colors ${
                                        activeIndex === index
                                            ? 'bg-[#F6F7F9] text-[#1B1F27]'
                                            : 'hover:bg-[#F6F7F9] text-[#4B5563]'
                                    }`}
                                >
                                    <div className="w-6 h-6 bg-white border border-[#E3E6EB] rounded flex items-center justify-center shrink-0">
                                        {getTypeIcon(item.type)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between gap-2">
                                            <h4 className="text-[13px] font-medium truncate text-[#1B1F27]">
                                                {item.title}
                                            </h4>
                                            <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#697180]">
                                                {item.type}
                                            </span>
                                        </div>
                                        {item.preview && (
                                            <p className="text-[11.5px] text-[#697180] truncate">
                                                {item.preview}
                                            </p>
                                        )}
                                    </div>
                                    {activeIndex === index && (
                                        <ArrowRight size={14} className="text-[#697180] shrink-0" />
                                    )}
                                </button>
                            ))}
                        </div>
                    )}

                    {/* No Results */}
                    {showResultArea && results.length === 0 && !loading && (
                        <div className="text-center py-12">
                            <p className="text-[12.5px] text-[#4B5563]">
                                {query.trim().length >= 2 ? `No results for “${query}”` : 'No results for these filters'}
                            </p>
                            <p className="text-[11.5px] text-[#697180] mt-0.5">Try another category or a shorter term.</p>
                        </div>
                    )}
                        </>
                    )}
                </div>

                {/* Footer with Keyboard Hints */}
                <div className="px-3.5 h-9 bg-[#FBFBFC] border-t border-[#E3E6EB] flex items-center justify-between text-[11px] text-[#697180]">
                    <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1"><kbd className="kbd">↑↓</kbd> Navigate</span>
                        <span className="flex items-center gap-1"><kbd className="kbd">↵</kbd> Open</span>
                        <span className="flex items-center gap-1"><kbd className="kbd">esc</kbd> Close</span>
                    </div>
                    <span className="hidden sm:inline">Searches projects, tasks, tickets, docs, people</span>
                </div>
            </div>
        </div>
    );
};

export default GlobalSearch;
