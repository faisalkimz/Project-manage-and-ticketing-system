import { useEffect, useState } from 'react';
import {
    Plus, X, Trash2, Copy, ExternalLink, Pencil, ClipboardList,
    Ticket, CheckSquare, ChevronUp, ChevronDown, Inbox
} from 'lucide-react';
import api from '../services/api';
import { SkeletonList } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';
import Breadcrumbs from '../components/Breadcrumbs';

const FIELD_TYPES = [
    { value: 'text', label: 'Short text' },
    { value: 'textarea', label: 'Long text' },
    { value: 'select', label: 'Dropdown' },
    { value: 'number', label: 'Number' },
    { value: 'date', label: 'Date' },
    { value: 'email', label: 'Email' },
    { value: 'checkbox', label: 'Checkbox' },
    { value: 'file', label: 'File upload' },
];

const PRIORITIES = [
    { value: 'LOW', label: 'Low' },
    { value: 'MEDIUM', label: 'Medium' },
    { value: 'HIGH', label: 'High' },
    { value: 'CRITICAL', label: 'Critical' },
];

// Turn a backend error body into one short sentence for the user.
const errorMessage = (error, fallback = 'Something went wrong. Try again.') => {
    const data = error?.response?.data;
    if (!data) return fallback;
    if (typeof data === 'string') return data;
    if (Array.isArray(data)) return data.join(' ');
    if (typeof data.detail === 'string') return data.detail;
    for (const key of ['fields', 'name', 'project', 'assignee', 'priority', 'categories', 'category', 'data']) {
        const value = data[key];
        if (Array.isArray(value)) return value.join(' ');
        if (typeof value === 'string') return value;
        if (value && typeof value === 'object') {
            const first = Object.values(value).flat()[0];
            if (first) return String(first);
        }
    }
    const first = Object.values(data)[0];
    return typeof first === 'string' ? first : fallback;
};

const emptyForm = () => ({
    name: '',
    description: '',
    target_type: 'TICKET',
    project: '',
    assignee: '',
    priority: 'MEDIUM',
    categories: [],
    requires_approval: false,
    is_active: true,
    fields: [{ id: 'field_1', label: 'Title', type: 'text', required: true, options: [] }],
});

const Forms = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [forms, setForms] = useState([]);
    const [projects, setProjects] = useState([]);
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(emptyForm());
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [submissionsFor, setSubmissionsFor] = useState(null);
    const [submissions, setSubmissions] = useState([]);
    const [submissionsLoading, setSubmissionsLoading] = useState(false);
    const [answerLabels, setAnswerLabels] = useState({});
    const [decisionNotes, setDecisionNotes] = useState({});
    const [decidingId, setDecidingId] = useState(null);

    const fetchForms = async () => {
        setLoading(true);
        try {
            const res = await api.get('/forms/forms/');
            setForms(Array.isArray(res.data) ? res.data : []);
        } catch (error) {
            showToast(errorMessage(error, 'Could not load forms.'), 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchForms();
        api.get('/projects/projects/')
            .then((res) => setProjects((res.data || []).filter((p) => !p.is_template && !p.is_archived)))
            .catch(() => {});
        api.get('/users/list/')
            .then((res) => setUsers(res.data?.results || res.data || []))
            .catch(() => {});
    }, []);

    const publicLink = (token) => `${window.location.origin}/f/${token}`;

    const copyLink = async (token) => {
        const link = publicLink(token);
        try {
            await navigator.clipboard.writeText(link);
            showToast('Form link copied.', 'success');
        } catch {
            showToast('Could not copy the link. Select and copy it instead.', 'error');
        }
    };

    const openCreate = () => {
        setEditing(null);
        setForm(emptyForm());
        setFormError('');
        setModalOpen(true);
    };

    const openEdit = (item) => {
        setEditing(item);
        setForm({
            name: item.name || '',
            description: item.description || '',
            target_type: item.target_type || 'TICKET',
            project: item.project ? String(item.project) : '',
            assignee: item.assignee ? String(item.assignee) : '',
            priority: item.priority || 'MEDIUM',
            categories: (item.categories || []).map((category, index) => ({
                id: category.id || `category_${index + 1}`,
                label: category.label || '',
                target_type: category.target_type || 'TASK',
                project: category.project ? String(category.project) : '',
                assignee: category.assignee ? String(category.assignee) : '',
                priority: category.priority || 'MEDIUM',
            })),
            requires_approval: Boolean(item.requires_approval),
            is_active: item.is_active !== false,
            fields: (item.fields || []).map((f) => ({
                ...f,
                options: Array.isArray(f.options) ? f.options : [],
            })),
        });
        setFormError('');
        setModalOpen(true);
    };

    const updateField = (index, changes) => {
        setForm((prev) => ({
            ...prev,
            fields: prev.fields.map((f, i) => (i === index ? { ...f, ...changes } : f)),
        }));
    };

    const addField = () => {
        setForm((prev) => ({
            ...prev,
            fields: [
                ...prev.fields,
                {
                    id: `field_${Date.now().toString(36)}_${prev.fields.length + 1}`,
                    label: '',
                    type: 'text',
                    required: false,
                    options: [],
                },
            ],
        }));
    };

    const removeField = (index) => {
        if (index === 0) return;
        setForm((prev) => ({
            ...prev,
            fields: prev.fields.filter((_, i) => i !== index),
        }));
    };

    const moveField = (index, direction) => {
        const target = index + direction;
        if (target < 0 || target >= form.fields.length) return;
        if (index === 0 || target === 0) return;
        setForm((prev) => {
            const fields = [...prev.fields];
            [fields[index], fields[target]] = [fields[target], fields[index]];
            return { ...prev, fields };
        });
    };

    const addCategory = () => {
        setForm((prev) => ({
            ...prev,
            categories: [
                ...(prev.categories || []),
                {
                    id: `category_${Date.now().toString(36)}_${(prev.categories || []).length + 1}`,
                    label: '',
                    target_type: prev.target_type,
                    project: prev.project,
                    assignee: '',
                    priority: prev.priority,
                },
            ],
        }));
    };

    const updateCategory = (index, changes) => {
        setForm((prev) => ({
            ...prev,
            categories: (prev.categories || []).map((category, i) => (
                i === index ? { ...category, ...changes } : category
            )),
        }));
    };

    const removeCategory = (index) => {
        setForm((prev) => ({
            ...prev,
            categories: (prev.categories || []).filter((_, i) => i !== index),
        }));
    };

    const saveForm = async (e) => {
        e.preventDefault();
        setFormError('');
        setSaving(true);
        const payload = {
            name: form.name,
            description: form.description,
            target_type: form.target_type,
            priority: form.priority,
            requires_approval: form.requires_approval,
            is_active: form.is_active,
            assignee: form.assignee ? Number(form.assignee) : null,
            categories: (form.categories || []).map((category, index) => ({
                id: category.id || `category_${index + 1}`,
                label: (category.label || '').trim(),
                target_type: category.target_type || 'TASK',
                priority: category.priority || 'MEDIUM',
                project: category.target_type === 'TASK' && category.project
                    ? Number(category.project)
                    : null,
                assignee: category.assignee ? Number(category.assignee) : null,
            })),
            fields: form.fields.map((f) => {
                const item = {
                    id: f.id,
                    label: f.label,
                    type: f.type,
                    required: Boolean(f.required),
                };
                if (f.type === 'select') {
                    item.options = (f.options || []).map((o) => String(o).trim()).filter(Boolean);
                }
                if (f.show_if && f.show_if.field) {
                    const rule = {
                        field: f.show_if.field,
                        operator: f.show_if.operator || 'eq',
                    };
                    if (rule.operator !== 'is_answered') {
                        const rawValue = Array.isArray(f.show_if.value)
                            ? f.show_if.value.join(', ')
                            : String(f.show_if.value ?? '');
                        rule.value = ['in', 'not_in'].includes(rule.operator)
                            ? rawValue.split(',').map((v) => v.trim()).filter(Boolean)
                            : rawValue;
                    }
                    item.show_if = rule;
                }
                return item;
            }),
            project: form.target_type === 'TASK' ? (form.project ? Number(form.project) : null) : null,
        };
        try {
            if (editing) {
                await api.patch(`/forms/forms/${editing.id}/`, payload);
                showToast('Form saved.', 'success');
            } else {
                await api.post('/forms/forms/', payload);
                showToast('Form created.', 'success');
            }
            setModalOpen(false);
            fetchForms();
        } catch (error) {
            setFormError(errorMessage(error, 'Could not save the form.'));
        } finally {
            setSaving(false);
        }
    };

    const deleteForm = async (item) => {
        const ok = await confirm({
            title: 'Delete this form?',
            message: `"${item.name}" and its submissions will be removed. The link will stop working.`,
            confirmText: 'Delete',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/forms/forms/${item.id}/`);
            showToast('Form deleted.', 'success');
            fetchForms();
        } catch (error) {
            showToast(errorMessage(error, 'Could not delete the form.'), 'error');
        }
    };

    const openSubmissions = async (item) => {
        setSubmissionsFor(item);
        setSubmissions([]);
        setAnswerLabels(
            Object.fromEntries((item.fields || []).map((f) => [f.id, f.label]))
        );
        setSubmissionsLoading(true);
        try {
            const res = await api.get(`/forms/forms/${item.id}/submissions/`);
            setSubmissions(Array.isArray(res.data) ? res.data : []);
        } catch (error) {
            showToast(errorMessage(error, 'Could not load submissions.'), 'error');
        } finally {
            setSubmissionsLoading(false);
        }
    };

    const decideSubmission = async (sub, action) => {
        setDecidingId(sub.id);
        try {
            await api.post(`/forms/submissions/${sub.id}/${action}/`, {
                note: (decisionNotes[sub.id] || '').trim(),
            });
            showToast(
                action === 'approve' ? 'Submission approved' : 'Submission rejected',
                'success',
            );
            setDecisionNotes((prev) => ({ ...prev, [sub.id]: '' }));
            await openSubmissions(submissionsFor);
            fetchForms();
        } catch (error) {
            showToast(errorMessage(error, 'Could not save the decision.'), 'error');
        } finally {
            setDecidingId(null);
        }
    };

    return (
        <div className="min-h-screen bg-[#FBFBFC] p-4 md:p-6 pb-24">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Forms' }]} />
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <div className="w-7 h-7 rounded-lg bg-[#3B54D6] flex items-center justify-center">
                            <ClipboardList size={15} className="text-white" />
                        </div>
                        <h1 className="text-[16px] font-semibold text-[#1B1F27]">Forms</h1>
                    </div>
                    <p className="text-sm text-[#697180]">
                        Build a form. Each submission creates a task or a ticket.
                    </p>
                </div>
                <button
                    onClick={openCreate}
                    className="flex items-center gap-2 px-4 py-2 bg-[#3B54D6] hover:bg-[#3248b8] text-white rounded-lg text-sm font-bold transition-colors shadow-sm"
                >
                    <Plus size={16} /> New form
                </button>
            </header>

            {loading ? (
                <div className="bg-white rounded-lg border border-[#E3E6EB] p-6">
                    <SkeletonList items={4} />
                </div>
            ) : forms.length === 0 ? (
                <div className="bg-white rounded-lg border border-[#E3E6EB] p-12 text-center">
                    <ClipboardList size={32} className="mx-auto mb-3 text-[#C7CCD6]" />
                    <p className="font-medium text-[#1B1F27]">No forms yet</p>
                    <p className="text-sm text-[#697180] mt-1">
                        Create a form and share its link. Every answer becomes a task or a ticket.
                    </p>
                    <button
                        onClick={openCreate}
                        className="mt-4 px-4 py-2 bg-[#3B54D6] text-white rounded-lg text-sm font-bold hover:bg-[#3248b8]"
                    >
                        <Plus size={14} className="inline mr-1" />New form
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {forms.map((item) => (
                        <div key={item.id} className="bg-white rounded-lg border border-[#E3E6EB] p-5 shadow-sm">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h2 className="text-[15px] font-semibold text-[#1B1F27] truncate">{item.name}</h2>
                                    {item.description && (
                                        <p className="text-xs text-[#697180] mt-1 line-clamp-2">{item.description}</p>
                                    )}
                                </div>
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                                    item.target_type === 'TASK'
                                        ? 'bg-blue-50 text-blue-700'
                                        : 'bg-amber-50 text-amber-700'
                                }`}>
                                    {item.target_type === 'TASK'
                                        ? <CheckSquare size={11} />
                                        : <Ticket size={11} />}
                                    {item.target_type === 'TASK' ? 'Task' : 'Ticket'}
                                </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[#697180] mt-3">
                                {item.target_type === 'TASK' && (
                                    <span>Project: {item.project_name || 'Not set'}</span>
                                )}
                                <span>Priority: {item.priority}</span>
                                <span>Assignee: {item.assignee_username || 'Unassigned'}</span>
                                <span>{(item.fields || []).length} field{(item.fields || []).length === 1 ? '' : 's'}</span>
                                {(item.categories || []).length > 0 && (
                                    <span>{(item.categories || []).length} categor{(item.categories || []).length === 1 ? 'y' : 'ies'}</span>
                                )}
                                <span>{item.submission_count || 0} submission{item.submission_count === 1 ? '' : 's'}</span>
                                {item.requires_approval && (
                                    <span className="text-purple-700 font-semibold">Needs approval</span>
                                )}
                                {item.is_active === false && (
                                    <span className="text-red-600 font-semibold">Closed</span>
                                )}
                            </div>

                            <div className="mt-4 flex items-center gap-2">
                                <input
                                    readOnly
                                    value={publicLink(item.public_token)}
                                    onFocus={(e) => e.target.select()}
                                    className="flex-1 min-w-0 h-8 px-2 text-[11.5px] text-[#4B5563] border border-[#E3E6EB] rounded bg-[#F6F7F9] outline-none"
                                    aria-label="Public form link"
                                />
                                <button
                                    onClick={() => copyLink(item.public_token)}
                                    className="h-8 px-2 text-[12px] font-semibold border border-[#E3E6EB] rounded bg-white text-[#4B5563] hover:border-[#3B54D6] hover:text-[#3B54D6] flex items-center gap-1"
                                    title="Copy link"
                                >
                                    <Copy size={12} /> Copy
                                </button>
                                <a
                                    href={`/f/${item.public_token}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="h-8 px-2 text-[12px] font-semibold border border-[#E3E6EB] rounded bg-white text-[#4B5563] hover:border-[#3B54D6] hover:text-[#3B54D6] flex items-center gap-1"
                                    title="Open the form"
                                >
                                    <ExternalLink size={12} /> Open
                                </a>
                            </div>

                            <div className="mt-3 pt-3 border-t border-[#EEF0F4] flex items-center gap-2">
                                <button
                                    onClick={() => openSubmissions(item)}
                                    className="h-8 px-2.5 text-[12px] font-semibold border border-[#E3E6EB] rounded bg-white text-[#4B5563] hover:border-[#3B54D6] hover:text-[#3B54D6] flex items-center gap-1"
                                >
                                    <Inbox size={12} /> Submissions
                                </button>
                                <button
                                    onClick={() => openEdit(item)}
                                    className="h-8 px-2.5 text-[12px] font-semibold border border-[#E3E6EB] rounded bg-white text-[#4B5563] hover:border-[#3B54D6] hover:text-[#3B54D6] flex items-center gap-1"
                                >
                                    <Pencil size={12} /> Edit
                                </button>
                                <button
                                    onClick={() => deleteForm(item)}
                                    className="h-8 px-2.5 text-[12px] font-semibold border border-[#E3E6EB] rounded bg-white text-[#C0442E] hover:border-[#C0442E] flex items-center gap-1 ml-auto"
                                >
                                    <Trash2 size={12} /> Delete
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Builder modal */}
            {modalOpen && (
                <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setModalOpen(false)}>
                    <div
                        className="bg-white rounded-lg shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC] rounded-t-lg">
                            <h3 className="font-bold text-[#1B1F27] text-sm">
                                {editing ? 'Edit form' : 'New form'}
                            </h3>
                            <button onClick={() => setModalOpen(false)} className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]">
                                <X size={16} />
                            </button>
                        </div>

                        <form onSubmit={saveForm} className="p-5 space-y-4 overflow-y-auto">
                            {formError && (
                                <div className="px-3 py-2 rounded border border-red-200 bg-red-50 text-red-700 text-xs">
                                    {formError}
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Form name *</label>
                                <input
                                    type="text"
                                    required
                                    autoFocus
                                    value={form.name}
                                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                                    placeholder="e.g. Bug report"
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                <textarea
                                    value={form.description}
                                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                                    placeholder="Shown at the top of the form."
                                    rows={2}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none resize-none"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Each submission creates a *</label>
                                    <select
                                        value={form.target_type}
                                        onChange={(e) => setForm({ ...form, target_type: e.target.value })}
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                    >
                                        <option value="TICKET">Ticket</option>
                                        <option value="TASK">Task</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Priority</label>
                                    <select
                                        value={form.priority}
                                        onChange={(e) => setForm({ ...form, priority: e.target.value })}
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                    >
                                        {PRIORITIES.map((p) => (
                                            <option key={p.value} value={p.value}>{p.label}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {form.target_type === 'TASK' && (
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Project for new tasks *</label>
                                    <select
                                        required
                                        value={form.project}
                                        onChange={(e) => setForm({ ...form, project: e.target.value })}
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                    >
                                        <option value="">Select project...</option>
                                        {projects.map((p) => (
                                            <option key={p.id} value={String(p.id)}>{p.name}</option>
                                        ))}
                                    </select>
                                    <p className="text-[11px] text-[#697180] mt-1">
                                        New cards go on the project's To Do column.
                                    </p>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Default assignee</label>
                                <select
                                    value={form.assignee}
                                    onChange={(e) => setForm({ ...form, assignee: e.target.value })}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                >
                                    <option value="">Unassigned</option>
                                    {users.map((u) => (
                                        <option key={u.id} value={String(u.id)}>{u.username}</option>
                                    ))}
                                </select>
                                <p className="text-[11px] text-[#697180] mt-1">
                                    New tasks and tickets go to this person unless a category assigns someone else.
                                </p>
                            </div>

                            <div className="border-t border-[#EEF0F4] pt-4">
                                <div className="flex items-center justify-between mb-1">
                                    <h4 className="text-xs font-bold text-[#697180] uppercase">Request categories</h4>
                                    <button
                                        type="button"
                                        onClick={addCategory}
                                        className="h-7 px-2 text-[12px] font-semibold text-[#3B54D6] border border-[#3B54D6]/30 rounded hover:bg-[#EAEDFB] flex items-center gap-1"
                                    >
                                        <Plus size={12} /> Add category
                                    </button>
                                </div>
                                <p className="text-[11px] text-[#697180] mb-2">
                                    Optional. The submitter picks one category. Each category can route to its own task project, ticket, priority or assignee.
                                </p>
                                {(form.categories || []).length === 0 ? (
                                    <p className="text-[12px] text-[#697180]">
                                        No categories. Every submission uses the route above.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {(form.categories || []).map((category, index) => (
                                            <div key={category.id} className="p-2.5 rounded border border-[#E3E6EB] bg-[#FBFBFC]">
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                                                    <div>
                                                        <label className="block text-[11px] font-semibold text-[#697180] mb-0.5">Label *</label>
                                                        <input
                                                            type="text"
                                                            required
                                                            value={category.label}
                                                            onChange={(e) => updateCategory(index, { label: e.target.value })}
                                                            placeholder="e.g. Bug report"
                                                            className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[11px] font-semibold text-[#697180] mb-0.5">Creates</label>
                                                        <select
                                                            value={category.target_type}
                                                            onChange={(e) => updateCategory(index, { target_type: e.target.value })}
                                                            className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                        >
                                                            <option value="TASK">Task</option>
                                                            <option value="TICKET">Ticket</option>
                                                        </select>
                                                    </div>
                                                    {category.target_type === 'TASK' && (
                                                        <div>
                                                            <label className="block text-[11px] font-semibold text-[#697180] mb-0.5">Project *</label>
                                                            <select
                                                                required
                                                                value={category.project || ''}
                                                                onChange={(e) => updateCategory(index, { project: e.target.value })}
                                                                className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                            >
                                                                <option value="">Select project...</option>
                                                                {projects.map((p) => (
                                                                    <option key={p.id} value={String(p.id)}>{p.name}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                    )}
                                                    <div>
                                                        <label className="block text-[11px] font-semibold text-[#697180] mb-0.5">Assignee</label>
                                                        <select
                                                            value={category.assignee || ''}
                                                            onChange={(e) => updateCategory(index, { assignee: e.target.value })}
                                                            className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                        >
                                                            <option value="">Use form default</option>
                                                            {users.map((u) => (
                                                                <option key={u.id} value={String(u.id)}>{u.username}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <label className="block text-[11px] font-semibold text-[#697180] mb-0.5">Priority</label>
                                                        <select
                                                            value={category.priority}
                                                            onChange={(e) => updateCategory(index, { priority: e.target.value })}
                                                            className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                        >
                                                            {PRIORITIES.map((p) => (
                                                                <option key={p.value} value={p.value}>{p.label}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                    <div className="flex justify-end">
                                                        <button
                                                            type="button"
                                                            onClick={() => removeCategory(index)}
                                                            className="p-1.5 rounded text-[#697180] hover:text-[#C0442E] hover:bg-red-50"
                                                            title="Remove category"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <label className="flex items-center gap-2 text-sm text-[#4B5563]">
                                <input
                                    type="checkbox"
                                    checked={form.requires_approval}
                                    onChange={(e) => setForm({ ...form, requires_approval: e.target.checked })}
                                />
                                Require approval before creating a task or ticket
                            </label>

                            <label className="flex items-center gap-2 text-sm text-[#4B5563]">
                                <input
                                    type="checkbox"
                                    checked={form.is_active}
                                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                                />
                                Accept submissions through the shared link
                            </label>

                            <div className="border-t border-[#EEF0F4] pt-4">
                                <div className="flex items-center justify-between mb-2">
                                    <h4 className="text-xs font-bold text-[#697180] uppercase">Fields</h4>
                                    <button
                                        type="button"
                                        onClick={addField}
                                        className="h-7 px-2 text-[12px] font-semibold text-[#3B54D6] border border-[#3B54D6]/30 rounded hover:bg-[#EAEDFB] flex items-center gap-1"
                                    >
                                        <Plus size={12} /> Add field
                                    </button>
                                </div>

                                <div className="space-y-3">
                                    {form.fields.map((field, index) => {
                                        const priorFields = form.fields.slice(0, index);
                                        const conditionField = field.show_if?.field || '';
                                        const conditionOperator = field.show_if?.operator || 'eq';
                                        const conditionValue = Array.isArray(field.show_if?.value)
                                            ? field.show_if.value.join(', ')
                                            : String(field.show_if?.value ?? '');
                                        return (
                                        <div key={field.id} className="p-3 rounded border border-[#E3E6EB] bg-[#FBFBFC] space-y-2">
                                            <div className="flex items-start gap-2">
                                                <div className="flex-1 min-w-0">
                                                    <label className="block text-[11px] font-semibold text-[#697180] mb-0.5">
                                                        {index === 0 ? 'Title field (label)' : `Field ${index + 1} label`}
                                                    </label>
                                                    <input
                                                        type="text"
                                                        required
                                                        value={field.label}
                                                        onChange={(e) => updateField(index, { label: e.target.value })}
                                                        placeholder={index === 0 ? 'Title' : 'e.g. Describe the problem'}
                                                        className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                    />
                                                </div>
                                                <div className="w-32 shrink-0">
                                                    <label className="block text-[11px] font-semibold text-[#697180] mb-0.5">Type</label>
                                                    <select
                                                        value={index === 0 ? 'text' : field.type}
                                                        disabled={index === 0}
                                                        onChange={(e) => updateField(index, { type: e.target.value })}
                                                        className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white disabled:bg-[#F2F3F6] disabled:text-[#697180]"
                                                    >
                                                        {(index === 0 ? FIELD_TYPES.slice(0, 1) : FIELD_TYPES).map((t) => (
                                                            <option key={t.value} value={t.value}>{t.label}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="flex items-center gap-1 pt-5">
                                                    <button
                                                        type="button"
                                                        onClick={() => moveField(index, -1)}
                                                        disabled={index <= 1}
                                                        className="p-1 rounded text-[#697180] hover:text-[#1B1F27] hover:bg-[#EEF0F4] disabled:opacity-30"
                                                        title="Move up"
                                                    >
                                                        <ChevronUp size={14} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => moveField(index, 1)}
                                                        disabled={index === 0 || index === form.fields.length - 1}
                                                        className="p-1 rounded text-[#697180] hover:text-[#1B1F27] hover:bg-[#EEF0F4] disabled:opacity-30"
                                                        title="Move down"
                                                    >
                                                        <ChevronDown size={14} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeField(index)}
                                                        disabled={index === 0}
                                                        className="p-1 rounded text-[#697180] hover:text-[#C0442E] hover:bg-red-50 disabled:opacity-30"
                                                        title="Remove field"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>

                                            {field.type === 'select' && index !== 0 && (
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-[#697180] mb-0.5">
                                                        Options (comma separated)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={(field.options || []).join(', ')}
                                                        onChange={(e) => updateField(index, {
                                                            options: e.target.value.split(','),
                                                        })}
                                                        placeholder="Low, Medium, High"
                                                        className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                    />
                                                </div>
                                            )}

                                            {index > 0 && (
                                                <div className="border-t border-[#EEF0F4] pt-2">
                                                    <label className="block text-[11px] font-semibold text-[#697180] mb-1">
                                                        Show this field only when
                                                    </label>
                                                    <div className="flex flex-wrap gap-2">
                                                        <select
                                                            value={conditionField}
                                                            onChange={(e) => updateField(index, {
                                                                show_if: e.target.value
                                                                    ? {
                                                                        field: e.target.value,
                                                                        operator: conditionOperator,
                                                                        value: conditionValue,
                                                                    }
                                                                    : null,
                                                            })}
                                                            className="px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                        >
                                                            <option value="">Always show</option>
                                                            {priorFields.map((pf) => (
                                                                <option key={pf.id} value={pf.id}>
                                                                    {pf.label || pf.id}
                                                                </option>
                                                            ))}
                                                        </select>
                                                        {conditionField && (
                                                            <>
                                                                <select
                                                                    value={conditionOperator}
                                                                    onChange={(e) => updateField(index, {
                                                                        show_if: {
                                                                            ...field.show_if,
                                                                            operator: e.target.value,
                                                                        },
                                                                    })}
                                                                    className="px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                                >
                                                                    <option value="eq">equals</option>
                                                                    <option value="ne">does not equal</option>
                                                                    <option value="in">is one of</option>
                                                                    <option value="not_in">is not one of</option>
                                                                    <option value="is_answered">has an answer</option>
                                                                </select>
                                                                {conditionOperator !== 'is_answered' && (
                                                                    <input
                                                                        type="text"
                                                                        value={conditionValue}
                                                                        onChange={(e) => updateField(index, {
                                                                            show_if: {
                                                                                ...field.show_if,
                                                                                value: e.target.value,
                                                                            },
                                                                        })}
                                                                        placeholder={['in', 'not_in'].includes(conditionOperator)
                                                                            ? 'Bug, Feature'
                                                                            : 'Value'}
                                                                        className="flex-1 min-w-[120px] px-2 py-1.5 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                                    />
                                                                )}
                                                            </>
                                                        )}
                                                    </div>
                                                    {conditionField && (
                                                        <p className="text-[11px] text-[#697180] mt-1">
                                                            Use the exact option text, or true / false for a checkbox. Separate multiple values with commas.
                                                        </p>
                                                    )}
                                                </div>
                                            )}

                                            <label className="flex items-center gap-2 text-[12px] text-[#4B5563]">
                                                <input
                                                    type="checkbox"
                                                    checked={index === 0 ? true : Boolean(field.required)}
                                                    disabled={index === 0}
                                                    onChange={(e) => updateField(index, { required: e.target.checked })}
                                                />
                                                Required
                                                {index === 0 && (
                                                    <span className="text-[11px] text-[#697180]">
                                                        — the first field is the title of each task or ticket
                                                    </span>
                                                )}
                                            </label>
                                        </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setModalOpen(false)}
                                    className="px-4 py-2 border border-[#E3E6EB] text-[#4B5563] rounded text-sm font-bold hover:bg-[#F6F7F9]"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#3248b8] text-white rounded text-sm font-bold disabled:opacity-50"
                                >
                                    {saving ? 'Saving...' : editing ? 'Save form' : 'Create form'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Submissions modal */}
            {submissionsFor && (
                <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setSubmissionsFor(null)}>
                    <div
                        className="bg-white rounded-lg shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC] rounded-t-lg">
                            <h3 className="font-bold text-[#1B1F27] text-sm">
                                Submissions — {submissionsFor.name}
                            </h3>
                            <button onClick={() => setSubmissionsFor(null)} className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-5 overflow-y-auto">
                            {submissionsLoading ? (
                                <SkeletonList items={3} />
                            ) : submissions.length === 0 ? (
                                <div className="text-center py-8">
                                    <Inbox size={28} className="mx-auto mb-2 text-[#C7CCD6]" />
                                    <p className="text-sm text-[#697180]">No submissions yet.</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {submissions.map((sub) => (
                                        <div key={sub.id} className="p-3 rounded border border-[#E3E6EB]">
                                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                                <span className="text-[11.5px] text-[#697180]">
                                                    {new Date(sub.created_at).toLocaleString()}
                                                    {sub.category && ` · Category: ${sub.category}`}
                                                </span>
                                                <span className={`text-[11.5px] font-semibold ${
                                                    sub.status === 'PENDING' ? 'text-amber-700' :
                                                    sub.status === 'REJECTED' ? 'text-rose-700' : 'text-[#3B54D6]'
                                                }`}>
                                                    {sub.status === 'PENDING' ? 'Pending approval' :
                                                        sub.status === 'REJECTED' ? 'Rejected' :
                                                        sub.task ? `Task: ${sub.task_title}` :
                                                        sub.ticket ? `Ticket: ${sub.ticket_number}` : 'Approved'}
                                                </span>
                                            </div>
                                            <div className="space-y-1">
                                                {Object.entries(sub.data || {}).map(([key, value]) => (
                                                    <p key={key} className="text-[12.5px] text-[#1B1F27]">
                                                        <span className="font-semibold text-[#697180]">
                                                            {answerLabels[key] || key}:
                                                        </span>{' '}
                                                        {typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)}
                                                    </p>
                                                ))}
                                            </div>
                                            {(sub.uploads || []).length > 0 && (
                                                <div className="mt-2 pt-2 border-t border-[#EEF0F4]">
                                                    <p className="text-[11px] font-semibold text-[#697180] uppercase mb-1">
                                                        Attachments
                                                    </p>
                                                    <div className="space-y-1">
                                                        {sub.uploads.map((upload) => (
                                                            <a
                                                                key={upload.id}
                                                                href={upload.file_url}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="flex items-center gap-1 text-[12px] text-[#3B54D6] hover:underline"
                                                            >
                                                                {upload.original_name}
                                                                <span className="text-[#697180]">
                                                                    ({Math.max(1, Math.round((upload.file_size || 0) / 1024))} KB)
                                                                </span>
                                                            </a>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            {(sub.submitter_name || sub.submitter_email) && (
                                                <p className="text-[11.5px] text-[#697180] mt-2">
                                                    {[sub.submitter_name, sub.submitter_email].filter(Boolean).join(' · ')}
                                                </p>
                                            )}
                                            {sub.decision_note && (
                                                <p className="text-[11.5px] text-[#697180] mt-2">
                                                    Decision: {sub.decision_note}
                                                </p>
                                            )}
                                            {sub.status === 'PENDING' && sub.can_decide && (
                                                <div className="mt-3 pt-2 border-t border-[#EEF0F4] flex flex-wrap items-center gap-2">
                                                    <input
                                                        type="text"
                                                        value={decisionNotes[sub.id] || ''}
                                                        onChange={(e) => setDecisionNotes((prev) => ({
                                                            ...prev, [sub.id]: e.target.value,
                                                        }))}
                                                        placeholder="Decision note (optional)"
                                                        className="flex-1 min-w-[140px] h-8 px-2 text-[12px] border border-[#E3E6EB] rounded outline-none focus:border-[#3B54D6]"
                                                    />
                                                    <button
                                                        onClick={() => decideSubmission(sub, 'approve')}
                                                        disabled={decidingId === sub.id}
                                                        className="h-8 px-2.5 text-[12px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded disabled:opacity-50"
                                                    >
                                                        Approve
                                                    </button>
                                                    <button
                                                        onClick={() => decideSubmission(sub, 'reject')}
                                                        disabled={decidingId === sub.id}
                                                        className="h-8 px-2.5 text-[12px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded disabled:opacity-50"
                                                    >
                                                        Reject
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Forms;
