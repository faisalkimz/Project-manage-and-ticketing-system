import { useState, useEffect } from 'react';
import { AlertTriangle, Plus, Trash2, Wallet, Edit2 } from 'lucide-react';
import api from '../../services/api';

const RISK_STATUSES = ['OPEN', 'MITIGATING', 'ACCEPTED', 'CLOSED'];

const formatMoney = (value, currency) => {
    if (value === null || value === undefined || value === '') return '—';
    return `${currency || 'USD'} ${Number(value).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
};

const scoreColor = (score) => {
    if (score >= 15) return 'bg-rose-50 text-rose-700 border-rose-200';
    if (score >= 8) return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
};

export function RisksView({ project, openSettings, showToast }) {
    const [risks, setRisks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({
        title: '',
        description: '',
        probability: 3,
        impact: 3,
        status: 'OPEN',
        owner: '',
        due_date: '',
        mitigation_plan: '',
    });

    const fetchRisks = async () => {
        if (!project?.id) return;
        setLoading(true);
        try {
            const res = await api.get(`/projects/risks/?project_id=${project.id}`);
            const rows = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            setRisks(rows);
        } catch (err) {
            console.error('Failed to load risks', err);
            setRisks([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchRisks();
    }, [project?.id]);

    const handleCreate = async (e) => {
        e.preventDefault();
        if (!form.title.trim()) return;
        setSaving(true);
        try {
            await api.post('/projects/risks/', {
                project: project.id,
                title: form.title.trim(),
                description: form.description,
                probability: Number(form.probability),
                impact: Number(form.impact),
                status: form.status,
                owner: form.owner ? Number(form.owner) : null,
                due_date: form.due_date || null,
                mitigation_plan: form.mitigation_plan,
            });
            setForm({
                title: '',
                description: '',
                probability: 3,
                impact: 3,
                status: 'OPEN',
                owner: '',
                due_date: '',
                mitigation_plan: '',
            });
            showToast?.('Risk added', 'success');
            fetchRisks();
        } catch (err) {
            const data = err?.response?.data;
            const message = data?.detail || data?.error || (typeof data === 'object' ? Object.values(data || {})[0]?.[0] : null) || 'Failed to add risk';
            showToast?.(message, 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleStatusChange = async (risk, status) => {
        try {
            await api.patch(`/projects/risks/${risk.id}/`, { status });
            setRisks(prev => prev.map(r => (r.id === risk.id ? { ...r, status } : r)));
        } catch (err) {
            showToast?.('Failed to update risk', 'error');
        }
    };

    const handleDelete = async (risk) => {
        try {
            await api.delete(`/projects/risks/${risk.id}/`);
            setRisks(prev => prev.filter(r => r.id !== risk.id));
            showToast?.('Risk removed', 'success');
        } catch (err) {
            showToast?.('Failed to remove risk', 'error');
        }
    };

    const currency = project?.budget_currency || 'USD';
    const budget = project?.budget;
    const timeCost = project?.time_cost;
    const otherCost = project?.actual_cost;
    const actual = project?.total_actual_cost ?? otherCost;
    const remaining = budget !== null && budget !== undefined && actual !== null && actual !== undefined
        ? Number(budget) - Number(actual)
        : null;
    const members = project?.members_details || [];
    const openRisks = risks.filter(r => r.status !== 'CLOSED' && r.status !== 'ACCEPTED');
    const highRisks = openRisks.filter(r => r.score >= 15);

    return (
        <div className="flex-1 overflow-y-auto p-8 bg-white">
            <div className="max-w-6xl space-y-8">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h2 className="text-[20px] font-semibold text-[#1B1F27]">Risks & Budget</h2>
                        <p className="text-sm text-[#697180] mt-1">Stored project risks and the money plan for this project.</p>
                    </div>
                    <button onClick={openSettings} className="btn btn-secondary btn-sm">
                        <Edit2 size={13} /> Edit budget
                    </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                    <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold text-[#697180] uppercase">Budget</span>
                            <Wallet size={14} className="text-[#3B54D6]" />
                        </div>
                        <p className="text-[16px] font-semibold text-[#1B1F27]">{formatMoney(budget, currency)}</p>
                    </div>
                    <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold text-[#697180] uppercase">Billable time cost</span>
                            <Wallet size={14} className="text-[#697180]" />
                        </div>
                        <p className="text-[16px] font-semibold text-[#1B1F27]">{formatMoney(timeCost, currency)}</p>
                        <p className="text-[10px] text-[#697180] mt-0.5">
                            Rate: {project?.hourly_rate ? formatMoney(project.hourly_rate, currency) + '/h' : 'not set'}
                        </p>
                    </div>
                    <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold text-[#697180] uppercase">Other costs</span>
                            <Wallet size={14} className="text-[#697180]" />
                        </div>
                        <p className="text-[16px] font-semibold text-[#1B1F27]">{formatMoney(otherCost, currency)}</p>
                    </div>
                    <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold text-[#697180] uppercase">Actual cost</span>
                            <Wallet size={14} className="text-[#697180]" />
                        </div>
                        <p className="text-[16px] font-semibold text-[#1B1F27]">{formatMoney(actual, currency)}</p>
                    </div>
                    <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold text-[#697180] uppercase">Remaining</span>
                            <AlertTriangle size={14} className={remaining !== null && remaining < 0 ? 'text-rose-500' : 'text-emerald-500'} />
                        </div>
                        <p className={`text-[16px] font-semibold ${remaining !== null && remaining < 0 ? 'text-rose-600' : 'text-[#00875A]'}`}>
                            {formatMoney(remaining, currency)}
                        </p>
                    </div>
                </div>

                <section className="bg-white border border-[#E3E6EB] rounded-sm p-6 space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold text-[#1B1F27] uppercase tracking-widest flex items-center gap-2">
                            <AlertTriangle size={14} /> Risk register
                        </h3>
                        <div className="text-[11px] font-medium text-[#697180]">
                            {openRisks.length} open · {highRisks.length} high
                        </div>
                    </div>

                    <form onSubmit={handleCreate} className="space-y-3 border border-[#E3E6EB] rounded-sm p-4 bg-[#FBFBFC]">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input
                                type="text"
                                required
                                placeholder="Risk title"
                                value={form.title}
                                onChange={e => setForm({ ...form, title: e.target.value })}
                                className="px-3 py-2 border border-[#E3E6EB] rounded text-sm bg-white outline-none focus:border-[#3B54D6]"
                            />
                            <input
                                type="text"
                                placeholder="Short description"
                                value={form.description}
                                onChange={e => setForm({ ...form, description: e.target.value })}
                                className="px-3 py-2 border border-[#E3E6EB] rounded text-sm bg-white outline-none focus:border-[#3B54D6]"
                            />
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                            <label className="text-[11px] font-bold text-[#697180] uppercase">
                                Probability
                                <select
                                    value={form.probability}
                                    onChange={e => setForm({ ...form, probability: e.target.value })}
                                    className="mt-1 w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-xs font-medium normal-case bg-white outline-none focus:border-[#3B54D6]"
                                >
                                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                                </select>
                            </label>
                            <label className="text-[11px] font-bold text-[#697180] uppercase">
                                Impact
                                <select
                                    value={form.impact}
                                    onChange={e => setForm({ ...form, impact: e.target.value })}
                                    className="mt-1 w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-xs font-medium normal-case bg-white outline-none focus:border-[#3B54D6]"
                                >
                                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                                </select>
                            </label>
                            <label className="text-[11px] font-bold text-[#697180] uppercase">
                                Status
                                <select
                                    value={form.status}
                                    onChange={e => setForm({ ...form, status: e.target.value })}
                                    className="mt-1 w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-xs font-medium normal-case bg-white outline-none focus:border-[#3B54D6]"
                                >
                                    {RISK_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                            </label>
                            <label className="text-[11px] font-bold text-[#697180] uppercase">
                                Owner
                                <select
                                    value={form.owner}
                                    onChange={e => setForm({ ...form, owner: e.target.value })}
                                    className="mt-1 w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-xs font-medium normal-case bg-white outline-none focus:border-[#3B54D6]"
                                >
                                    <option value="">Unassigned</option>
                                    {members.map(m => (
                                        <option key={m.id} value={m.id}>{m.username}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="text-[11px] font-bold text-[#697180] uppercase">
                                Due date
                                <input
                                    type="date"
                                    value={form.due_date}
                                    onChange={e => setForm({ ...form, due_date: e.target.value })}
                                    className="mt-1 w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-xs font-medium bg-white outline-none focus:border-[#3B54D6]"
                                />
                            </label>
                        </div>
                        <div className="flex gap-3">
                            <input
                                type="text"
                                placeholder="Mitigation plan"
                                value={form.mitigation_plan}
                                onChange={e => setForm({ ...form, mitigation_plan: e.target.value })}
                                className="flex-1 px-3 py-2 border border-[#E3E6EB] rounded text-sm bg-white outline-none focus:border-[#3B54D6]"
                            />
                            <button
                                type="submit"
                                disabled={saving}
                                className="px-4 py-2 bg-[#3B54D6] text-white text-xs font-bold rounded hover:bg-[#4A62E0] disabled:opacity-50 flex items-center gap-1.5"
                            >
                                <Plus size={13} /> {saving ? 'Adding...' : 'Add risk'}
                            </button>
                        </div>
                    </form>

                    {loading ? (
                        <div className="text-sm text-[#697180] py-6 text-center">Loading risks...</div>
                    ) : risks.length === 0 ? (
                        <div className="text-center py-10 border-2 border-dashed border-[#E3E6EB] rounded-sm">
                            <AlertTriangle size={28} className="mx-auto text-[#E3E6EB] mb-2" />
                            <p className="text-xs text-[#697180]">No risks recorded for this project yet.</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-[#E3E6EB] border border-[#E3E6EB] rounded-sm">
                            {risks.map(risk => (
                                <div key={risk.id} className="p-3 flex flex-col md:flex-row md:items-center gap-3">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-sm font-bold text-[#1B1F27]">{risk.title}</span>
                                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${scoreColor(risk.score)}`}>
                                                Score {risk.score}
                                            </span>
                                            {risk.due_date && (
                                                <span className="text-[10px] font-medium text-[#697180]">Due {risk.due_date}</span>
                                            )}
                                            {risk.owner_details?.username && (
                                                <span className="text-[10px] font-medium text-[#697180]">Owner: {risk.owner_details.username}</span>
                                            )}
                                        </div>
                                        {risk.description && (
                                            <p className="text-xs text-[#4B5563] mt-1">{risk.description}</p>
                                        )}
                                        {risk.mitigation_plan && (
                                            <p className="text-xs text-[#697180] mt-1">Mitigation: {risk.mitigation_plan}</p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <select
                                            value={risk.status}
                                            onChange={e => handleStatusChange(risk, e.target.value)}
                                            className="px-2 py-1 border border-[#E3E6EB] rounded text-xs font-medium bg-white text-[#1B1F27] outline-none"
                                        >
                                            {RISK_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                                        </select>
                                        <button
                                            onClick={() => handleDelete(risk)}
                                            className="p-1 text-[#697180] hover:text-rose-600"
                                            title="Delete risk"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
