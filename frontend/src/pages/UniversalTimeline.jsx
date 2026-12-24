import { useState, useEffect, useMemo } from 'react';
import {
    Activity,
    Sparkles,
    CheckCircle2,
    FileText,
    MessageSquare,
    Briefcase,
    RefreshCw
} from 'lucide-react';
import api from '../services/api';
import { Skeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import Breadcrumbs from '../components/Breadcrumbs';

const FILTERS = [
    { id: 'ALL', label: 'All activity' },
    { id: 'TASKS', label: 'Tasks' },
    { id: 'TICKETS', label: 'Tickets' },
    { id: 'PROJECTS', label: 'Projects' }
];

const eventKind = (model) => {
    const value = (model || '').toLowerCase();
    if (value.includes('ticket')) return { label: 'Ticket', icon: MessageSquare, tone: '#D08A2C' };
    if (value.includes('task')) return { label: 'Task', icon: CheckCircle2, tone: '#3B54D6' };
    if (value.includes('project') || value.includes('sprint')) return { label: 'Project', icon: Briefcase, tone: '#2F9E63' };
    return { label: model || 'System', icon: FileText, tone: '#9AA2B1' };
};

const humanAction = (action) => {
    const [verb, ...rest] = (action || '').split('_');
    const past = {
        create: 'created',
        update: 'updated',
        delete: 'deleted',
        assign: 'assigned',
        move: 'moved',
        login: 'signed in'
    }[verb] || verb;
    return [past, ...rest].join(' ').toLowerCase();
};

const formatValue = (value) => {
    if (value == null || value === '' || value === 'None') return 'empty';
    if (typeof value === 'object') return JSON.stringify(value);
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}[T ]/.test(text)) {
        const date = new Date(text);
        if (!Number.isNaN(date.getTime())) {
            return date.toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            });
        }
    }
    return text;
};

const detailValue = (value) => {
    let parsed = value;
    if (typeof value === 'string') {
        try {
            parsed = JSON.parse(value);
        } catch {
            return value;
        }
    }
    if (parsed && typeof parsed === 'object' && 'new' in parsed) {
        return `${formatValue(parsed.old)} → ${formatValue(parsed.new)}`;
    }
    return formatValue(parsed);
};

const dayLabel = (iso) => {
    const date = new Date(iso);
    const today = new Date();
    const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const eventDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diff = Math.round((midnight - eventDay) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return date.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
};

const UniversalTimeline = () => {
    const { showToast } = useToast();
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [generatingDigest, setGeneratingDigest] = useState(false);
    const [filterType, setFilterType] = useState('ALL');
    const [digest, setDigest] = useState(null);
    const [lastGenerated, setLastGenerated] = useState(null);

    const fetchTimeline = async (type = filterType) => {
        try {
            setLoading(true);
            const res = await api.get(`/activity/audit-logs/universal-timeline/?type=${type}`);
            setEvents(res.data.timeline || []);
            if (res.data.digest) setDigest(res.data.digest);
        } catch (error) {
            console.error('Failed to fetch universal timeline', error);
            showToast('Failed to load activity timeline', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleGenerateDigest = async () => {
        try {
            setGeneratingDigest(true);
            const res = await api.post(`/activity/audit-logs/universal-timeline/?type=${filterType}`, {});
            setDigest(res.data.digest);
            setLastGenerated(new Date().toLocaleTimeString());
            showToast('Daily digest generated', 'success');
        } catch (error) {
            console.error('Failed to generate digest', error);
            showToast('Failed to generate digest', 'error');
        } finally {
            setGeneratingDigest(false);
        }
    };

    useEffect(() => {
        fetchTimeline(filterType);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filterType]);

    const groups = useMemo(() => {
        const byDay = new Map();
        events.forEach((event) => {
            const key = dayLabel(event.timestamp);
            if (!byDay.has(key)) byDay.set(key, []);
            byDay.get(key).push(event);
        });
        return Array.from(byDay, ([label, items]) => ({ label, items }));
    }, [events]);

    return (
        <div className="min-h-screen bg-[#FBFBFC]">
            <div className="mx-auto max-w-5xl px-4 md:px-7 py-5 md:py-6 pb-24 md:pb-8">

                <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Activity' }]} />
                <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-6">
                    <div>
                        <p className="eyebrow mb-1">Workspace</p>
                        <h1 className="page-title">Activity</h1>
                        <p className="meta mt-1">
                            Every change recorded across projects, tasks and support tickets.
                        </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => fetchTimeline(filterType)}
                            disabled={loading}
                            className="btn btn-secondary btn-icon"
                            title="Refresh activity"
                            aria-label="Refresh activity"
                        >
                            {loading ? <Skeleton className="w-[15px] h-[15px] rounded-full" /> : <RefreshCw size={15} strokeWidth={1.9} />}
                        </button>
                        <button
                            type="button"
                            onClick={handleGenerateDigest}
                            disabled={generatingDigest}
                            className="btn btn-primary"
                        >
                            <Sparkles size={14} strokeWidth={1.9} />
                            {generatingDigest ? 'Writing digest…' : 'Generate digest'}
                        </button>
                    </div>
                </header>

                {digest && (
                    <section className="panel mb-6" aria-label="Daily digest">
                        <div className="panel-header">
                            <div className="flex items-center gap-2">
                                <span className="panel-title">Daily digest</span>
                                <span className="badge bg-[#EAEDFB] text-[#2E42B4]">AI summary</span>
                            </div>
                            {lastGenerated && <span className="meta">Generated {lastGenerated}</span>}
                        </div>
                        <div className="px-4 py-3">
                            <p className="text-[13px] leading-relaxed text-[#4B5563] whitespace-pre-wrap">
                                {digest}
                            </p>
                        </div>
                    </section>
                )}

                <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                        {FILTERS.map((filter) => (
                            <button
                                key={filter.id}
                                type="button"
                                onClick={() => setFilterType(filter.id)}
                                data-active={filterType === filter.id}
                                className="chip"
                            >
                                {filter.label}
                            </button>
                        ))}
                    </div>
                    <span className="meta hidden sm:block tabular shrink-0">
                        {events.length} {events.length === 1 ? 'event' : 'events'}
                    </span>
                </div>

                <div className="panel">
                    {loading ? (
                        <div className="p-4 space-y-3">
                            {[1, 2, 3, 4, 5].map((row) => (
                                <div key={row} className="flex items-center gap-3">
                                    <div className="skeleton h-3 w-14" />
                                    <div className="skeleton h-4 flex-1 max-w-md" />
                                </div>
                            ))}
                        </div>
                    ) : events.length === 0 ? (
                        <div className="empty-state">
                            <Activity size={22} strokeWidth={1.6} className="text-[#C9CFD9] mb-3" />
                            <h2 className="text-[14px] font-semibold text-[#1B1F27]">Nothing recorded yet</h2>
                            <p className="meta mt-1 max-w-xs">
                                Creating or updating a task, project or ticket is written here automatically.
                            </p>
                        </div>
                    ) : (
                        <div>
                            {groups.map((group, groupIndex) => (
                                <section key={group.label}>
                                    <div className={`flex items-center gap-2 px-4 py-2 bg-[#FBFBFC] ${groupIndex > 0 ? 'border-t border-[#E3E6EB]' : ''}`}>
                                        <span className="eyebrow">{group.label}</span>
                                        <span className="meta tabular">
                                            {group.items.length} {group.items.length === 1 ? 'event' : 'events'}
                                        </span>
                                    </div>
                                    <ul>
                                        {group.items.map((event) => {
                                            const kind = eventKind(event.content_type_model);
                                            const Icon = kind.icon;
                                            const time = new Date(event.timestamp).toLocaleTimeString(undefined, {
                                                hour: '2-digit',
                                                minute: '2-digit',
                                                hour12: false
                                            });
                                            const hasDetails = event.details && Object.keys(event.details).length > 0;

                                            return (
                                                <li
                                                    key={event.id}
                                                    className="flex gap-3 px-4 py-2.5 border-t border-[#EDEFF3] first:border-t-0 hover:bg-[#FBFBFC] transition-colors"
                                                >
                                                    <span className="meta tabular w-[46px] shrink-0 pt-0.5 whitespace-nowrap">{time}</span>

                                                    <span
                                                        className="mt-1 w-1.5 h-1.5 rounded-full shrink-0"
                                                        style={{ backgroundColor: kind.tone }}
                                                        aria-hidden="true"
                                                    />

                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                                                            <span className="text-[13px] font-medium text-[#1B1F27]">
                                                                {event.user_details?.username || 'System'}
                                                            </span>
                                                            <span className="text-[13px] text-[#4B5563]">
                                                                {humanAction(event.action)}
                                                            </span>
                                                            <span className="inline-flex items-center gap-1 text-[11px] text-[#697180]">
                                                                <Icon size={11} strokeWidth={2} />
                                                                {kind.label}
                                                            </span>
                                                        </div>

                                                        {hasDetails && (
                                                            <dl className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                                                                {Object.entries(event.details).map(([key, value]) => (
                                                                    <div key={key} className="flex gap-1 text-[11.5px] min-w-0">
                                                                        <dt className="text-[#697180]">{key.replace(/_/g, ' ')}</dt>
                                                                        <dd className="text-[#697180] truncate max-w-[260px]">
                                                                            {detailValue(value)}
                                                                        </dd>
                                                                    </div>
                                                                ))}
                                                            </dl>
                                                        )}
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default UniversalTimeline;
