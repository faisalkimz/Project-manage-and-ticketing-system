import { useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle, BookOpen, Briefcase, CalendarClock, CheckSquare, ClipboardList,
    FileText, Flag, Megaphone, MessageCircle, MessageSquare, RefreshCw,
    Rocket, RotateCcw, Target, Trash2,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../components/Toast';
import Breadcrumbs from '../components/Breadcrumbs';

const TYPES = [
    {
        key: 'projects',
        label: 'Projects',
        singular: 'Project',
        icon: Briefcase,
        listUrl: '/projects/projects/deleted/',
        restoreUrl: (item) => `/projects/projects/${item.id}/restore/`,
        title: (item) => item.name,
        detail: (item) => [item.key, item.description].filter(Boolean).join(' · '),
    },
    {
        key: 'tasks',
        label: 'Tasks',
        singular: 'Task',
        icon: CheckSquare,
        listUrl: '/projects/tasks/deleted/',
        restoreUrl: (item) => `/projects/tasks/${item.id}/restore/`,
        title: (item) => item.title,
        detail: (item) => [item.key, item.project_name].filter(Boolean).join(' · '),
    },
    {
        key: 'tickets',
        label: 'Tickets',
        singular: 'Ticket',
        icon: MessageSquare,
        listUrl: '/tickets/tickets/deleted/',
        restoreUrl: (item) => `/tickets/tickets/${item.id}/restore/`,
        title: (item) => item.title,
        detail: (item) => [
            item.ticket_number && `#${item.ticket_number}`,
            item.status,
            item.priority,
        ].filter(Boolean).join(' · '),
    },
    {
        key: 'documents',
        label: 'Documents',
        singular: 'Document',
        icon: FileText,
        listUrl: '/knowledge/documents/deleted/',
        restoreUrl: (item) => `/knowledge/documents/${item.id}/restore/`,
        title: (item) => item.title,
        detail: (item) => [item.category].filter(Boolean).join(' · '),
    },
    {
        key: 'wiki',
        label: 'Wiki pages',
        singular: 'Wiki page',
        icon: BookOpen,
        listUrl: '/knowledge/wiki/deleted/',
        restoreUrl: (item) => `/knowledge/wiki/${encodeURIComponent(item.slug)}/restore/`,
        title: (item) => item.title,
        detail: (item) => item.slug,
    },
    {
        key: 'comments',
        label: 'Comments',
        singular: 'Comment',
        icon: MessageCircle,
        listUrl: '/activity/comments/deleted/',
        restoreUrl: (item) => `/activity/comments/${item.id}/restore/`,
        title: (item) => item.text || '(empty comment)',
        detail: (item) => [item.content_type, item.is_internal && 'internal']
            .filter(Boolean).join(' · '),
    },
    {
        key: 'milestones',
        label: 'Milestones',
        singular: 'Milestone',
        icon: Flag,
        listUrl: '/projects/milestones/deleted/',
        restoreUrl: (item) => `/projects/milestones/${item.id}/restore/`,
        title: (item) => item.name,
        detail: (item) => [
            item.project_name,
            item.is_completed && 'completed',
        ].filter(Boolean).join(' · '),
    },
    {
        key: 'phases',
        label: 'Phases',
        singular: 'Phase',
        icon: Flag,
        listUrl: '/projects/phases/deleted/',
        restoreUrl: (item) => `/projects/phases/${item.id}/restore/`,
        title: (item) => item.name,
        detail: (item) => [item.project_name, item.status]
            .filter(Boolean).join(' · '),
    },
    {
        key: 'sprints',
        label: 'Sprints',
        singular: 'Sprint',
        icon: RefreshCw,
        listUrl: '/projects/sprints/deleted/',
        restoreUrl: (item) => `/projects/sprints/${item.id}/restore/`,
        title: (item) => item.name,
        detail: (item) => [item.project_name, item.status]
            .filter(Boolean).join(' · '),
    },
    {
        key: 'releases',
        label: 'Releases',
        singular: 'Release',
        icon: Rocket,
        listUrl: '/projects/releases/deleted/',
        restoreUrl: (item) => `/projects/releases/${item.id}/restore/`,
        title: (item) => item.name,
        detail: (item) => [item.version, item.project_name]
            .filter(Boolean).join(' · '),
    },
    {
        key: 'risks',
        label: 'Risks',
        singular: 'Risk',
        icon: AlertTriangle,
        listUrl: '/projects/risks/deleted/',
        restoreUrl: (item) => `/projects/risks/${item.id}/restore/`,
        title: (item) => item.title,
        detail: (item) => [item.project_name, item.status]
            .filter(Boolean).join(' · '),
    },
    {
        key: 'goals',
        label: 'Goals',
        singular: 'Goal',
        icon: Target,
        listUrl: '/projects/goals/deleted/',
        restoreUrl: (item) => `/projects/goals/${item.id}/restore/`,
        title: (item) => item.title,
        detail: (item) => [
            item.project_name,
            item.is_achieved && 'achieved',
        ].filter(Boolean).join(' · '),
    },
    {
        key: 'deliverables',
        label: 'Deliverables',
        singular: 'Deliverable',
        icon: ClipboardList,
        listUrl: '/projects/deliverables/deleted/',
        restoreUrl: (item) => `/projects/deliverables/${item.id}/restore/`,
        title: (item) => item.name,
        detail: (item) => [
            item.project_name,
            item.is_completed && 'completed',
        ].filter(Boolean).join(' · '),
    },
    {
        key: 'announcements',
        label: 'Announcements',
        singular: 'Announcement',
        icon: Megaphone,
        listUrl: '/collaboration/announcements/deleted/',
        restoreUrl: (item) => `/collaboration/announcements/${item.id}/restore/`,
        title: (item) => item.title,
        detail: (item) => item.project_name,
    },
    {
        key: 'meetings',
        label: 'Meeting notes',
        singular: 'Meeting note',
        icon: CalendarClock,
        listUrl: '/collaboration/meetings/deleted/',
        restoreUrl: (item) => `/collaboration/meetings/${item.id}/restore/`,
        title: (item) => item.title,
        detail: (item) => item.project_name,
    },
];

const EMPTY_ITEMS = Object.fromEntries(TYPES.map((type) => [type.key, []]));

const unwrap = (data) => {
    if (Array.isArray(data)) return data;
    return data?.results || [];
};

const formatDeletedAt = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

const deletedInfo = (item) => {
    const date = formatDeletedAt(item.deleted_at);
    if (!date) return '';
    return item.deleted_by_name
        ? `Deleted by ${item.deleted_by_name} on ${date}`
        : `Deleted on ${date}`;
};

const Trash = () => {
    const { showToast } = useToast();
    const [activeKey, setActiveKey] = useState('projects');
    const [items, setItems] = useState(EMPTY_ITEMS);
    const [errors, setErrors] = useState({});
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [restoring, setRestoring] = useState(null);

    const loadAll = async (isRefresh = false) => {
        if (isRefresh) setRefreshing(true);
        const results = await Promise.allSettled(
            TYPES.map((type) => api.get(type.listUrl)),
        );
        const nextItems = {};
        const nextErrors = {};
        results.forEach((result, index) => {
            const type = TYPES[index];
            if (result.status === 'fulfilled') {
                nextItems[type.key] = unwrap(result.value.data);
            } else {
                nextItems[type.key] = [];
                nextErrors[type.key] = result.reason?.response?.data?.error
                    || result.reason?.response?.data?.detail
                    || `Could not load deleted ${type.label.toLowerCase()}.`;
            }
        });
        setItems(nextItems);
        setErrors(nextErrors);
        setLoading(false);
        setRefreshing(false);
    };

    useEffect(() => {
        loadAll();
    }, []);

    const activeType = TYPES.find((type) => type.key === activeKey) || TYPES[0];
    const activeItems = items[activeKey] || [];
    const totalCount = useMemo(
        () => TYPES.reduce((sum, type) => sum + (items[type.key]?.length || 0), 0),
        [items],
    );

    const handleRestore = async (item) => {
        const rowKey = `${activeType.key}:${item.id}`;
        setRestoring(rowKey);
        try {
            await api.post(activeType.restoreUrl(item));
            setItems((prev) => ({
                ...prev,
                [activeType.key]: (prev[activeType.key] || []).filter(
                    (row) => row.id !== item.id,
                ),
            }));
            showToast(`${activeType.singular} restored`, 'success');
        } catch (error) {
            console.error('Failed to restore item', error);
            showToast(
                error.response?.data?.error
                || error.response?.data?.detail
                || `Could not restore this ${activeType.singular.toLowerCase()}.`,
                'error',
            );
        } finally {
            setRestoring(null);
        }
    };

    const ActiveIcon = activeType.icon;

    return (
        <div className="page">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Trash' }]} />
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
                <div>
                    <h1 className="page-title flex items-center gap-2">
                        <Trash2 size={18} className="text-[#697180]" />
                        Trash
                    </h1>
                    <p className="meta mt-0.5">
                        {loading
                            ? 'Loading deleted items...'
                            : `${totalCount} deleted item${totalCount === 1 ? '' : 's'} you can see`}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => loadAll(true)}
                    disabled={refreshing || loading}
                    className="btn btn-secondary"
                >
                    <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                    {refreshing ? 'Refreshing...' : 'Refresh'}
                </button>
            </header>

            <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E3E6EB] mb-4">
                {TYPES.map((type) => {
                    const Icon = type.icon;
                    const count = items[type.key]?.length || 0;
                    const active = type.key === activeKey;
                    return (
                        <button
                            key={type.key}
                            type="button"
                            onClick={() => setActiveKey(type.key)}
                            className={`flex items-center gap-1.5 px-3 h-9 text-[13px] font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                                active
                                    ? 'border-[#3B54D6] text-[#3B54D6]'
                                    : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                            }`}
                        >
                            <Icon size={14} />
                            {type.label}
                            {count > 0 && (
                                <span className={`ml-1 px-1.5 py-0.5 rounded text-[10px] tabular ${
                                    active
                                        ? 'bg-[#EDF0FB] text-[#3B54D6]'
                                        : 'bg-[#F0F2F5] text-[#697180]'
                                }`}>
                                    {count}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            <section className="panel overflow-hidden">
                <div className="panel-header">
                    <h2 className="panel-title flex items-center gap-2">
                        <ActiveIcon size={14} className="text-[#697180]" />
                        Deleted {activeType.label.toLowerCase()}
                    </h2>
                    <span className="meta">{activeItems.length} shown</span>
                </div>

                {loading ? (
                    <div className="p-4 space-y-2">
                        {[0, 1, 2].map((row) => (
                            <div key={row} className="skeleton h-12 w-full" />
                        ))}
                    </div>
                ) : errors[activeKey] ? (
                    <div className="empty-state">
                        <p className="text-[13px] font-medium text-[#B43E34]">
                            {errors[activeKey]}
                        </p>
                        <button
                            type="button"
                            onClick={() => loadAll(true)}
                            className="btn btn-secondary mt-3"
                        >
                            <RefreshCw size={14} /> Try again
                        </button>
                    </div>
                ) : activeItems.length === 0 ? (
                    <div className="empty-state">
                        <Trash2 size={22} className="text-[#C9CFD9] mb-2" />
                        <p className="text-[13px] font-medium text-[#1B1F27]">
                            No deleted {activeType.label.toLowerCase()}
                        </p>
                        <p className="meta mt-0.5">
                            Items you delete move here until you restore them.
                        </p>
                    </div>
                ) : (
                    <ul className="divide-y divide-[#E3E6EB]">
                        {activeItems.map((item) => {
                            const rowKey = `${activeType.key}:${item.id}`;
                            const busy = restoring === rowKey;
                            const detail = activeType.detail(item);
                            const deletedFor = deletedInfo(item);
                            const cannotRestore = item.can_restore === false;
                            return (
                                <li
                                    key={`${activeType.key}-${item.id}-${item.slug || ''}`}
                                    className="flex items-center gap-3 px-4 py-3 hover:bg-[#FBFBFC]"
                                >
                                    <span className="w-7 h-7 rounded bg-[#F6F7F9] border border-[#E3E6EB] flex items-center justify-center shrink-0">
                                        <ActiveIcon size={13} className="text-[#697180]" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[13px] font-medium text-[#1B1F27] truncate">
                                            {activeType.title(item) || '(untitled)'}
                                        </p>
                                        <p className="text-[11.5px] text-[#697180] truncate mt-0.5">
                                            {detail || 'No extra details'}
                                            {deletedFor && (
                                                <>
                                                    {detail ? ' · ' : ''}
                                                    {deletedFor}
                                                </>
                                            )}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleRestore(item)}
                                        disabled={busy || cannotRestore}
                                        title={cannotRestore
                                            ? 'You do not have permission to restore this item.'
                                            : undefined}
                                        className="btn btn-secondary shrink-0 disabled:opacity-50"
                                    >
                                        <RotateCcw size={13} />
                                        {busy
                                            ? 'Restoring...'
                                            : cannotRestore ? 'Cannot restore' : 'Restore'}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </div>
    );
};

export default Trash;
