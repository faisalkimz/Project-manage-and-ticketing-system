import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
    AlertTriangle, BarChart3, Briefcase, CheckCircle2, ChevronRight, Clock,
    Layers, Target, Users,
} from 'lucide-react';
import api from '../services/api';
import { Skeleton } from '../components/Skeleton';
import Breadcrumbs from '../components/Breadcrumbs';

const HEALTH = {
    HEALTHY: { label: 'On track', cls: 'bg-green-100 text-green-700' },
    AT_RISK: { label: 'At risk', cls: 'bg-amber-100 text-amber-700' },
    OFF_TRACK: { label: 'Off track', cls: 'bg-red-100 text-red-700' },
};

const unwrap = (data) => Array.isArray(data) ? data : (data?.results || []);
const formatNumber = (value) => Number(value || 0).toLocaleString(undefined, {
    maximumFractionDigits: 0,
});

const PortfolioReports = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const [portfolios, setPortfolios] = useState([]);
    const [programs, setPrograms] = useState([]);
    const [scope, setScope] = useState(searchParams.get('program') ? 'program' : 'portfolio');
    const [selectedId, setSelectedId] = useState(
        searchParams.get('program') || searchParams.get('portfolio') || ''
    );
    const [report, setReport] = useState(null);
    const [loadingLists, setLoadingLists] = useState(true);
    const [loadingReport, setLoadingReport] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        Promise.all([
            api.get('/projects/portfolios/'),
            api.get('/projects/programs/'),
        ]).then(([portfolioRes, programRes]) => {
            if (!active) return;
            setPortfolios(unwrap(portfolioRes.data));
            setPrograms(unwrap(programRes.data));
        }).catch(() => {
            if (active) setError('Could not load portfolios and programs.');
        }).finally(() => {
            if (active) setLoadingLists(false);
        });
        return () => { active = false; };
    }, []);

    useEffect(() => {
        if (loadingLists) return;
        const list = scope === 'portfolio' ? portfolios : programs;
        const otherList = scope === 'portfolio' ? programs : portfolios;
        if (list.length === 0) {
            if (otherList.length > 0) {
                setScope(scope === 'portfolio' ? 'program' : 'portfolio');
                setSelectedId('');
                return;
            }
            setSelectedId('');
            setReport(null);
            return;
        }
        if (!list.some(item => String(item.id) === String(selectedId))) {
            setSelectedId(String(list[0].id));
        }
    }, [loadingLists, scope, portfolios, programs, selectedId]);

    useEffect(() => {
        if (!selectedId) {
            setReport(null);
            return;
        }
        let cancelled = false;
        setLoadingReport(true);
        setError('');
        const url = scope === 'portfolio'
            ? `/projects/portfolios/${selectedId}/report/`
            : `/projects/programs/${selectedId}/report/`;
        api.get(url)
            .then(res => { if (!cancelled) setReport(res.data); })
            .catch(err => {
                if (cancelled) return;
                setReport(null);
                setError(err.response?.data?.detail || 'Could not load this report.');
            })
            .finally(() => { if (!cancelled) setLoadingReport(false); });
        return () => { cancelled = true; };
    }, [scope, selectedId]);

    const changeScope = (nextScope) => {
        setScope(nextScope);
        setSelectedId('');
        setReport(null);
        setError('');
        setSearchParams({}, { replace: true });
    };

    const chooseEntity = (id) => {
        setSelectedId(String(id));
        setSearchParams(
            scope === 'portfolio' ? { portfolio: id } : { program: id },
            { replace: true }
        );
    };

    const openProgramReport = (programId) => {
        setScope('program');
        setSelectedId(String(programId));
        setSearchParams({ program: programId }, { replace: true });
    };

    const entities = scope === 'portfolio' ? portfolios : programs;
    const selectedEntity = entities.find(item => String(item.id) === String(selectedId));

    return (
        <div className="max-w-6xl mx-auto px-4 md:px-8 py-8">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Portfolio reports' }]} />
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                <div>
                    <h1 className="text-[22px] font-semibold text-[#1B1F27] flex items-center gap-2">
                        <BarChart3 size={22} className="text-[#3B54D6]" />
                        Portfolio &amp; program reports
                    </h1>
                    <p className="text-sm text-[#697180] mt-1">
                        Compare progress, tasks and budgets across linked projects.
                    </p>
                </div>
                <Link to="/portfolios" className="trello-btn">
                    <Layers size={14} /> Portfolios &amp; programs
                </Link>
            </div>

            <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm mb-6">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex bg-[#F6F7F9] border border-[#E3E6EB] rounded p-1">
                        <button
                            type="button"
                            onClick={() => changeScope('portfolio')}
                            className={`px-3 h-8 rounded text-xs font-bold transition-colors ${
                                scope === 'portfolio'
                                    ? 'bg-white text-[#3B54D6] shadow-sm'
                                    : 'text-[#697180] hover:text-[#1B1F27]'
                            }`}
                        >
                            Portfolio
                        </button>
                        <button
                            type="button"
                            onClick={() => changeScope('program')}
                            className={`px-3 h-8 rounded text-xs font-bold transition-colors ${
                                scope === 'program'
                                    ? 'bg-white text-[#3B54D6] shadow-sm'
                                    : 'text-[#697180] hover:text-[#1B1F27]'
                            }`}
                        >
                            Program
                        </button>
                    </div>

                    {entities.length > 0 && (
                        <select
                            value={selectedId}
                            onChange={(e) => chooseEntity(e.target.value)}
                            className="h-9 px-3 rounded border border-[#D5D9E0] bg-white text-sm text-[#1B1F27] min-w-[220px]"
                            aria-label={scope === 'portfolio' ? 'Choose portfolio' : 'Choose program'}
                        >
                            {entities.map(item => (
                                <option key={item.id} value={item.id}>{item.name}</option>
                            ))}
                        </select>
                    )}

                    {selectedEntity && scope === 'portfolio' && (
                        <Link
                            to={`/portfolios/${selectedEntity.id}`}
                            className="text-xs font-bold text-[#3B54D6] hover:underline ml-auto inline-flex items-center gap-1"
                        >
                            Open portfolio <ChevronRight size={14} />
                        </Link>
                    )}
                </div>
            </div>

            {error && (
                <div className="bg-[#FBEAE7] border border-[#E8B8AF] rounded px-4 py-3 text-sm text-[#9E3523] mb-6">
                    {error}
                </div>
            )}

            {loadingLists ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)}
                </div>
            ) : portfolios.length === 0 && programs.length === 0 ? (
                <div className="bg-white border border-dashed border-[#E3E6EB] rounded-lg p-12 text-center">
                    <Layers size={40} className="mx-auto mb-3 text-[#C9CFD9]" />
                    <h2 className="text-base font-semibold text-[#1B1F27]">No portfolios or programs yet</h2>
                    <p className="text-sm text-[#697180] mt-1 mb-5">
                        Create a portfolio or program and link projects to see a cross-project report.
                    </p>
                    <Link to="/portfolios" className="trello-btn trello-btn-primary">
                        Go to portfolios
                    </Link>
                </div>
            ) : loadingReport || !report ? (
                <div className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)}
                    </div>
                    <Skeleton className="h-56" />
                </div>
            ) : (
                <div className="space-y-6">
                    <div>
                        <h2 className="text-lg font-semibold text-[#1B1F27]">{report.name}</h2>
                        <p className="text-sm text-[#697180]">
                            {report.scope === 'portfolio' ? 'Portfolio' : 'Program'}
                            {report.portfolio_name && report.scope === 'program' && ` · ${report.portfolio_name}`}
                            {report.owner?.username && ` · Owner: ${report.owner.username}`}
                        </p>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                            <Briefcase size={17} className="text-[#3B54D6] mb-2" />
                            <p className="text-2xl font-bold text-[#1B1F27]">{report.total_projects}</p>
                            <p className="text-xs text-[#697180]">Projects</p>
                        </div>
                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                            <CheckCircle2 size={17} className="text-[#2F9E63] mb-2" />
                            <p className="text-2xl font-bold text-[#1B1F27]">{report.completion_rate}%</p>
                            <p className="text-xs text-[#697180]">Completion</p>
                        </div>
                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                            <BarChart3 size={17} className="text-[#697180] mb-2" />
                            <p className="text-2xl font-bold text-[#1B1F27]">{report.total_tasks}</p>
                            <p className="text-xs text-[#697180]">Tasks ({report.completed_tasks} done)</p>
                        </div>
                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                            <Clock size={17} className="text-[#B43E34] mb-2" />
                            <p className="text-2xl font-bold text-[#1B1F27]">{report.overdue_tasks}</p>
                            <p className="text-xs text-[#697180]">Overdue</p>
                        </div>
                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                            <Target size={17} className="text-[#443B8E] mb-2" />
                            <p className="text-2xl font-bold text-[#1B1F27]">{formatNumber(report.total_budget)}</p>
                            <p className="text-xs text-[#697180]">Total budget</p>
                        </div>
                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                            <Users size={17} className="text-[#697180] mb-2" />
                            <p className="text-2xl font-bold text-[#1B1F27]">{report.unique_members}</p>
                            <p className="text-xs text-[#697180]">People</p>
                        </div>
                    </div>

                    <div className="bg-white border border-[#E3E6EB] rounded-lg p-5 shadow-sm">
                        <h3 className="text-sm font-semibold text-[#1B1F27] mb-3">Project health</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {['HEALTHY', 'AT_RISK', 'OFF_TRACK'].map(key => (
                                <div key={key} className="flex items-center justify-between bg-[#FBFBFC] border border-[#E3E6EB] rounded px-4 py-3">
                                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold ${HEALTH[key].cls}`}>
                                        {key === 'HEALTHY' ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                                        {HEALTH[key].label}
                                    </span>
                                    <span className="text-lg font-bold text-[#1B1F27]">
                                        {report.health_summary?.[key] || 0}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {report.scope === 'portfolio' && report.programs_summary?.length > 0 && (
                        <div className="bg-white border border-[#E3E6EB] rounded-lg p-5 shadow-sm">
                            <h3 className="text-sm font-semibold text-[#1B1F27] mb-3">Programs in this portfolio</h3>
                            <div className="flex flex-wrap gap-2">
                                {report.programs_summary.map(program => (
                                    <button
                                        key={program.id}
                                        type="button"
                                        onClick={() => openProgramReport(program.id)}
                                        className="px-3 py-2 rounded border border-[#E3E6EB] hover:border-[#3B54D6] hover:bg-[#F6F7F9] text-xs font-medium text-[#1B1F27] flex items-center gap-2 transition-colors"
                                    >
                                        <Target size={13} className="text-[#443B8E]" />
                                        {program.name}
                                        <span className="text-[#697180]">({program.project_count})</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="bg-white border border-[#E3E6EB] rounded-lg shadow-sm overflow-hidden">
                        <div className="px-5 py-4 border-b border-[#E3E6EB]">
                            <h3 className="text-sm font-semibold text-[#1B1F27]">Projects in this {report.scope}</h3>
                        </div>
                        {report.projects_summary?.length ? (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[720px] text-left">
                                    <thead className="bg-[#FBFBFC] border-b border-[#E3E6EB]">
                                        <tr>
                                            {['Project', 'Health', 'Status', 'Progress', 'Overdue', 'Budget', 'People'].map(head => (
                                                <th key={head} className="px-5 py-3 text-[10px] font-bold text-[#697180] uppercase tracking-wider">
                                                    {head}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E3E6EB]">
                                        {report.projects_summary.map(project => {
                                            const health = HEALTH[project.health_status] || HEALTH.HEALTHY;
                                            return (
                                                <tr key={project.id} className="hover:bg-[#F6F7F9] transition-colors">
                                                    <td className="px-5 py-3">
                                                        <Link to={`/projects/${project.id}`} className="flex items-center gap-2 group">
                                                            <span className="w-7 h-7 rounded bg-[#F0EDFB] text-[#443B8E] text-[10px] font-bold flex items-center justify-center shrink-0">
                                                                {(project.key || project.name?.[0] || 'P').slice(0, 3).toUpperCase()}
                                                            </span>
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-semibold text-[#1B1F27] group-hover:text-[#3B54D6] truncate">
                                                                    {project.name}
                                                                </p>
                                                                {project.program_name && (
                                                                    <p className="text-[11px] text-[#697180] truncate">{project.program_name}</p>
                                                                )}
                                                            </div>
                                                        </Link>
                                                    </td>
                                                    <td className="px-5 py-3">
                                                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold ${health.cls}`}>
                                                            {health.label}
                                                        </span>
                                                    </td>
                                                    <td className="px-5 py-3 text-xs font-medium text-[#697180]">
                                                        {project.status?.replace(/_/g, ' ')}
                                                    </td>
                                                    <td className="px-5 py-3 min-w-[150px]">
                                                        <div className="flex items-center gap-2">
                                                            <div className="flex-1 h-1.5 rounded-full bg-[#E3E6EB] overflow-hidden">
                                                                <div
                                                                    className="h-full rounded-full bg-[#3B54D6]"
                                                                    style={{ width: `${Math.min(100, project.completion_rate || 0)}%` }}
                                                                />
                                                            </div>
                                                            <span className="text-xs font-semibold text-[#1B1F27] tabular w-10 text-right">
                                                                {project.completion_rate || 0}%
                                                            </span>
                                                        </div>
                                                        <p className="text-[10px] text-[#697180] mt-1">
                                                            {project.done_count} of {project.task_count} tasks
                                                        </p>
                                                    </td>
                                                    <td className="px-5 py-3 text-sm font-semibold tabular text-[#B43E34]">
                                                        {project.overdue_count}
                                                    </td>
                                                    <td className="px-5 py-3 text-sm text-[#697180] tabular">
                                                        {formatNumber(project.budget)}
                                                    </td>
                                                    <td className="px-5 py-3 text-sm text-[#697180]">
                                                        {project.member_count}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="p-10 text-center text-sm text-[#697180]">
                                No projects are linked to this {report.scope} yet. Open a project settings to link a portfolio or program.
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default PortfolioReports;
