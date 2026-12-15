import React, { useState, useEffect } from 'react';
import { useToast } from '../components/Toast';
import {
    BarChart3,
    TrendingUp,
    PieChart,
    AlertCircle,
    CheckCircle2,
    Clock,
    Download,
    RefreshCw,
    Users,
    Target,
    Activity,
    FileText,
    Calendar,
    Flame,
    ArrowUpRight,
    ArrowDownRight,
    Filter,
    ShieldAlert,
    Layers,
    Zap
} from 'lucide-react';
import api from '../services/api';
import { Skeleton } from '../components/Skeleton';

const Reports = () => {
    const { showToast } = useToast();
    const [activeTab, setActiveTab] = useState('overview'); // overview, burndown, velocity, workload
    const [projects, setProjects] = useState([]);
    const [selectedProjectId, setSelectedProjectId] = useState('');
    const [sprints, setSprints] = useState([]);
    const [selectedSprintId, setSelectedSprintId] = useState('');

    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState(null);
    const [kpis, setKpis] = useState(null);
    const [projectHealth, setProjectHealth] = useState([]);
    const [workload, setWorkload] = useState([]);
    const [velocityData, setVelocityData] = useState([]);
    const [burndownData, setBurndownData] = useState(null);
    const [burnupData, setBurnupData] = useState([]);
    const [timeEntries, setTimeEntries] = useState([]);
    const [timeStats, setTimeStats] = useState(null);
    const [workSchedules, setWorkSchedules] = useState([]);
    const [resourceHolidays, setResourceHolidays] = useState([]);
    const [isExporting, setIsExporting] = useState(false);
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [exportType, setExportType] = useState('tasks');
    const [risks, setRisks] = useState([]);
    const [scheduledReports, setScheduledReports] = useState([]);
    const [sendingReportId, setSendingReportId] = useState(null);

    const fetchScheduledReports = async () => {
        try {
            const res = await api.get('/projects/scheduled-reports/');
            setScheduledReports(res.data.results || res.data || []);
        } catch (err) {
            console.error('Failed to load scheduled reports', err);
        }
    };

    const sendScheduledReportNow = async (report) => {
        setSendingReportId(report.id);
        try {
            const res = await api.post(`/projects/scheduled-reports/${report.id}/send_now/`);
            showToast(res.data.message || 'Scheduled report sent.', 'success');
            fetchScheduledReports();
        } catch (err) {
            showToast(err.response?.data?.error || 'Failed to send scheduled report', 'error');
        } finally {
            setSendingReportId(null);
        }
    };

    const dateParams = () => {
        const params = {};
        if (dateFrom) params.start_date = dateFrom;
        if (dateTo) params.end_date = dateTo;
        return params;
    };

    // Initial load: projects & overall stats
    useEffect(() => {
        fetchInitialData();
        fetchTimeReports();
    }, []);

    useEffect(() => {
        if (activeTab === 'custom') {
            fetchScheduledReports();
        }
    }, [activeTab]);

    const fetchTimeReports = async () => {
        try {
            const [entriesRes, statsRes, schedRes, holRes] = await Promise.all([
                api.get('/timetracking/entries/'),
                api.get('/timetracking/entries/stats/'),
                api.get('/timetracking/schedules/').catch(() => ({ data: [] })),
                api.get('/timetracking/holidays/').catch(() => ({ data: [] }))
            ]);
            setTimeEntries(Array.isArray(entriesRes.data) ? entriesRes.data : (entriesRes.data?.results || []));
            setTimeStats(statsRes.data);
            setWorkSchedules(Array.isArray(schedRes.data) ? schedRes.data : (schedRes.data?.results || []));
            setResourceHolidays(Array.isArray(holRes.data) ? holRes.data : (holRes.data?.results || []));
        } catch (err) {
            console.error('Failed to fetch time reports', err);
        }
    };

    // When project changes, fetch project-specific sprints & velocity
    useEffect(() => {
        if (selectedProjectId) {
            fetchSprintsForProject(selectedProjectId);
            fetchVelocity(selectedProjectId);
        } else {
            setSprints([]);
            setSelectedSprintId('');
            setVelocityData([]);
        }
        fetchDashboardStats();
        fetchWorkload();
        fetchRisks();
    }, [selectedProjectId, dateFrom, dateTo]);

    // When sprint changes, fetch burndown and burnup
    useEffect(() => {
        if (selectedSprintId) {
            fetchBurndown(selectedSprintId);
            fetchBurnup(selectedSprintId);
        } else {
            setBurndownData(null);
            setBurnupData([]);
        }
    }, [selectedSprintId]);

    const fetchInitialData = async () => {
        setLoading(true);
        try {
            const range = dateParams();
            const [projRes, statsRes, kpiRes, healthRes, workRes] = await Promise.allSettled([
                api.get('/projects/projects/'),
                api.get('/reports/analytics/dashboard_stats/', { params: range }),
                api.get('/reports/analytics/kpis/', { params: range }),
                api.get('/reports/analytics/project_health/', { params: range }),
                api.get('/reports/analytics/workload/', { params: range })
            ]);

            if (projRes.status === 'fulfilled') {
                const projs = Array.isArray(projRes.value.data) 
                    ? projRes.value.data 
                    : (projRes.value.data?.results || []);
                setProjects(projs);
                if (projs.length > 0 && !selectedProjectId) {
                    setSelectedProjectId(projs[0].id.toString());
                }
            } else {
                setProjects([]);
            }

            if (statsRes.status === 'fulfilled') setStats(statsRes.value.data);
            if (kpiRes.status === 'fulfilled') setKpis(kpiRes.value.data);
            if (healthRes.status === 'fulfilled') setProjectHealth(Array.isArray(healthRes.value.data) ? healthRes.value.data : []);
            if (workRes.status === 'fulfilled') setWorkload(Array.isArray(workRes.value.data) ? workRes.value.data : []);
        } catch (err) {
            console.error('Failed to load initial analytics:', err);
            setProjects([]);
        } finally {
            setLoading(false);
        }
    };

    const fetchDashboardStats = async () => {
        try {
            const res = await api.get('/reports/analytics/dashboard_stats/', { params: dateParams() });
            setStats(res.data);
        } catch (err) {
            console.error(err);
        }
    };

    const fetchWorkload = async () => {
        try {
            const params = {
                ...dateParams(),
                ...(selectedProjectId ? { project_id: selectedProjectId } : {}),
            };
            const res = await api.get('/reports/analytics/workload/', { params });
            setWorkload(res.data || []);
        } catch (err) {
            console.error(err);
        }
    };

    const fetchRisks = async () => {
        try {
            const params = selectedProjectId ? { project_id: selectedProjectId } : {};
            const res = await api.get('/projects/risks/', { params });
            const rows = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            setRisks(rows.filter((risk) => {
                const day = (risk.created_at || '').slice(0, 10);
                if (dateFrom && day < dateFrom) return false;
                if (dateTo && day > dateTo) return false;
                return true;
            }));
        } catch (err) {
            console.error(err);
            setRisks([]);
        }
    };

    const fetchSprintsForProject = async (projectId) => {
        try {
            const res = await api.get('/projects/sprints/', { params: { project_id: projectId } });
            const sprintList = res.data.results || res.data || [];
            setSprints(sprintList);
            if (sprintList.length > 0) {
                // Select active sprint or latest
                const active = sprintList.find(s => s.status === 'ACTIVE') || sprintList[0];
                setSelectedSprintId(active.id.toString());
            } else {
                setSelectedSprintId('');
            }
        } catch (err) {
            console.error('Failed to fetch sprints:', err);
        }
    };

    const fetchVelocity = async (projectId) => {
        try {
            const res = await api.get('/reports/analytics/velocity/', { params: { project_id: projectId } });
            setVelocityData(res.data || []);
        } catch (err) {
            console.error('Failed to fetch velocity:', err);
        }
    };

    const fetchBurndown = async (sprintId) => {
        try {
            const res = await api.get('/reports/analytics/burndown/', { params: { sprint_id: sprintId } });
            setBurndownData(res.data);
        } catch (err) {
            console.error('Failed to fetch burndown:', err);
        }
    };

    const fetchBurnup = async (sprintId) => {
        try {
            const res = await api.get('/reports/analytics/burnup/', { params: { sprint_id: sprintId } });
            setBurnupData(res.data || []);
        } catch (err) {
            console.error('Failed to fetch burnup:', err);
        }
    };

    // Export Handlers
    const handleExportCSV = async (type) => {
        try {
            setIsExporting(true);
            const params = { type, ...dateParams() };
            if (selectedProjectId) params.project_id = selectedProjectId;

            const res = await api.get('/reports/analytics/export_csv/', {
                params,
                responseType: 'blob'
            });

            const blob = new Blob([res.data], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${type}_report_${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error('Export CSV failed:', err);
        } finally {
            setIsExporting(false);
        }
    };

    const handleExportPDF = async (type) => {
        try {
            setIsExporting(true);
            const params = { type, ...dateParams() };
            if (selectedProjectId) params.project_id = selectedProjectId;

            const res = await api.get('/reports/analytics/export_pdf/', {
                params,
                responseType: 'blob'
            });

            const blob = new Blob([res.data], { type: 'application/pdf' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${type}_report_${new Date().toISOString().split('T')[0]}.pdf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error('Export PDF failed:', err);
        } finally {
            setIsExporting(false);
        }
    };

    // SVG Line Chart Renderer for Burndown
    const renderBurndownChart = () => {
        if (!burndownData || !burndownData.ideal || burndownData.ideal.length === 0) {
            return (
                <div className="flex flex-col items-center justify-center p-12 text-slate-400 bg-slate-50/50 rounded-lg border border-dashed border-slate-200">
                    <Flame className="w-10 h-10 text-slate-300 mb-3" />
                    <p className="font-medium text-slate-600">No Burndown Data for this Sprint</p>
                    <p className="text-xs text-slate-400 mt-1">Make sure tasks have story points assigned and sprint has defined dates.</p>
                </div>
            );
        }

        const ideal = burndownData.ideal;
        const actual = burndownData.actual || [];

        const maxPoints = Math.max(
            ...ideal.map(d => d.points),
            ...actual.map(d => d.points),
            10
        );

        const width = 700;
        const height = 300;
        const padding = 50;

        const getX = (idx, total) => padding + (idx / Math.max(total - 1, 1)) * (width - padding * 2);
        const getY = (val) => height - padding - (val / maxPoints) * (height - padding * 2);

        // Generate Path for Ideal line
        const idealPoints = ideal.map((d, i) => `${getX(i, ideal.length)},${getY(d.points)}`).join(' ');

        // Generate Path for Actual line
        const actualPoints = actual.map((d, i) => `${getX(i, ideal.length)},${getY(d.points)}`).join(' ');

        return (
            <div className="w-full overflow-x-auto">
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-4xl mx-auto drop-shadow-sm">
                    {/* Grid Lines */}
                    {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
                        const yVal = height - padding - pct * (height - padding * 2);
                        const pointLabel = Math.round(pct * maxPoints);
                        return (
                            <g key={idx}>
                                <line x1={padding} y1={yVal} x2={width - padding} y2={yVal} stroke="#E2E8F0" strokeDasharray="3 3" />
                                <text x={padding - 10} y={yVal + 4} textAnchor="end" className="text-[10px] fill-slate-400 font-medium">
                                    {pointLabel} pts
                                </text>
                            </g>
                        );
                    })}

                    {/* Ideal Line (Dashed Slate) */}
                    <polyline
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth="2.5"
                        strokeDasharray="6 4"
                        points={idealPoints}
                    />

                    {/* Actual Line (Vibrant Indigo/Violet) */}
                    <polyline
                        fill="none"
                        stroke="#6366F1"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={actualPoints}
                    />

                    {/* Data Points on Actual */}
                    {actual.map((d, i) => {
                        const cx = getX(i, ideal.length);
                        const cy = getY(d.points);
                        return (
                            <g key={i} className="cursor-pointer group">
                                <circle cx={cx} cy={cy} r="5" fill="#6366F1" stroke="#FFFFFF" strokeWidth="2" />
                                <title>{`${d.day}: ${d.points} pts remaining`}</title>
                            </g>
                        );
                    })}

                    {/* X-Axis Dates */}
                    {ideal.map((d, i) => {
                        if (ideal.length > 10 && i % 2 !== 0 && i !== ideal.length - 1) return null;
                        const cx = getX(i, ideal.length);
                        return (
                            <text key={i} x={cx} y={height - padding + 22} textAnchor="middle" className="text-[9px] fill-slate-400">
                                {d.day.split('-').slice(1).join('/')}
                            </text>
                        );
                    })}
                </svg>

                {/* Legend */}
                <div className="flex items-center justify-center gap-6 mt-4 text-xs font-medium text-slate-600">
                    <div className="flex items-center gap-2">
                        <span className="w-4 h-0.5 border-t-2 border-dashed border-slate-400"></span>
                        <span>Guideline Ideal Burndown</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="w-3.5 h-3.5 rounded-full bg-indigo-600"></span>
                        <span className="text-indigo-600 font-semibold">Actual Remaining Story Points</span>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
            {/* Top Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/80 pb-6">
                <div>
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-lg">
                            <BarChart3 className="w-6 h-6" />
                        </div>
                        <div>
                            <h1 className="text-[20px] font-semibold text-slate-900">Analytics & Velocity Studio</h1>
                            <p className="text-sm text-slate-500">
                                Real-time sprint tracking, burndown projections, project health diagnostics, and team workload insights.
                            </p>
                        </div>
                    </div>
                </div>

                {/* Controls & Export */}
                <div className="flex flex-wrap items-center gap-3">
                    {/* Date Range */}
                    <div className="flex items-center gap-1.5">
                        <input
                            type="date"
                            value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)}
                            title="Report start date"
                            aria-label="Report start date"
                            className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-700 shadow-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        />
                        <span className="text-xs text-slate-400">to</span>
                        <input
                            type="date"
                            value={dateTo}
                            onChange={(e) => setDateTo(e.target.value)}
                            title="Report end date"
                            aria-label="Report end date"
                            className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-700 shadow-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        />
                        {(dateFrom || dateTo) && (
                            <button
                                type="button"
                                onClick={() => { setDateFrom(''); setDateTo(''); }}
                                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 px-1.5"
                                title="Clear date range"
                            >
                                Clear
                            </button>
                        )}
                    </div>

                    {/* Project Selector */}
                    <div className="relative">
                        <select
                            value={selectedProjectId}
                            onChange={(e) => setSelectedProjectId(e.target.value)}
                            className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-700 shadow-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        >
                            <option value="">All Scoped Projects</option>
                            {Array.isArray(projects) && projects.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* Refresh */}
                    <button
                        onClick={fetchInitialData}
                        disabled={loading}
                        className="p-2 text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-lg shadow-sm hover:bg-slate-50 transition"
                        title="Refresh Analytics"
                    >
                        {loading ? <Skeleton className="w-4 h-4 rounded-full" /> : <RefreshCw className="w-4 h-4" />}
                    </button>

                    {/* Export Dropdown / Buttons */}
                    <div className="flex items-center gap-1.5">
                        <select
                            value={exportType}
                            onChange={(e) => setExportType(e.target.value)}
                            title="Report to export"
                            aria-label="Report to export"
                            className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-700 shadow-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        >
                            <option value="tasks">Tasks</option>
                            <option value="projects">Projects</option>
                            <option value="risks">Risks</option>
                            <option value="workload">Workload</option>
                        </select>
                        <button
                            onClick={() => handleExportCSV(exportType)}
                            disabled={isExporting}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition shadow-sm"
                        >
                            <Download className="w-3.5 h-3.5 text-slate-500" />
                            CSV
                        </button>
                        <button
                            onClick={() => handleExportPDF(exportType)}
                            disabled={isExporting}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition shadow-sm"
                        >
                            <FileText className="w-3.5 h-3.5" />
                            {isExporting ? 'Generating...' : 'PDF Report'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Empty state when there is no data yet */}
            {(stats?.total_tasks ?? 0) === 0 && (projectHealth?.length ?? 0) === 0 && (
                <div className="bg-white border border-dashed border-slate-300 rounded-lg p-6 text-center text-sm text-slate-500">
                    No tasks or projects to report on yet. Create a project and add some tasks to see your KPIs here.
                </div>
            )}

            {/* Top KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-lg border border-slate-200/80 shadow-sm flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Completion Rate</span>
                        <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                            <TrendingUp className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="mt-4">
                        <div className="text-[20px] font-semibold text-slate-900">
                            {kpis?.task_completion_rate?.value ?? stats?.completion_rate_monthly ?? '0%'}
                            {kpis?.task_completion_rate?.unit && !stats?.completion_rate_monthly ? kpis.task_completion_rate.unit : ''}
                        </div>
                        <p className="text-xs text-slate-400 mt-1">Based on active cycle tasks</p>
                    </div>
                    <div className="mt-3 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div
                            className="bg-emerald-500 h-1.5 rounded-full"
                            style={{ width: `${kpis?.task_completion_rate?.value || 0}%` }}
                        ></div>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-lg border border-slate-200/80 shadow-sm flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Average Velocity</span>
                        <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                            <Zap className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="mt-4">
                        <div className="text-[20px] font-semibold text-slate-900">
                            {kpis?.average_velocity?.value ?? 0} <span className="text-xs font-normal text-slate-500">pts / sprint</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">Rolling historical completed story points</p>
                    </div>
                    <div className="mt-3 flex items-center text-xs text-indigo-600 font-medium">
                        <ArrowUpRight className="w-3.5 h-3.5 mr-1" /> Stable sprint throughput
                    </div>
                </div>

                <div className="bg-white p-5 rounded-lg border border-slate-200/80 shadow-sm flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">On-Time Delivery</span>
                        <div className="p-2 rounded-lg bg-amber-50 text-amber-600">
                            <Clock className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="mt-4">
                        <div className="text-[20px] font-semibold text-slate-900">
                            {kpis?.on_time_delivery?.value ?? 0}%
                        </div>
                        <p className="text-xs text-slate-400 mt-1">Tasks resolved within schedule</p>
                    </div>
                    <div className="mt-3 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div
                            className="bg-amber-500 h-1.5 rounded-full"
                            style={{ width: `${kpis?.on_time_delivery?.value || 0}%` }}
                        ></div>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-lg border border-slate-200/80 shadow-sm flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Scope</span>
                        <div className="p-2 rounded-lg bg-purple-50 text-purple-600">
                            <Layers className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="mt-4">
                        <div className="text-[20px] font-semibold text-slate-900">
                            {stats?.total_tasks ?? 0} <span className="text-xs font-normal text-slate-500">Tasks</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                            {stats?.active_projects ?? 0} Active Projects • {stats?.open_tickets ?? 0} Open Tickets
                        </p>
                    </div>
                    <div className="mt-3 flex items-center text-xs text-slate-500 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mr-1" /> Safe multi-tenant isolated
                    </div>
                </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-2 border-b border-slate-200">
                <button
                    onClick={() => setActiveTab('overview')}
                    className={`px-4 py-2.5 text-sm font-semibold transition border-b-2 -mb-px flex items-center gap-2 ${
                        activeTab === 'overview'
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <Activity className="w-4 h-4" />
                    Project Health Matrix
                </button>
                <button
                    onClick={() => setActiveTab('burndown')}
                    className={`px-4 py-2.5 text-sm font-semibold transition border-b-2 -mb-px flex items-center gap-2 ${
                        activeTab === 'burndown'
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <Flame className="w-4 h-4" />
                    Sprint Burndown
                </button>
                <button
                    onClick={() => setActiveTab('velocity')}
                    className={`px-4 py-2.5 text-sm font-semibold transition border-b-2 -mb-px flex items-center gap-2 ${
                        activeTab === 'velocity'
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <BarChart3 className="w-4 h-4" />
                    Sprint Velocity
                </button>
                <button
                    onClick={() => setActiveTab('workload')}
                    className={`px-4 py-2.5 text-sm font-semibold transition border-b-2 -mb-px flex items-center gap-2 ${
                        activeTab === 'workload'
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <Users className="w-4 h-4" />
                    Team Workload
                </button>
                <button
                    onClick={() => setActiveTab('risks')}
                    className={`px-4 py-2.5 text-sm font-semibold transition border-b-2 -mb-px flex items-center gap-2 ${
                        activeTab === 'risks'
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <ShieldAlert className="w-4 h-4" />
                    Risks & Budget
                </button>
                <button
                    onClick={() => setActiveTab('time')}
                    className={`px-4 py-2.5 text-sm font-semibold transition border-b-2 -mb-px flex items-center gap-2 ${
                        activeTab === 'time'
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <Clock className="w-4 h-4" />
                    Time & Productivity
                </button>
                <button
                    onClick={() => setActiveTab('custom')}
                    className={`px-4 py-2.5 text-sm font-semibold transition border-b-2 -mb-px flex items-center gap-2 ${
                        activeTab === 'custom'
                            ? 'border-indigo-600 text-indigo-600'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <FileText className="w-4 h-4" />
                    Custom & Scheduled
                </button>
            </div>

            {/* Tab 1: Project Health Matrix */}
            {activeTab === 'overview' && (
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h2 className="text-base font-bold text-slate-900">Active Projects Health Monitor</h2>
                        <span className="text-xs text-slate-500 font-medium">
                            {projectHealth.length} scoped projects tracked
                        </span>
                    </div>

                    {projectHealth.length === 0 ? (
                        <div className="bg-white p-12 text-center rounded-lg border border-slate-200 text-slate-500">
                            No active projects found. Create a project to start tracking health metrics.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {Array.isArray(projectHealth) && projectHealth.map((proj) => {
                                const isCritical = proj.health === 'CRITICAL';
                                const isAtRisk = proj.health === 'AT_RISK';
                                const badgeColor = isCritical
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : isAtRisk
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200';

                                return (
                                    <div
                                        key={proj.id}
                                        className="bg-white p-5 rounded-lg border border-slate-200/90 shadow-sm hover:shadow-md transition space-y-4"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <h3 className="font-bold text-slate-900 text-sm leading-snug">{proj.name}</h3>
                                                <p className="text-xs text-slate-400 mt-0.5">{proj.members} team members</p>
                                            </div>
                                            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${badgeColor}`}>
                                                {proj.health.replace('_', ' ')}
                                            </span>
                                        </div>

                                        {/* Progress */}
                                        <div>
                                            <div className="flex justify-between text-xs text-slate-600 mb-1.5 font-medium">
                                                <span>Completion</span>
                                                <span className="font-bold text-slate-900">{proj.progress}%</span>
                                            </div>
                                            <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                                                <div
                                                    className={`h-2 rounded-full ${
                                                        isCritical ? 'bg-rose-500' : isAtRisk ? 'bg-amber-500' : 'bg-emerald-500'
                                                    }`}
                                                    style={{ width: `${proj.progress}%` }}
                                                ></div>
                                            </div>
                                        </div>

                                        {/* Stats Grid */}
                                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                                            <div className="p-2 bg-slate-50 rounded-lg">
                                                <div className="text-xs font-bold text-slate-800">{proj.total_tasks}</div>
                                                <div className="text-[10px] text-slate-400">Total</div>
                                            </div>
                                            <div className="p-2 bg-slate-50 rounded-lg">
                                                <div className="text-xs font-bold text-emerald-600">{proj.completed_tasks}</div>
                                                <div className="text-[10px] text-slate-400">Done</div>
                                            </div>
                                            <div className="p-2 bg-slate-50 rounded-lg">
                                                <div className={`text-xs font-bold ${proj.overdue_tasks > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                                                    {proj.overdue_tasks}
                                                </div>
                                                <div className="text-[10px] text-slate-400">Overdue</div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* Tab 2: Sprint Burndown & Burnup */}
            {activeTab === 'burndown' && (
                <div className="bg-white p-6 rounded-lg border border-slate-200/90 shadow-sm space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">Sprint Burndown Projection</h2>
                            <p className="text-xs text-slate-500">Visualizing completed work vs remaining story points trajectory.</p>
                        </div>

                        {/* Sprint Selector */}
                        <div className="flex items-center gap-2">
                            <label className="text-xs font-semibold text-slate-500">Select Sprint:</label>
                            <select
                                value={selectedSprintId}
                                onChange={(e) => setSelectedSprintId(e.target.value)}
                                className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                                {sprints.length === 0 && <option value="">No sprints for selected project</option>}
                                {Array.isArray(sprints) && sprints.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name} ({s.status})
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Chart Canvas */}
                    {renderBurndownChart()}

                    {/* Burnup summary if available */}
                    {burnupData.length > 0 && (
                        <div className="mt-6 pt-6 border-t border-slate-100">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Burnup Scope Progression</h3>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {Array.isArray(burnupData) && burnupData.slice(-4).map((b, idx) => (
                                    <div key={idx} className="p-3 bg-slate-50 rounded-lg border border-slate-100 text-center">
                                        <div className="text-[10px] font-medium text-slate-400">{b.day}</div>
                                        <div className="text-sm font-bold text-indigo-600 mt-0.5">
                                            {b.completed} / {b.total_scope} pts
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Tab 3: Sprint Velocity */}
            {activeTab === 'velocity' && (
                <div className="bg-white p-6 rounded-lg border border-slate-200/90 shadow-sm space-y-6">
                    <div>
                        <h2 className="text-base font-bold text-slate-900">Sprint Velocity History</h2>
                        <p className="text-xs text-slate-500">Completed story points per finalized sprint for predictability.</p>
                    </div>

                    {velocityData.length === 0 ? (
                        <div className="p-12 text-center text-slate-400 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                            <BarChart3 className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                            <p className="font-semibold text-slate-600">No Completed Sprints Recorded Yet</p>
                            <p className="text-xs text-slate-400 mt-1">Velocity will calibrate automatically as sprints are marked as COMPLETED.</p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                                {Array.isArray(velocityData) && velocityData.map((v, i) => (
                                    <div key={i} className="p-4 bg-slate-50 border border-slate-200/80 rounded-lg flex items-center justify-between">
                                        <div>
                                            <div className="text-xs font-semibold text-slate-500">{v.sprint}</div>
                                            <div className="text-[16px] font-semibold text-slate-900 mt-1">{v.points} <span className="text-xs font-medium text-slate-400">pts</span></div>
                                        </div>
                                        <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                                            <CheckCircle2 className="w-4 h-4" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Tab 4: Team Workload */}
            {activeTab === 'workload' && (
                <div className="bg-white p-6 rounded-lg border border-slate-200/90 shadow-sm space-y-6">
                    <div className="flex items-center justify-between">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">Team Workload Distribution</h2>
                            <p className="text-xs text-slate-500">Resource allocation, open task counts, and story point pressure.</p>
                        </div>
                        <button
                            onClick={() => handleExportCSV('workload')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition"
                        >
                            <Download className="w-3.5 h-3.5 text-slate-500" /> Export Workload CSV
                        </button>
                    </div>

                    {workload.length === 0 ? (
                        <div className="p-12 text-center text-slate-400 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                            <Users className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                            <p className="font-semibold text-slate-600">No Assigned Tasks Found</p>
                            <p className="text-xs text-slate-400 mt-1">Assign tasks to team members to visualize work distribution.</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {Array.isArray(workload) && workload.map((w, idx) => {
                                const total = w.total_tasks || 1;
                                const open = w.open_tasks || 0;
                                const loadPct = Math.min(100, Math.round((open / total) * 100));
                                const userSched = workSchedules.find(s => s.user_details?.username === w.assigned_to__username);
                                const dailyCap = Number(userSched?.daily_capacity_hours || 8);
                                const workDaysCount = (userSched?.work_days || '1,2,3,4,5').split(',').filter(Boolean).length || 5;
                                const weeklyCapacityHrs = dailyCap * workDaysCount;
                                const userLoggedHrs = timeEntries
                                    .filter(e => e.user_details?.username === w.assigned_to__username)
                                    .reduce((sum, e) => sum + Number(e.hours || 0), 0);
                                const utilizationPct = weeklyCapacityHrs > 0 ? Math.min(100, Math.round((userLoggedHrs / weeklyCapacityHrs) * 100)) : 0;
                                const userHolidays = resourceHolidays.filter(h => h.user_details?.username === w.assigned_to__username);

                                return (
                                    <div key={idx} className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                        <div className="flex items-center gap-3 min-w-[210px]">
                                            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white font-bold text-xs flex items-center justify-center uppercase shadow-sm">
                                                {w.assigned_to__username?.slice(0, 2) || 'U'}
                                            </div>
                                            <div>
                                                <div className="font-bold text-sm text-slate-900">{w.assigned_to__username}</div>
                                                <div className="text-xs text-slate-400">
                                                    {w.total_points || 0} pts · {userLoggedHrs.toFixed(1)}h / {weeklyCapacityHrs}h ({utilizationPct}% util)
                                                </div>
                                                {userHolidays.length > 0 && (
                                                    <div className="text-[10px] text-amber-600 font-semibold mt-0.5">
                                                        {userHolidays.length} scheduled holiday(s)
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex-1 max-w-md space-y-2">
                                            <div>
                                                <div className="flex justify-between text-xs font-semibold text-slate-600 mb-1">
                                                    <span>{open} Open Tasks</span>
                                                    <span>{w.total_tasks} Total Assigned</span>
                                                </div>
                                                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                                                    <div
                                                        className={`h-2 rounded-full ${open > 10 ? 'bg-rose-500' : open > 5 ? 'bg-amber-500' : 'bg-indigo-500'}`}
                                                        style={{ width: `${loadPct}%` }}
                                                    ></div>
                                                </div>
                                            </div>
                                            <div>
                                                <div className="flex justify-between text-[11px] font-medium text-slate-500 mb-0.5">
                                                    <span>Resource Utilization</span>
                                                    <span>{utilizationPct}%</span>
                                                </div>
                                                <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                                    <div
                                                        className={`h-1.5 rounded-full ${utilizationPct >= 90 ? 'bg-rose-500' : utilizationPct >= 70 ? 'bg-emerald-500' : 'bg-sky-500'}`}
                                                        style={{ width: `${utilizationPct}%` }}
                                                    ></div>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="text-right">
                                            <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                                                open > 10 ? 'bg-rose-50 text-rose-700' : open > 5 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-700'
                                            }`}>
                                                {open > 10 ? 'Heavy Load' : open > 5 ? 'Moderate' : 'Optimal'}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* Tab 5: Risks & Budget */}
            {activeTab === 'risks' && (() => {
                const budgetProjects = projects.filter(p =>
                    !selectedProjectId || String(p.id) === String(selectedProjectId)
                );
                const openRisks = risks.filter(r => r.status !== 'CLOSED' && r.status !== 'ACCEPTED');
                const highRisks = openRisks.filter(r => (r.score || 0) >= 15);
                const money = (value, currency) => (
                    value === null || value === undefined || value === ''
                        ? '—'
                        : `${currency || 'USD'} ${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                );
                return (
                    <div className="space-y-6">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="bg-white p-5 rounded-lg border border-slate-200">
                                <p className="text-xs font-semibold text-slate-500 uppercase">Open Risks</p>
                                <p className="text-[20px] font-semibold text-slate-900 mt-1">{openRisks.length}</p>
                            </div>
                            <div className="bg-white p-5 rounded-lg border border-slate-200">
                                <p className="text-xs font-semibold text-slate-500 uppercase">High Risks (score 15+)</p>
                                <p className={`text-[20px] font-semibold mt-1 ${highRisks.length ? 'text-rose-600' : 'text-emerald-600'}`}>{highRisks.length}</p>
                            </div>
                            <div className="bg-white p-5 rounded-lg border border-slate-200">
                                <p className="text-xs font-semibold text-slate-500 uppercase">Projects with Budget</p>
                                <p className="text-[20px] font-semibold text-slate-900 mt-1">
                                    {budgetProjects.filter(p => p.budget !== null && p.budget !== undefined).length}
                                </p>
                            </div>
                        </div>

                        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                            <div className="px-6 py-4 border-b border-slate-200">
                                <h3 className="font-bold text-slate-900 text-sm">Project Budgets</h3>
                                <p className="text-xs text-slate-500 mt-0.5">Planned budget and actual cost for each project.</p>
                            </div>
                            {budgetProjects.length === 0 ? (
                                <div className="p-10 text-center text-sm text-slate-500">No projects to show.</div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm text-left">
                                        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                                            <tr>
                                                <th className="px-4 py-3">Project</th>
                                                <th className="px-4 py-3">Hourly Rate</th>
                                                <th className="px-4 py-3">Budget</th>
                                                <th className="px-4 py-3">Time Cost</th>
                                                <th className="px-4 py-3">Other Costs</th>
                                                <th className="px-4 py-3">Actual Cost</th>
                                                <th className="px-4 py-3">Remaining</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {budgetProjects.map(p => {
                                                const actual = p.total_actual_cost ?? p.actual_cost;
                                                const hasBoth = p.budget !== null && p.budget !== undefined && actual !== null && actual !== undefined;
                                                const remaining = hasBoth ? Number(p.budget) - Number(actual) : null;
                                                return (
                                                    <tr key={p.id} className="hover:bg-slate-50">
                                                        <td className="px-4 py-3 font-medium text-slate-800">{p.name}</td>
                                                        <td className="px-4 py-3 text-slate-600">{money(p.hourly_rate, p.budget_currency)}{p.hourly_rate !== null && p.hourly_rate !== undefined ? '/h' : ''}</td>
                                                        <td className="px-4 py-3 text-slate-600">{money(p.budget, p.budget_currency)}</td>
                                                        <td className="px-4 py-3 text-slate-600">{money(p.time_cost, p.budget_currency)}</td>
                                                        <td className="px-4 py-3 text-slate-600">{money(p.actual_cost, p.budget_currency)}</td>
                                                        <td className="px-4 py-3 text-slate-600">{money(actual, p.budget_currency)}</td>
                                                        <td className={`px-4 py-3 font-semibold ${remaining !== null && remaining < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                                            {money(remaining, p.budget_currency)}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                            <div className="px-6 py-4 border-b border-slate-200">
                                <h3 className="font-bold text-slate-900 text-sm">Risk Register</h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {dateFrom || dateTo ? 'Risks raised in the selected date range.' : 'All risks on the projects you can see.'}
                                </p>
                            </div>
                            {risks.length === 0 ? (
                                <div className="p-10 text-center text-sm text-slate-500">No risks recorded yet.</div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm text-left">
                                        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                                            <tr>
                                                <th className="px-4 py-3">Risk</th>
                                                <th className="px-4 py-3">Project</th>
                                                <th className="px-4 py-3">Score</th>
                                                <th className="px-4 py-3">Status</th>
                                                <th className="px-4 py-3">Owner</th>
                                                <th className="px-4 py-3">Due Date</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {risks.map(risk => (
                                                <tr key={risk.id} className="hover:bg-slate-50">
                                                    <td className="px-4 py-3 font-medium text-slate-800">{risk.title}</td>
                                                    <td className="px-4 py-3 text-slate-600">{projects.find(p => p.id === risk.project)?.name || `Project #${risk.project}`}</td>
                                                    <td className="px-4 py-3">
                                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${(risk.score || 0) >= 15 ? 'bg-rose-50 text-rose-700' : (risk.score || 0) >= 8 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                                                            {risk.score}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-3 text-slate-600">{risk.status}</td>
                                                    <td className="px-4 py-3 text-slate-600">{risk.owner_details?.username || 'Unassigned'}</td>
                                                    <td className="px-4 py-3 text-slate-500">{risk.due_date || '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                );
            })()}

            {/* Tab 6: Custom Report Builder & Scheduled Reports */}
            {activeTab === 'custom' && (
                <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                        <h3 className="font-bold text-slate-900">Custom Report Builder</h3>
                        <p className="text-xs text-slate-500">Save a custom metric report configuration or schedule recurring delivery.</p>
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                const fd = new FormData(e.target);
                                const name = fd.get('name');
                                const metric = fd.get('metric');
                                const frequency = fd.get('frequency');
                                const email = fd.get('email');
                                if (frequency && !email) {
                                    showToast('Add a recipient email to schedule this report', 'error');
                                    return;
                                }
                                try {
                                    await api.post('/projects/reports/', {
                                        name,
                                        report_type: 'Custom',
                                        config: { metric, project_id: selectedProjectId || 'all' }
                                    });
                                    if (frequency && email) {
                                        await api.post('/projects/scheduled-reports/', {
                                            name,
                                            frequency,
                                            recipients: [email],
                                            report_config: { metric, project_id: selectedProjectId || 'all' }
                                        });
                                    }
                                    showToast(
                                        frequency && email ? 'Custom report saved & scheduled!' : 'Custom report saved!',
                                        'success',
                                    );
                                    e.target.reset();
                                    fetchScheduledReports();
                                } catch (err) {
                                    showToast('Failed to save report', 'error');
                                }
                            }}
                            className="space-y-3"
                        >
                            <input name="name" required placeholder="Report Name (e.g. Weekly Velocity)" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
                            <select name="metric" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
                                <option value="velocity">Sprint Velocity</option>
                                <option value="sla_compliance">Ticket SLA Compliance</option>
                                <option value="workload">Team Workload</option>
                                <option value="time_logged">Time Logged</option>
                            </select>
                            <div className="grid grid-cols-2 gap-2">
                                <select name="frequency" className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
                                    <option value="">No Schedule (Save Only)</option>
                                    <option value="DAILY">Daily Digest</option>
                                    <option value="WEEKLY">Weekly</option>
                                    <option value="MONTHLY">Monthly</option>
                                </select>
                                <input name="email" type="email" placeholder="Recipient email" className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
                            </div>
                            <button type="submit" className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold">
                                Save & Schedule Report
                            </button>
                        </form>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                        <h3 className="font-bold text-slate-900">AI Executive Report Generator</h3>
                        <p className="text-xs text-slate-500">Generate an executive summary of current KPIs using the AI assistant.</p>
                        <button
                            onClick={async () => {
                                try {
                                    const res = await api.post('/ai/summarize/', {
                                        text: `KPIs: ${JSON.stringify(kpis || {})}\nProjects: ${projectHealth.length} tracked`
                                    });
                                    showToast(res.data?.summary || 'Report generated!', 'success');
                                } catch (err) {
                                    showToast('Failed to generate AI summary.', 'error');
                                }
                            }}
                            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold"
                        >
                            Generate AI Report
                        </button>
                    </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-6">
                    <div className="flex items-center justify-between mb-4">
                        <div>
                            <h3 className="font-bold text-slate-900">Scheduled Reports</h3>
                            <p className="text-xs text-slate-500">
                                Active schedules send by email when due. Use the server command <code>manage.py send_scheduled_reports</code> on a timer.
                            </p>
                        </div>
                        <button
                            onClick={fetchScheduledReports}
                            className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5"
                        >
                            <RefreshCw size={13} /> Refresh
                        </button>
                    </div>
                    {scheduledReports.length === 0 ? (
                        <p className="text-sm text-slate-500 italic">No scheduled reports yet.</p>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {scheduledReports.map(report => (
                                <div key={report.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="font-semibold text-sm text-slate-900">{report.name}</span>
                                            <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">{report.frequency}</span>
                                            {!report.is_active && (
                                                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-700">Inactive</span>
                                            )}
                                        </div>
                                        <p className="text-xs text-slate-500 mt-1">
                                            To: {(report.recipients || []).join(', ') || 'No recipients'} · Metric: {report.report_config?.metric || 'workload'} · Last sent: {report.last_run_at ? new Date(report.last_run_at).toLocaleString() : 'Never'}
                                        </p>
                                    </div>
                                    <button
                                        onClick={() => sendScheduledReportNow(report)}
                                        disabled={report.id === sendingReportId || !(report.recipients || []).length}
                                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                                    >
                                        {report.id === sendingReportId ? 'Sending...' : 'Send now'}
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
                </div>
            )}

            {/* Tab 6: Time & Productivity Reports */}
            {activeTab === 'time' && (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="bg-white p-5 rounded-lg border border-slate-200">
                            <p className="text-xs font-semibold text-slate-500 uppercase">Total Logged Hours</p>
                            <p className="text-[20px] font-semibold text-slate-900 mt-1">
                                {Number(timeStats?.total_hours || timeEntries.reduce((s, e) => s + Number(e.hours || 0), 0)).toFixed(1)} hrs
                            </p>
                        </div>
                        <div className="bg-white p-5 rounded-lg border border-slate-200">
                            <p className="text-xs font-semibold text-slate-500 uppercase">Billable Hours</p>
                            <p className="text-[20px] font-semibold text-emerald-600 mt-1">
                                {Number(timeStats?.billable_hours || timeEntries.filter(e => e.is_billable).reduce((s, e) => s + Number(e.hours || 0), 0)).toFixed(1)} hrs
                            </p>
                        </div>
                        <div className="bg-white p-5 rounded-lg border border-slate-200">
                            <p className="text-xs font-semibold text-slate-500 uppercase">Time Entries</p>
                            <p className="text-[20px] font-semibold text-indigo-600 mt-1">{timeEntries.length}</p>
                        </div>
                    </div>

                    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                            <h3 className="font-bold text-slate-900 text-sm">Logged Time Breakdown</h3>
                            <span className="text-xs text-slate-500">Showing latest {Math.min(timeEntries.length, 30)} entries</span>
                        </div>
                        {timeEntries.length === 0 ? (
                            <div className="p-10 text-center text-sm text-slate-500">No time entries logged yet.</div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm text-left">
                                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                                        <tr>
                                            <th className="px-4 py-3">User</th>
                                            <th className="px-4 py-3">Task / Description</th>
                                            <th className="px-4 py-3">Date</th>
                                            <th className="px-4 py-3">Hours</th>
                                            <th className="px-4 py-3">Billable</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {Array.isArray(timeEntries) && timeEntries.slice(0, 30).map(entry => (
                                            <tr key={entry.id} className="hover:bg-slate-50">
                                                <td className="px-4 py-3 font-medium text-slate-800">{entry.user_details?.username || `User #${entry.user}`}</td>
                                                <td className="px-4 py-3 text-slate-600">{entry.description || entry.task_title || 'Time log'}</td>
                                                <td className="px-4 py-3 text-slate-500">{entry.date}</td>
                                                <td className="px-4 py-3 font-mono font-bold text-slate-900">{Number(entry.hours || 0).toFixed(2)}h</td>
                                                <td className="px-4 py-3">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${entry.is_billable ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                                        {entry.is_billable ? 'Billable' : 'Internal'}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default Reports;

