import { useState, useEffect } from 'react';
import {
    Plus, Trash2, LayoutGrid, CheckCircle2, Clock, AlertTriangle, BarChart3,
    Save, X, Pencil
} from 'lucide-react';
import api from '../services/api';
import Breadcrumbs from '../components/Breadcrumbs';

const PRESET_WIDGETS = [
    { id: 'task_status', title: 'Task Completion Overview', icon: CheckCircle2 },
    { id: 'sla_health', title: 'Ticket SLA Compliance', icon: AlertTriangle },
    { id: 'project_counts', title: 'Active Projects Summary', icon: BarChart3 },
    { id: 'time_summary', title: 'Logged Hours Snapshot', icon: Clock },
];

const COLORS = {
    indigo: { label: 'Indigo', hex: '#3B54D6' },
    emerald: { label: 'Emerald', hex: '#10B981' },
    amber: { label: 'Amber', hex: '#F59E0B' },
    rose: { label: 'Rose', hex: '#E11D48' },
    sky: { label: 'Sky', hex: '#0EA5E9' },
};

const DONUT_COLORS = [
    '#3B54D6', '#10B981', '#F59E0B', '#E11D48', '#0EA5E9', '#8B5CF6', '#64748B',
];

const CHART_TYPES = [
    { id: 'number', label: 'Big number' },
    { id: 'bar', label: 'Bar chart' },
    { id: 'donut', label: 'Donut chart' },
];

const readField = (item, path) => path.split('.').reduce(
    (value, part) => (value === null || value === undefined ? value : value[part]),
    item,
);

const formatLabel = (value) => {
    const text = String(value).replace(/_/g, ' ').trim();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Not set';
};

const groupRows = (items, field) => {
    const counts = new Map();
    (items || []).forEach((item) => {
        const raw = readField(item, field);
        const label = raw === null || raw === undefined || raw === '' ? 'Not set' : formatLabel(raw);
        counts.set(label, (counts.get(label) || 0) + 1);
    });
    return Array.from(counts, ([label, value]) => ({ label, value }))
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
};

const METRICS = {
    tasks_by_status: {
        label: 'Tasks by status', kind: 'group',
        getRows: (stats) => groupRows(stats.tasks, 'status'),
    },
    tasks_by_priority: {
        label: 'Tasks by priority', kind: 'group',
        getRows: (stats) => groupRows(stats.tasks, 'priority'),
    },
    tasks_by_assignee: {
        label: 'Tasks by assignee', kind: 'group',
        getRows: (stats) => groupRows(stats.tasks, 'assigned_to_details.username'),
    },
    tickets_by_status: {
        label: 'Tickets by status', kind: 'group',
        getRows: (stats) => groupRows(stats.tickets, 'status'),
    },
    projects_by_status: {
        label: 'Projects by status', kind: 'group',
        getRows: (stats) => groupRows(stats.projects, 'status'),
    },
    task_completion: {
        label: 'Task completion rate', kind: 'value',
        getValue: (stats) => {
            const done = stats.tasks.filter((task) => task.status === 'DONE').length;
            const total = stats.tasks.length;
            return total ? `${Math.round((done / total) * 100)}%` : '0%';
        },
    },
    open_tickets: {
        label: 'Open tickets', kind: 'value',
        getValue: (stats) => stats.tickets.filter((ticket) => ticket.status === 'OPEN').length,
    },
    logged_hours: {
        label: 'Logged hours this week', kind: 'value',
        getValue: (stats) => stats.timeStats?.week_formatted || '0h 0m',
    },
};

const DEFAULT_PRESET_IDS = PRESET_WIDGETS.map((widget) => widget.id);

const blankWidgetForm = () => ({
    title: '',
    metric: 'tasks_by_status',
    chart_type: 'bar',
    color: 'indigo',
});

const listFrom = (response) => {
    const data = response?.data;
    return Array.isArray(data) ? data : (data?.results || []);
};

const INPUT_CLASS = 'w-full px-3 py-1.5 border rounded text-xs bg-white';
const CARD_CLASS = 'bg-white border border-[#E3E6EB] rounded-lg p-5 shadow-sm';

const BuilderField = ({ label, children }) => (
    <div>
        <label className="block text-[11px] font-semibold text-slate-600 mb-1">{label}</label>
        {children}
    </div>
);

const CustomDashboard = () => {
    const [widgets, setWidgets] = useState(DEFAULT_PRESET_IDS);
    const [customWidgets, setCustomWidgets] = useState([]);
    const [savedLayouts, setSavedLayouts] = useState([]);
    const [layoutName, setLayoutName] = useState('My Custom Dashboard');
    const [stats, setStats] = useState({ tasks: [], tickets: [], projects: [], timeStats: null });
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [showBuilder, setShowBuilder] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [widgetForm, setWidgetForm] = useState(blankWidgetForm());
    const [builderError, setBuilderError] = useState('');

    useEffect(() => {
        Promise.allSettled([
            api.get('/projects/tasks/'),
            api.get('/tickets/tickets/'),
            api.get('/projects/projects/'),
            api.get('/timetracking/entries/stats/'),
            api.get('/projects/reports/'),
        ]).then(([tRes, tkRes, pRes, tmRes, rRes]) => {
            setStats({
                tasks: tRes.status === 'fulfilled' ? listFrom(tRes.value) : [],
                tickets: tkRes.status === 'fulfilled' ? listFrom(tkRes.value) : [],
                projects: pRes.status === 'fulfilled' ? listFrom(pRes.value) : [],
                timeStats: tmRes.status === 'fulfilled' ? tmRes.value.data : null,
            });
            if (rRes.status === 'fulfilled') {
                setSavedLayouts(
                    listFrom(rRes.value).filter((report) => report.report_type === 'DASHBOARD'),
                );
            }
        });
    }, []);

    const doneTasks = stats.tasks.filter((task) => task.status === 'DONE').length;
    const breachedTickets = stats.tickets.filter((ticket) => ticket.sla_breached).length;
    const selectedMetric = METRICS[widgetForm.metric] || METRICS.tasks_by_status;

    const addPresetWidget = (id) => {
        if (!widgets.includes(id)) setWidgets([...widgets, id]);
    };

    const removePresetWidget = (id) => {
        setWidgets(widgets.filter((widget) => widget !== id));
    };

    const cancelBuilder = () => {
        setShowBuilder(false);
        setEditingId(null);
        setWidgetForm(blankWidgetForm());
        setBuilderError('');
    };

    const startNewWidget = () => {
        setEditingId(null);
        setWidgetForm(blankWidgetForm());
        setBuilderError('');
        setShowBuilder(true);
    };

    const startEditWidget = (widget) => {
        setEditingId(widget.id);
        setWidgetForm({
            title: widget.title,
            metric: widget.metric,
            chart_type: widget.chart_type || 'bar',
            color: widget.color || 'indigo',
        });
        setBuilderError('');
        setShowBuilder(true);
    };

    const handleWidgetSubmit = (event) => {
        event.preventDefault();
        const title = widgetForm.title.trim();
        if (!title) {
            setBuilderError('Enter a widget title.');
            return;
        }
        const metric = METRICS[widgetForm.metric];
        const widget = {
            id: editingId || `custom-${Date.now()}`,
            title: title.slice(0, 120),
            metric: widgetForm.metric,
            chart_type: metric.kind === 'value' ? 'number' : widgetForm.chart_type,
            color: widgetForm.color,
        };
        if (editingId) {
            setCustomWidgets((prev) => prev.map((item) => (item.id === editingId ? widget : item)));
        } else {
            setCustomWidgets((prev) => [...prev, widget]);
        }
        cancelBuilder();
    };

    const removeCustomWidget = (id) => {
        setCustomWidgets((prev) => prev.filter((widget) => widget.id !== id));
    };

    const loadLayout = (layoutId) => {
        const found = savedLayouts.find((layout) => String(layout.id) === String(layoutId));
        if (!found) return;
        const config = found.config || {};
        setWidgets(
            Array.isArray(config.widgets)
                ? config.widgets.filter((id) => DEFAULT_PRESET_IDS.includes(id))
                : [],
        );
        setCustomWidgets(Array.isArray(config.custom_widgets) ? config.custom_widgets : []);
        setLayoutName(found.name || 'My Custom Dashboard');
        setSaveError('');
    };

    const handleSaveLayout = async () => {
        setSaving(true);
        setSaveError('');
        try {
            const res = await api.post('/projects/reports/', {
                name: layoutName || 'Custom Dashboard',
                report_type: 'DASHBOARD',
                description: 'Custom widget grid layout',
                config: { widgets, custom_widgets: customWidgets },
            });
            setSavedLayouts((prev) => [res.data, ...prev]);
        } catch (err) {
            setSaveError(err.response?.data?.config || 'Could not save the dashboard layout.');
        } finally {
            setSaving(false);
        }
    };

    const renderCustomWidgetBody = (widget) => {
        const metric = METRICS[widget.metric];
        if (!metric) {
            return <p className="text-xs text-[#697180]">Unknown widget metric.</p>;
        }
        if (metric.kind === 'value') {
            return (
                <div className="space-y-2">
                    <p className="text-[22px] font-semibold">{metric.getValue(stats)}</p>
                    <p className="text-xs text-[#697180]">{metric.label}</p>
                </div>
            );
        }
        const rows = metric.getRows(stats);
        if (!rows.length) {
            return <p className="text-xs text-[#697180]">No data yet.</p>;
        }
        const color = COLORS[widget.color]?.hex || COLORS.indigo.hex;
        if (widget.chart_type === 'number') {
            const total = rows.reduce((sum, row) => sum + row.value, 0);
            return (
                <div className="space-y-2">
                    <p className="text-[22px] font-semibold">{total}</p>
                    <p className="text-xs text-[#697180]">{metric.label}</p>
                </div>
            );
        }
        if (widget.chart_type === 'donut') {
            const total = rows.reduce((sum, row) => sum + row.value, 0) || 1;
            const palette = [
                color,
                ...DONUT_COLORS.filter((hex) => hex.toLowerCase() !== color.toLowerCase()),
            ];
            let cursor = 0;
            const segments = rows.map((row, index) => {
                const start = cursor;
                cursor += (row.value / total) * 360;
                return `${palette[index % palette.length]} ${start}deg ${cursor}deg`;
            }).join(', ');
            return (
                <div className="flex items-center gap-4">
                    <div
                        className="w-24 h-24 rounded-full shrink-0"
                        style={{ background: `conic-gradient(${segments})` }}
                        aria-label={`${metric.label} donut chart`}
                    />
                    <div className="space-y-1 text-xs min-w-0 flex-1">
                        {rows.map((row, index) => (
                            <div key={row.label} className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 min-w-0 text-[#697180]">
                                    <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: palette[index % palette.length] }}
                                    />
                                    <span className="truncate">{row.label}</span>
                                </span>
                                <span className="font-semibold text-[#1B1F27]">{row.value}</span>
                            </div>
                        ))}
                    </div>
                </div>
            );
        }
        const max = Math.max(...rows.map((row) => row.value), 1);
        return (
            <div className="space-y-2.5">
                {rows.map((row) => (
                    <div key={row.label}>
                        <div className="flex justify-between text-xs mb-1">
                            <span className="text-[#1B1F27] font-medium">{row.label}</span>
                            <span className="text-[#697180]">{row.value}</span>
                        </div>
                        <div className="h-2 rounded bg-[#EEF0F4] overflow-hidden">
                            <div
                                className="h-full rounded"
                                style={{
                                    width: `${Math.round((row.value / max) * 100)}%`,
                                    backgroundColor: color,
                                }}
                            />
                        </div>
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div className="p-6 max-w-7xl mx-auto space-y-6 font-sans text-[#1B1F27]">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Dashboard builder' }]} />
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-[20px] font-semibold flex items-center gap-2">
                        <LayoutGrid className="text-[#3B54D6]" /> Custom Dashboard Builder
                    </h1>
                    <p className="text-sm text-[#697180]">Configure and save your personalized KPI widgets</p>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        type="text"
                        value={layoutName}
                        onChange={(e) => setLayoutName(e.target.value)}
                        className="px-3 py-1.5 border border-[#E3E6EB] rounded text-sm bg-white"
                        placeholder="Dashboard name"
                    />
                    <button
                        onClick={handleSaveLayout}
                        disabled={saving}
                        className="px-4 py-1.5 bg-[#3B54D6] hover:bg-[#026AA7] text-white rounded text-sm font-semibold flex items-center gap-1.5"
                    >
                        <Save size={14} /> {saving ? 'Saving...' : 'Save Layout'}
                    </button>
                </div>
            </div>
            {saveError && <p className="text-xs text-rose-600">{saveError}</p>}

            {/* Widget Palette */}
            <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase text-[#697180] mr-2">Add Widget:</span>
                {PRESET_WIDGETS.map(w => (
                    <button
                        key={w.id}
                        onClick={() => addPresetWidget(w.id)}
                        disabled={widgets.includes(w.id)}
                        className="px-3 py-1.5 border border-[#E3E6EB] rounded text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F6F7F9] disabled:opacity-40"
                    >
                        <Plus size={12} /> {w.title}
                    </button>
                ))}
                <button
                    onClick={startNewWidget}
                    className="px-3 py-1.5 border border-[#3B54D6] text-[#3B54D6] rounded text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F2F5FF]"
                >
                    <Plus size={12} /> New custom widget
                </button>
                {savedLayouts.length > 0 && (
                    <select
                        onChange={(e) => loadLayout(e.target.value)}
                        className="ml-auto px-3 py-1.5 border border-[#E3E6EB] rounded text-xs bg-white"
                        defaultValue=""
                    >
                        <option value="" disabled>Load Saved Layout...</option>
                        {savedLayouts.map(l => (
                            <option key={l.id} value={l.id}>{l.name}</option>
                        ))}
                    </select>
                )}
            </div>

            {showBuilder && (
                <form onSubmit={handleWidgetSubmit} className="bg-white border border-[#E3E6EB] rounded-lg p-4 space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="font-bold text-sm">{editingId ? 'Edit custom widget' : 'Build a custom widget'}</h3>
                        <button type="button" onClick={cancelBuilder} className="text-[#697180] hover:text-[#1B1F27]" aria-label="Close widget builder">
                            <X size={16} />
                        </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <BuilderField label="Widget title">
                            <input
                                type="text"
                                value={widgetForm.title}
                                onChange={(e) => setWidgetForm({ ...widgetForm, title: e.target.value })}
                                placeholder="e.g. Tasks by status"
                                maxLength={120}
                                className={INPUT_CLASS}
                            />
                        </BuilderField>
                        <BuilderField label="Metric">
                            <select
                                value={widgetForm.metric}
                                onChange={(e) => {
                                    const nextMetric = METRICS[e.target.value];
                                    setWidgetForm({
                                        ...widgetForm,
                                        metric: e.target.value,
                                        chart_type: nextMetric?.kind === 'value' ? 'number' : widgetForm.chart_type,
                                    });
                                }}
                                className={INPUT_CLASS}
                            >
                                {Object.entries(METRICS).map(([id, metric]) => (
                                    <option key={id} value={id}>{metric.label}</option>
                                ))}
                            </select>
                        </BuilderField>
                        {selectedMetric.kind === 'group' && (
                            <BuilderField label="Chart type">
                                <select
                                    value={widgetForm.chart_type}
                                    onChange={(e) => setWidgetForm({ ...widgetForm, chart_type: e.target.value })}
                                    className={INPUT_CLASS}
                                >
                                    {CHART_TYPES.map((type) => (
                                        <option key={type.id} value={type.id}>{type.label}</option>
                                    ))}
                                </select>
                            </BuilderField>
                        )}
                        {selectedMetric.kind === 'group' && widgetForm.chart_type !== 'number' && (
                            <BuilderField label="Chart color">
                                <select
                                    value={widgetForm.color}
                                    onChange={(e) => setWidgetForm({ ...widgetForm, color: e.target.value })}
                                    className={INPUT_CLASS}
                                >
                                    {Object.entries(COLORS).map(([id, color]) => (
                                        <option key={id} value={id}>{color.label}</option>
                                    ))}
                                </select>
                            </BuilderField>
                        )}
                    </div>
                    {builderError && <p className="text-xs text-rose-600">{builderError}</p>}
                    <div className="flex justify-end gap-2">
                        <button type="button" onClick={cancelBuilder} className="px-3 py-1.5 border rounded text-xs font-semibold text-[#697180] hover:bg-[#F6F7F9]">
                            Cancel
                        </button>
                        <button type="submit" className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-semibold">
                            {editingId ? 'Update widget' : 'Add widget'}
                        </button>
                    </div>
                </form>
            )}

            {/* Widget Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {widgets.map(wId => {
                    const meta = PRESET_WIDGETS.find(w => w.id === wId);
                    if (!meta) return null;
                    const Icon = meta.icon;
                    return (
                        <div key={wId} className={CARD_CLASS}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="font-bold text-sm flex items-center gap-2">
                                    <Icon size={16} className="text-[#3B54D6]" /> {meta.title}
                                </h3>
                                <button onClick={() => removePresetWidget(wId)} className="text-[#697180] hover:text-rose-600" aria-label={`Remove ${meta.title}`}>
                                    <Trash2 size={14} />
                                </button>
                            </div>
                            {wId === 'task_status' && (
                                <div className="space-y-2">
                                    <p className="text-[22px] font-semibold">{doneTasks} / {stats.tasks.length}</p>
                                    <p className="text-xs text-[#697180]">Tasks completed across accessible projects</p>
                                </div>
                            )}
                            {wId === 'sla_health' && (
                                <div className="space-y-2">
                                    <p className="text-[22px] font-semibold">{stats.tickets.length - breachedTickets} / {stats.tickets.length}</p>
                                    <p className="text-xs text-[#697180]">Tickets within SLA ({breachedTickets} breached)</p>
                                </div>
                            )}
                            {wId === 'project_counts' && (
                                <div className="space-y-2">
                                    <p className="text-[22px] font-semibold">{stats.projects.length}</p>
                                    <p className="text-xs text-[#697180]">Active projects in workspace</p>
                                </div>
                            )}
                            {wId === 'time_summary' && (
                                <div className="space-y-2">
                                    <p className="text-[22px] font-semibold">{stats.timeStats?.week_formatted || '0h 0m'}</p>
                                    <p className="text-xs text-[#697180]">Logged this week ({stats.timeStats?.today_formatted || '0h 0m'} today)</p>
                                </div>
                            )}
                        </div>
                    );
                })}
                {customWidgets.map(widget => (
                    <div key={widget.id} className={CARD_CLASS}>
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="font-bold text-sm flex items-center gap-2">
                                <BarChart3 size={16} className="text-[#3B54D6]" /> {widget.title}
                            </h3>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => startEditWidget(widget)}
                                    className="text-[#697180] hover:text-[#3B54D6]"
                                    aria-label={`Edit ${widget.title}`}
                                >
                                    <Pencil size={14} />
                                </button>
                                <button
                                    onClick={() => removeCustomWidget(widget.id)}
                                    className="text-[#697180] hover:text-rose-600"
                                    aria-label={`Remove ${widget.title}`}
                                >
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        </div>
                        {renderCustomWidgetBody(widget)}
                    </div>
                ))}
            </div>
        </div>
    );
};

export default CustomDashboard;
