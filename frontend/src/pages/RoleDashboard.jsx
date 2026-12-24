import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Activity, AlertTriangle, BarChart3, Briefcase, CheckCircle2, Users,
} from 'lucide-react';
import api from '../services/api';
import { Skeleton } from '../components/Skeleton';
import useAuthStore from '../store/authStore';
import Breadcrumbs from '../components/Breadcrumbs';

const MANAGER_ROLES = ['ADMIN', 'MANAGER', 'PROJECT_MANAGER'];

const HEALTH_META = {
    ON_TRACK: { label: 'On track', cls: 'bg-emerald-100 text-emerald-700' },
    AT_RISK: { label: 'At risk', cls: 'bg-amber-100 text-amber-700' },
    CRITICAL: { label: 'Critical', cls: 'bg-rose-100 text-rose-700' },
};

const PANEL_CLASS = 'bg-white border border-[#E3E6EB] rounded-lg p-5 shadow-sm';

const Panel = ({ title, children }) => (
    <section className={PANEL_CLASS}>
        <h2 className="text-sm font-semibold mb-4">{title}</h2>
        {children}
    </section>
);

const formatNumber = (value) => Number(value || 0).toLocaleString(undefined, {
    maximumFractionDigits: 0,
});

const formatLabel = (value) => String(value || '').replace(/_/g, ' ').toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const StatCard = ({ label, value, hint, icon: Icon }) => (
    <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#697180]">{label}</span>
            <Icon size={15} className="text-[#3B54D6] shrink-0" />
        </div>
        <p className="text-2xl font-semibold mt-2 tabular">{value}</p>
        {hint && <p className="text-[11px] text-[#697180] mt-1">{hint}</p>}
    </div>
);

const BarList = ({ rows, valueKey = 'value', labelKey = 'label', emptyText = 'No data yet.' }) => {
    if (!rows?.length) {
        return <p className="text-xs text-[#697180]">{emptyText}</p>;
    }
    const max = Math.max(...rows.map((row) => Number(row[valueKey]) || 0), 1);
    return (
        <div className="space-y-2.5">
            {rows.map((row) => {
                const value = Number(row[valueKey]) || 0;
                return (
                    <div key={String(row[labelKey])}>
                        <div className="flex justify-between text-xs mb-1">
                            <span className="font-medium truncate">{formatLabel(row[labelKey])}</span>
                            <span className="text-[#697180] tabular">{formatNumber(value)}</span>
                        </div>
                        <div className="h-2 rounded bg-[#EEF0F4] overflow-hidden">
                            <div
                                className="h-full rounded bg-[#3B54D6]"
                                style={{ width: `${Math.round((value / max) * 100)}%` }}
                            />
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

const WorkloadList = ({ rows }) => {
    if (!rows?.length) {
        return <p className="text-xs text-[#697180]">No assigned tasks in view.</p>;
    }
    const max = Math.max(...rows.map((row) => Number(row.open_tasks) || 0), 1);
    return (
        <div className="space-y-3">
            {rows.map((row) => {
                const open = Number(row.open_tasks) || 0;
                return (
                    <div key={`${row.assigned_to__id || 'none'}-${row.assigned_to__username || ''}`}>
                        <div className="flex justify-between text-xs mb-1">
                            <span className="font-medium truncate">{row.assigned_to__username || 'Unassigned'}</span>
                            <span className="text-[#697180] tabular">
                                {open} open · {row.total_tasks || 0} total
                            </span>
                        </div>
                        <div className="h-2 rounded bg-[#EEF0F4] overflow-hidden">
                            <div
                                className="h-full rounded bg-[#3B54D6]"
                                style={{ width: `${Math.round((open / max) * 100)}%` }}
                            />
                        </div>
                        <p className="text-[11px] text-[#697180] mt-1">
                            {row.total_points || 0} story points
                        </p>
                    </div>
                );
            })}
        </div>
    );
};

const ProjectHealthList = ({ rows, emptyText = 'No projects in view.' }) => {
    if (!rows?.length) {
        return <p className="text-xs text-[#697180]">{emptyText}</p>;
    }
    return (
        <div className="divide-y divide-[#EEF0F4]">
            {rows.map((row) => {
                const health = HEALTH_META[row.health] || HEALTH_META.ON_TRACK;
                return (
                    <Link
                        key={row.id}
                        to={`/projects/${row.id}`}
                        className="block py-3 first:pt-0 last:pb-0 hover:bg-[#F6F7F9] rounded px-1 -mx-1"
                    >
                        <div className="flex items-center justify-between gap-3">
                            <span className="font-medium text-sm truncate">{row.name}</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${health.cls}`}>
                                {health.label}
                            </span>
                        </div>
                        <div className="flex items-center gap-3 mt-2">
                            <div className="h-2 flex-1 rounded bg-[#EEF0F4] overflow-hidden">
                                <div
                                    className="h-full rounded bg-[#3B54D6]"
                                    style={{ width: `${row.progress || 0}%` }}
                                />
                            </div>
                            <span className="text-xs text-[#697180] tabular w-10 text-right">
                                {row.progress || 0}%
                            </span>
                        </div>
                        <p className="text-[11px] text-[#697180] mt-1">
                            {row.completed_tasks || 0}/{row.total_tasks || 0} tasks · {row.overdue_tasks || 0} overdue
                        </p>
                    </Link>
                );
            })}
        </div>
    );
};

const teamStats = (summary) => [
    {
        label: 'Open tasks', value: summary.open_tasks || 0,
        hint: `${summary.overdue_tasks || 0} overdue`, icon: CheckCircle2,
    },
    {
        label: 'Open tickets', value: summary.open_tickets || 0,
        hint: `${summary.sla_breached_tickets || 0} SLA breached`, icon: AlertTriangle,
    },
    {
        label: 'Active projects', value: summary.active_projects || 0,
        hint: `${summary.projects || 0} in view`, icon: Briefcase,
    },
    { label: 'Team members', value: summary.team_members || 0, icon: Users },
];

const executiveStats = (summary) => [
    {
        label: 'Projects', value: summary.total_projects || 0,
        hint: `${summary.active_projects || 0} active · ${summary.completed_projects || 0} completed`,
        icon: Briefcase,
    },
    {
        label: 'Projects at risk', value: summary.projects_at_risk || 0,
        hint: `${summary.overdue_tasks || 0} overdue tasks`, icon: AlertTriangle,
    },
    {
        label: 'Task completion', value: `${summary.completion_rate || 0}%`,
        hint: `${summary.completed_tasks || 0}/${summary.total_tasks || 0} tasks`,
        icon: CheckCircle2,
    },
    {
        label: 'Open tickets', value: summary.open_tickets || 0,
        hint: `${summary.sla_breached_tickets || 0} SLA breached`, icon: AlertTriangle,
    },
    { label: 'Total budget', value: formatNumber(summary.total_budget), icon: BarChart3 },
    { label: 'Actual cost', value: formatNumber(summary.total_actual_cost), icon: BarChart3 },
    { label: 'Overdue tasks', value: summary.overdue_tasks || 0, icon: Activity },
    { label: 'Team members', value: summary.team_members || 0, icon: Users },
];

const RoleDashboard = ({ mode }) => {
    const { user } = useAuthStore();
    const isExecutive = mode === 'executive';
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError('');
        const url = isExecutive
            ? '/reports/analytics/executive_dashboard/'
            : '/reports/analytics/team_dashboard/';
        api.get(url)
            .then((res) => { if (!cancelled) setData(res.data); })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.response?.data?.error || 'Could not load this dashboard.');
                }
            })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [isExecutive]);

    const tabs = [
        { key: 'personal', label: 'Personal', to: '/dashboard/personal', icon: Activity },
        { key: 'team', label: 'Team', to: '/dashboard/team', icon: Users },
        ...(MANAGER_ROLES.includes(user?.role)
            ? [{ key: 'executive', label: 'Executive', to: '/dashboard/executive', icon: BarChart3 }]
            : []),
    ];

    const summary = data?.summary || {};
    const cards = isExecutive ? executiveStats(summary) : teamStats(summary);

    return (
        <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-6">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Dashboards' }, { label: isExecutive ? 'Executive dashboard' : 'Team dashboard' }]} />
            <div className="flex flex-col gap-4">
                <div>
                    <h1 className="text-[22px] font-semibold text-[#1B1F27] flex items-center gap-2">
                        {isExecutive ? <BarChart3 size={22} className="text-[#3B54D6]" /> : <Users size={22} className="text-[#3B54D6]" />}
                        {isExecutive ? 'Executive dashboard' : 'Team dashboard'}
                    </h1>
                    <p className="text-sm text-[#697180] mt-1">
                        {isExecutive
                            ? 'Portfolio health, budgets, risks and delivery across your workspace.'
                            : 'Workload, project health and support queues for your accessible work.'}
                    </p>
                </div>
                <div className="inline-flex flex-wrap gap-1 bg-white border border-[#E3E6EB] rounded p-1 w-fit">
                    {tabs.map((tab) => (
                        <Link
                            key={tab.key}
                            to={tab.to}
                            className={`px-3 h-8 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                                mode === tab.key
                                    ? 'bg-[#3B54D6] text-white'
                                    : 'text-[#697180] hover:bg-[#F6F7F9]'
                            }`}
                        >
                            <tab.icon size={13} /> {tab.label}
                        </Link>
                    ))}
                </div>
            </div>

            {error ? (
                <div className="bg-white border border-[#E3E6EB] rounded-lg p-8 text-center text-sm text-[#697180]">
                    {error}
                </div>
            ) : loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-24" />)}
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        {cards.map((card) => <StatCard key={card.label} {...card} />)}
                    </div>
                    {isExecutive ? (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <Panel title="Projects at risk">
                                <ProjectHealthList
                                    rows={data.projects_at_risk || []}
                                    emptyText="No projects at risk."
                                />
                            </Panel>
                            <Panel title="Projects by status">
                                <BarList
                                    rows={(data.projects_by_status || []).map((row) => ({
                                        label: row.status, value: row.count,
                                    }))}
                                    emptyText="No projects yet."
                                />
                            </Panel>
                            <Panel title="Top open risks">
                                {(data.top_risks || []).length ? (
                                    <div className="divide-y divide-[#EEF0F4]">
                                        {data.top_risks.map((risk) => (
                                            <Link
                                                key={risk.id}
                                                to={`/projects/${risk.project_id}`}
                                                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-sm font-medium truncate">{risk.title}</p>
                                                    <p className="text-[11px] text-[#697180] truncate">{risk.project_name}</p>
                                                </div>
                                                <span className="text-xs font-semibold text-[#B43E34] shrink-0">
                                                    Score {risk.score}
                                                </span>
                                            </Link>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-[#697180]">No open risks in view.</p>
                                )}
                            </Panel>
                            <Panel title="Team workload">
                                <WorkloadList rows={data.workload || []} />
                            </Panel>
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <Panel title="Team workload">
                                    <WorkloadList rows={data.workload || []} />
                                </Panel>
                                <Panel title="Tasks by status">
                                    <BarList
                                        rows={(data.tasks_by_status || []).map((row) => ({
                                            label: row.status, value: row.count,
                                        }))}
                                        emptyText="No tasks in view."
                                    />
                                </Panel>
                            </div>
                            <Panel title="Project health">
                                <ProjectHealthList rows={data.project_health || []} />
                            </Panel>
                        </>
                    )}
                </>
            )}
        </div>
    );
};

export default RoleDashboard;
