import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ClipboardList, CheckCircle2, AlertCircle } from 'lucide-react';
import { publicApi } from '../services/api';

const errorMessage = (error, fallback = 'Your response was not sent. Try again.') => {
    const data = error?.response?.data;
    if (!data) return fallback;
    if (typeof data === 'string') return data;
    if (Array.isArray(data)) return data.join(' ');
    if (typeof data.detail === 'string') return data.detail;
    if (Array.isArray(data.data)) return data.data.join(' ');
    if (typeof data.data === 'string') return data.data;
    if (Array.isArray(data.category)) return data.category.join(' ');
    if (typeof data.category === 'string') return data.category;
    return fallback;
};

const conditionText = (value) => (
    typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value ?? '').trim()
);

const isFieldVisible = (field, answers, files) => {
    const rule = field.show_if;
    if (!rule || !rule.field) return true;
    const selectedFile = files?.[rule.field];
    const actual = selectedFile ? selectedFile.name : answers[rule.field];
    if (rule.operator === 'is_answered') {
        if (typeof actual === 'string') return actual.trim() !== '';
        return actual !== undefined && actual !== null && actual !== false;
    }
    const actualText = conditionText(actual).toLowerCase();
    if (rule.operator === 'in' || rule.operator === 'not_in') {
        const values = Array.isArray(rule.value) ? rule.value : String(rule.value || '').split(',');
        const allowed = values.map((v) => conditionText(v).toLowerCase()).filter(Boolean);
        const found = allowed.includes(actualText);
        return rule.operator === 'in' ? found : !found;
    }
    const expected = conditionText(rule.value).toLowerCase();
    return rule.operator === 'ne' ? actualText !== expected : actualText === expected;
};

const PublicForm = () => {
    const { token } = useParams();
    const [form, setForm] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [answers, setAnswers] = useState({});
    const [files, setFiles] = useState({});
    const [category, setCategory] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState(null);

    useEffect(() => {
        let active = true;
        publicApi.get(`/forms/public/${token}/`)
            .then((res) => { if (active) setForm(res.data); })
            .catch((err) => {
                if (!active) return;
                if (err?.response?.status === 404) {
                    setLoadError('This form is not available. It may be closed or the link is wrong.');
                } else {
                    setLoadError('Could not load this form. Try again later.');
                }
            })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [token]);

    const setAnswer = (id, value) => {
        setAnswers((prev) => ({ ...prev, [id]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setSubmitting(true);
        try {
            const fields = form?.fields || [];
            const visibleIds = new Set(
                fields.filter((field) => isFieldVisible(field, answers, files)).map((field) => field.id),
            );
            const activeFiles = Object.entries(files).filter(
                ([id, file]) => file && visibleIds.has(id),
            );
            let res;
            const hasCategories = (form?.categories || []).length > 0;
            if (activeFiles.length > 0) {
                const payload = new FormData();
                payload.append('data', JSON.stringify(answers));
                if (hasCategories) payload.append('category', category);
                activeFiles.forEach(([id, file]) => payload.append(id, file));
                res = await publicApi.post(`/forms/public/${token}/`, payload);
            } else {
                res = await publicApi.post(`/forms/public/${token}/`, {
                    data: answers,
                    ...(hasCategories ? { category } : {}),
                });
            }
            setResult(res.data);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-4">
                <div className="w-full max-w-xl bg-white border border-[#E3E6EB] rounded-lg p-6 space-y-3">
                    <div className="h-5 w-40 rounded bg-[#EEF0F4] animate-pulse" />
                    <div className="h-3 w-3/4 rounded bg-[#EEF0F4] animate-pulse" />
                    <div className="h-9 w-full rounded bg-[#EEF0F4] animate-pulse" />
                    <div className="h-20 w-full rounded bg-[#EEF0F4] animate-pulse" />
                </div>
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-4">
                <div className="w-full max-w-md bg-white border border-[#E3E6EB] rounded-lg p-8 text-center">
                    <AlertCircle size={30} className="mx-auto mb-3 text-[#C0442E]" />
                    <p className="text-sm text-[#1B1F27] font-medium">{loadError}</p>
                </div>
            </div>
        );
    }

    if (result) {
        return (
            <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-4">
                <div className="w-full max-w-md bg-white border border-[#E3E6EB] rounded-lg p-8 text-center">
                    <CheckCircle2 size={34} className="mx-auto mb-3 text-emerald-600" />
                    <h1 className="text-[17px] font-semibold text-[#1B1F27]">
                        {result.status === 'PENDING'
                            ? 'Thank you — your response was sent for approval.'
                            : 'Thank you — your response was sent.'}
                    </h1>
                    {result.status === 'PENDING' && (
                        <p className="text-sm text-[#697180] mt-2">
                            The team will create the {form?.target_type === 'TASK' ? 'task' : 'ticket'} after it is approved.
                        </p>
                    )}
                    {result.kind === 'TICKET' && result.ticket_number && (
                        <p className="text-sm text-[#697180] mt-2">
                            Ticket number: <span className="font-semibold text-[#1B1F27]">{result.ticket_number}</span>
                        </p>
                    )}
                    <button
                        onClick={() => {
                            setResult(null);
                            setAnswers({});
                            setFiles({});
                            setCategory('');
                        }}
                        className="mt-5 px-4 py-2 border border-[#E3E6EB] rounded text-sm font-bold text-[#4B5563] hover:bg-[#F6F7F9]"
                    >
                        Submit another response
                    </button>
                </div>
            </div>
        );
    }

    const visibleFields = (form.fields || []).filter(
        (field) => isFieldVisible(field, answers, files),
    );

    return (
        <div className="min-h-screen bg-[#F6F7F9] py-8 px-4">
            <div className="max-w-xl mx-auto bg-white border border-[#E3E6EB] rounded-lg shadow-sm overflow-hidden">
                <div className="px-6 py-5 border-b border-[#E3E6EB] bg-[#FBFBFC]">
                    <div className="flex items-center gap-2 mb-2">
                        <div className="w-6 h-6 rounded bg-[#3B54D6] flex items-center justify-center">
                            <ClipboardList size={13} className="text-white" />
                        </div>
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#697180]">
                            Mbabali form
                        </span>
                    </div>
                    <h1 className="text-[19px] font-semibold text-[#1B1F27]">{form.name}</h1>
                    {form.description && (
                        <p className="text-sm text-[#697180] mt-1 whitespace-pre-line">{form.description}</p>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {(form.categories || []).length > 0 && (
                        <div>
                            <label htmlFor="request-category" className="block text-xs font-bold text-[#697180] uppercase mb-1">
                                Request category<span className="text-red-500"> *</span>
                            </label>
                            <select
                                id="request-category"
                                required
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                                className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                            >
                                <option value="">Select a category...</option>
                                {(form.categories || []).map((item) => (
                                    <option key={item.id} value={item.id}>{item.label}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {form.requires_approval && (
                        <div className="px-3 py-2 rounded border border-[#E3E6EB] bg-[#FBFBFC] text-xs text-[#697180]">
                            This form is reviewed before a task or ticket is created.
                        </div>
                    )}
                    {error && (
                        <div className="px-3 py-2 rounded border border-red-200 bg-red-50 text-red-700 text-xs">
                            {error}
                        </div>
                    )}

                    {visibleFields.map((field, index) => {
                        const id = `field-${field.id}`;
                        const label = (
                            <label htmlFor={id} className="block text-xs font-bold text-[#697180] uppercase mb-1">
                                {field.label}
                                {field.required && <span className="text-red-500"> *</span>}
                                {index === 0 && (
                                    <span className="ml-1 normal-case font-normal text-[#697180]">
                                        (title)
                                    </span>
                                )}
                            </label>
                        );
                        const value = answers[field.id] ?? '';

                        if (field.type === 'file') {
                            return (
                                <div key={field.id}>
                                    {label}
                                    <input
                                        id={id}
                                        type="file"
                                        required={field.required}
                                        onChange={(e) => {
                                            const file = e.target.files?.[0] || null;
                                            setFiles((prev) => {
                                                const next = { ...prev };
                                                if (file) next[field.id] = file;
                                                else delete next[field.id];
                                                return next;
                                            });
                                            setAnswer(field.id, file ? file.name : '');
                                        }}
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white file:mr-3 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-[#EAEDFB] file:text-[#3B54D6]"
                                    />
                                    <p className="text-[11px] text-[#697180] mt-1">
                                        One file, up to 50 MB. Documents, images, archives or text.
                                    </p>
                                </div>
                            );
                        }
                        if (field.type === 'textarea') {
                            return (
                                <div key={field.id}>
                                    {label}
                                    <textarea
                                        id={id}
                                        required={field.required}
                                        rows={4}
                                        value={value}
                                        onChange={(e) => setAnswer(field.id, e.target.value)}
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none resize-y"
                                    />
                                </div>
                            );
                        }
                        if (field.type === 'select') {
                            return (
                                <div key={field.id}>
                                    {label}
                                    <select
                                        id={id}
                                        required={field.required}
                                        value={value}
                                        onChange={(e) => setAnswer(field.id, e.target.value)}
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                    >
                                        <option value="">Select...</option>
                                        {(field.options || []).map((option) => (
                                            <option key={option} value={option}>{option}</option>
                                        ))}
                                    </select>
                                </div>
                            );
                        }
                        if (field.type === 'checkbox') {
                            return (
                                <div key={field.id}>
                                    <label htmlFor={id} className="flex items-center gap-2 text-sm text-[#1B1F27]">
                                        <input
                                            id={id}
                                            type="checkbox"
                                            required={field.required}
                                            checked={Boolean(answers[field.id])}
                                            onChange={(e) => setAnswer(field.id, e.target.checked)}
                                        />
                                        <span>
                                            {field.label}
                                            {field.required && <span className="text-red-500"> *</span>}
                                        </span>
                                    </label>
                                </div>
                            );
                        }
                        const inputType = field.type === 'number' ? 'number'
                            : field.type === 'date' ? 'date'
                            : field.type === 'email' ? 'email'
                            : 'text';
                        return (
                            <div key={field.id}>
                                {label}
                                <input
                                    id={id}
                                    type={inputType}
                                    required={field.required}
                                    value={value}
                                    onChange={(e) => setAnswer(field.id, e.target.value)}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                                />
                            </div>
                        );
                    })}

                    <button
                        type="submit"
                        disabled={submitting}
                        className="w-full px-4 py-2.5 bg-[#3B54D6] hover:bg-[#3248b8] text-white rounded text-sm font-bold disabled:opacity-50"
                    >
                        {submitting ? 'Sending...' : form.requires_approval ? 'Submit for approval' : 'Submit'}
                    </button>
                    <p className="text-[11px] text-[#697180] text-center">
                        {form.requires_approval
                            ? 'Your answer goes to a reviewer first.'
                            : `Your answer creates a ${form.target_type === 'TASK' ? 'task' : 'ticket'} for the team.`}
                    </p>
                </form>
            </div>
        </div>
    );
};

export default PublicForm;
