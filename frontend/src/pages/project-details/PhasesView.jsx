import { useCallback, useEffect, useState } from 'react';
import { Calendar, Flag, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import api from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';

const EMPTY_FORM = {
    name: '',
    description: '',
    start_date: '',
    end_date: '',
    status: 'PLANNED',
    order: 0,
};

const STATUS_STYLES = {
    PLANNED: 'bg-[#EEF0F4] text-[#4B5563]',
    ACTIVE: 'bg-[#EAEDFB] text-[#3B54D6]',
    COMPLETED: 'bg-[#E6F4EC] text-[#1F6B4A]',
};

function formatDate(value) {
    if (!value) return '';
    return new Date(`${value}T00:00:00`).toLocaleDateString();
}

function taskPhaseId(task) {
    return Number(task?.phase?.id ?? task?.phase ?? 0);
}

export default function PhasesView({ project, tasks = [], setSelectedTask, showToast, onPhasesChange }) {
    const { confirm } = useConfirm();
    const [phases, setPhases] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);

    const loadPhases = useCallback(async () => {
        if (!project?.id) return;
        setLoading(true);
        try {
            const res = await api.get(`/projects/phases/?project_id=${project.id}`);
            const rows = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            setPhases(rows);
        } catch {
            showToast?.('Could not load phases.', 'error');
        } finally {
            setLoading(false);
        }
    }, [project?.id, showToast]);

    useEffect(() => {
        loadPhases();
    }, [loadPhases]);

    const openCreate = () => {
        setEditingId(null);
        setForm({ ...EMPTY_FORM, order: phases.length });
        setShowForm(true);
    };

    const openEdit = (phase) => {
        setEditingId(phase.id);
        setForm({
            name: phase.name || '',
            description: phase.description || '',
            start_date: phase.start_date || '',
            end_date: phase.end_date || '',
            status: phase.status || 'PLANNED',
            order: phase.order ?? 0,
        });
        setShowForm(true);
    };

    const closeForm = () => {
        setShowForm(false);
        setEditingId(null);
        setForm(EMPTY_FORM);
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!form.name.trim()) {
            showToast?.('Enter a phase name.', 'error');
            return;
        }
        setSaving(true);
        const payload = {
            project: project.id,
            name: form.name.trim(),
            description: form.description,
            start_date: form.start_date || null,
            end_date: form.end_date || null,
            status: form.status,
            order: Number(form.order) || 0,
        };
        try {
            if (editingId) {
                await api.patch(`/projects/phases/${editingId}/`, payload);
                showToast?.('Phase updated.', 'success');
            } else {
                await api.post('/projects/phases/', payload);
                showToast?.('Phase created.', 'success');
            }
            closeForm();
            await loadPhases();
            await onPhasesChange?.();
        } catch (error) {
            const detail = error?.response?.data?.name
                || error?.response?.data?.end_date
                || error?.response?.data?.detail
                || 'Could not save the phase.';
            showToast?.(Array.isArray(detail) ? detail[0] : String(detail), 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (phase) => {
        const ok = await confirm({
            title: 'Delete phase?',
            message: `"${phase.name}" moves to Trash. Its tasks stay in the project without a phase.`,
            confirmText: 'Delete phase',
        });
        if (!ok) return;
        try {
            await api.delete(`/projects/phases/${phase.id}/`);
            showToast?.('Phase moved to Trash.', 'success');
            await loadPhases();
            await onPhasesChange?.();
        } catch {
            showToast?.('Could not delete the phase.', 'error');
        }
    };

    return (
        <div className="flex-1 p-8 overflow-y-auto">
            <div className="max-w-4xl mx-auto space-y-6">
                <div className="flex items-center justify-between">
                    <div>
                        <h2 className="text-[20px] font-semibold text-[#1B1F27]">Phases</h2>
                        <p className="text-sm text-[#697180] mt-1">
                            Group tasks into the stages of this project.
                        </p>
                    </div>
                    <button
                        onClick={openCreate}
                        className="px-4 py-2 bg-[#3B54D6] text-white rounded font-bold text-sm flex items-center gap-2"
                    >
                        <Plus size={16} /> Add phase
                    </button>
                </div>

                {showForm && (
                    <form
                        onSubmit={handleSubmit}
                        className="bg-white border border-[#E3E6EB] rounded-lg p-5 shadow-sm space-y-4"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="font-semibold text-[#1B1F27]">
                                {editingId ? 'Edit phase' : 'New phase'}
                            </h3>
                            <button
                                type="button"
                                onClick={closeForm}
                                className="p-1 text-[#697180] hover:text-[#1B1F27]"
                                aria-label="Close phase form"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <label className="block md:col-span-2">
                                <span className="text-xs font-medium text-[#4B5563]">Name</span>
                                <input
                                    value={form.name}
                                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                                    placeholder="Discovery"
                                    className="mt-1 w-full border border-[#E3E6EB] rounded px-3 py-2 text-sm"
                                    maxLength={255}
                                    required
                                />
                            </label>
                            <label className="block md:col-span-2">
                                <span className="text-xs font-medium text-[#4B5563]">Description</span>
                                <textarea
                                    value={form.description}
                                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                                    placeholder="What happens in this phase?"
                                    rows={2}
                                    className="mt-1 w-full border border-[#E3E6EB] rounded px-3 py-2 text-sm"
                                />
                            </label>
                            <label className="block">
                                <span className="text-xs font-medium text-[#4B5563]">Start date</span>
                                <input
                                    type="date"
                                    value={form.start_date}
                                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                                    className="mt-1 w-full border border-[#E3E6EB] rounded px-3 py-2 text-sm"
                                />
                            </label>
                            <label className="block">
                                <span className="text-xs font-medium text-[#4B5563]">End date</span>
                                <input
                                    type="date"
                                    value={form.end_date}
                                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                                    className="mt-1 w-full border border-[#E3E6EB] rounded px-3 py-2 text-sm"
                                />
                            </label>
                            <label className="block">
                                <span className="text-xs font-medium text-[#4B5563]">Status</span>
                                <select
                                    value={form.status}
                                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                                    className="mt-1 w-full border border-[#E3E6EB] rounded px-3 py-2 text-sm bg-white"
                                >
                                    <option value="PLANNED">Planned</option>
                                    <option value="ACTIVE">Active</option>
                                    <option value="COMPLETED">Completed</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="text-xs font-medium text-[#4B5563]">Order</span>
                                <input
                                    type="number"
                                    min="0"
                                    value={form.order}
                                    onChange={(e) => setForm({ ...form, order: e.target.value })}
                                    className="mt-1 w-full border border-[#E3E6EB] rounded px-3 py-2 text-sm"
                                />
                            </label>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="submit"
                                disabled={saving}
                                className="px-4 py-2 bg-[#3B54D6] text-white rounded text-sm font-semibold disabled:opacity-50 flex items-center gap-2"
                            >
                                {saving && <Loader2 size={14} className="animate-spin" />}
                                {editingId ? 'Save changes' : 'Create phase'}
                            </button>
                            <button
                                type="button"
                                onClick={closeForm}
                                className="px-4 py-2 bg-[#EEF0F4] text-[#1B1F27] rounded text-sm font-semibold"
                            >
                                Cancel
                            </button>
                        </div>
                    </form>
                )}

                {loading ? (
                    <div className="flex items-center justify-center py-16 text-[#697180]">
                        <Loader2 size={24} className="animate-spin" />
                    </div>
                ) : phases.length === 0 ? (
                    <div className="text-center py-16 bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg">
                        <Flag size={40} className="mx-auto text-[#E3E6EB] mb-3" />
                        <p className="text-[#697180]">No phases yet.</p>
                        <p className="text-xs text-[#9AA2AE] mt-1">
                            Add a phase to plan the stages of this project.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {phases.map((phase) => {
                            const phaseTasks = tasks.filter(
                                (task) => taskPhaseId(task) === Number(phase.id),
                            );
                            const total = phase.task_count ?? phaseTasks.length;
                            const completed = phase.completed_tasks ?? 0;
                            const progress = total > 0
                                ? Math.round((completed / total) * 100)
                                : 0;
                            return (
                                <div
                                    key={phase.id}
                                    className="bg-white border border-[#E3E6EB] rounded-lg p-5 shadow-sm"
                                >
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="flex items-start gap-3 min-w-0">
                                            <div className="w-10 h-10 rounded-lg bg-[#EAEDFB] text-[#3B54D6] flex items-center justify-center shrink-0">
                                                <Flag size={20} />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h3 className="font-bold text-[#1B1F27]">
                                                        {phase.name}
                                                    </h3>
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${STATUS_STYLES[phase.status] || STATUS_STYLES.PLANNED}`}
                                                    >
                                                        {phase.status}
                                                    </span>
                                                </div>
                                                {phase.description && (
                                                    <p className="text-sm text-[#697180] mt-1 whitespace-pre-wrap">
                                                        {phase.description}
                                                    </p>
                                                )}
                                                <div className="flex items-center gap-4 mt-2 text-xs text-[#697180] flex-wrap">
                                                    {(phase.start_date || phase.end_date) && (
                                                        <span className="flex items-center gap-1.5">
                                                            <Calendar size={12} />
                                                            {phase.start_date ? formatDate(phase.start_date) : '...'}
                                                            {' – '}
                                                            {phase.end_date ? formatDate(phase.end_date) : '...'}
                                                        </span>
                                                    )}
                                                    <span>{total} task{total === 1 ? '' : 's'}</span>
                                                    <span>{completed} done</span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <button
                                                onClick={() => openEdit(phase)}
                                                className="p-2 text-[#697180] hover:text-[#3B54D6] hover:bg-[#F6F7F9] rounded"
                                                title="Edit phase"
                                            >
                                                <Pencil size={15} />
                                            </button>
                                            <button
                                                onClick={() => handleDelete(phase)}
                                                className="p-2 text-[#697180] hover:text-red-600 hover:bg-red-50 rounded"
                                                title="Delete phase"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </div>
                                    </div>

                                    <div className="mt-4">
                                        <div className="h-1.5 bg-[#EEF0F4] rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-[#3B54D6] transition-all"
                                                style={{ width: `${progress}%` }}
                                            />
                                        </div>
                                    </div>

                                    {phaseTasks.length > 0 && (
                                        <div className="mt-4 border-t border-[#EEF0F4] pt-3 space-y-1">
                                            {phaseTasks.map((task) => (
                                                <button
                                                    key={task.id}
                                                    onClick={() => setSelectedTask?.(task)}
                                                    className="w-full text-left flex items-center justify-between gap-3 px-2 py-1.5 rounded hover:bg-[#F6F7F9]"
                                                >
                                                    <span className="text-sm text-[#1B1F27] truncate">
                                                        <span className="text-[#9AA2AE] mr-2 text-xs">{task.key}</span>
                                                        {task.title}
                                                    </span>
                                                    <span className="text-[11px] text-[#697180] shrink-0">
                                                        {task.status}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
