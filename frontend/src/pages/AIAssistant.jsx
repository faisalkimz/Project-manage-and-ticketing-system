import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    MessageSquare, Send, Loader2, CheckCircle2, XCircle, FileText, ListTodo,
    Ticket as TicketIcon, Folder, BookOpen, AlertTriangle, Link2, ShieldCheck,
    Bookmark, Clock, Trash2, Share2, ChevronDown, ChevronUp,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../components/Toast';
import { SkeletonList } from '../components/Skeleton';
import Breadcrumbs from '../components/Breadcrumbs';

const listOf = (data) => (Array.isArray(data) ? data : (data?.results || []));
const errorText = (err, fallback) => {
    const data = err.response?.data;
    if (!data) return err.message || fallback;
    if (typeof data === 'string') return data;
    if (data.error) return typeof data.error === 'string' ? data.error : JSON.stringify(data.error);
    if (data.detail) return data.detail;
    return fallback;
};

const sourceIcon = (type) => {
    if (type === 'task') return <ListTodo size={14} />;
    if (type === 'ticket') return <TicketIcon size={14} />;
    if (type === 'project') return <Folder size={14} />;
    if (type === 'document' || type === 'wiki') return <BookOpen size={14} />;
    if (type === 'risk') return <AlertTriangle size={14} />;
    return <FileText size={14} />;
};

const shortDate = (value) => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
};

const reportText = (report) => {
    const content = report.content || {};
    if (typeof content.answer === 'string' && content.answer.trim()) return content.answer;
    if (Array.isArray(content.recommendations)) {
        return [content.summary, ...content.recommendations.map(item => `- ${item}`)]
            .filter(Boolean)
            .join('\n');
    }
    if (typeof content.summary === 'string' && content.summary.trim()) return content.summary;
    return report.summary || '';
};

const actionLabel = (action) => {
    if (action === 'CREATE_TASK') return 'Create task';
    if (action === 'UPDATE_TASK_STATUS') return 'Change task status';
    if (action === 'CREATE_TICKET') return 'Create ticket';
    if (action === 'CREATE_SUBTASKS') return 'Create subtasks';
    return action;
};

const AIAssistant = () => {
    const { showToast } = useToast();
    const [question, setQuestion] = useState('');
    const [asking, setAsking] = useState(false);
    const [result, setResult] = useState(null);
    const [pending, setPending] = useState([]);
    const [loadingPending, setLoadingPending] = useState(true);
    const [workingId, setWorkingId] = useState(null);
    const [aiStatus, setAiStatus] = useState(null);
    const [reports, setReports] = useState([]);
    const [history, setHistory] = useState([]);
    const [loadingLibrary, setLoadingLibrary] = useState(true);
    const [openReportId, setOpenReportId] = useState(null);
    const [saveOpen, setSaveOpen] = useState(false);
    const [saveTitle, setSaveTitle] = useState('');
    const [saving, setSaving] = useState(false);

    const fetchPending = async () => {
        try {
            const res = await api.get('/ai/actions/', { params: { status: 'PENDING' } });
            setPending(listOf(res.data).filter(row => row.status === 'PENDING'));
        } catch {
            setPending([]);
        } finally {
            setLoadingPending(false);
        }
    };

    const fetchLibrary = async () => {
        setLoadingLibrary(true);
        try {
            const [reportsRes, historyRes] = await Promise.all([
                api.get('/ai/reports/'),
                api.get('/ai/logs/', { params: { mine: 1, request_type: 'QA' } }),
            ]);
            setReports(listOf(reportsRes.data));
            setHistory(listOf(historyRes.data).slice(0, 10));
        } catch {
            setReports([]);
            setHistory([]);
        } finally {
            setLoadingLibrary(false);
        }
    };

    useEffect(() => {
        fetchPending();
        fetchLibrary();
        api.get('/ai/status/')
            .then(res => setAiStatus(res.data))
            .catch(() => setAiStatus(null));
    }, []);

    const ask = async (e) => {
        e?.preventDefault();
        const text = question.trim();
        if (!text || asking) return;
        setAsking(true);
        setResult(null);
        try {
            const res = await api.post('/ai/workspace/ask/', { question: text });
            setResult(res.data);
            if (res.data.proposed_action) {
                setQuestion('');
                fetchPending();
            }
        } catch (err) {
            showToast(errorText(err, 'Could not answer the question.'), 'error');
        } finally {
            setAsking(false);
        }
    };

    const decide = async (proposal, action) => {
        setWorkingId(proposal.id);
        try {
            const res = await api.post(`/ai/actions/${proposal.id}/${action}/`);
            if (action === 'confirm') {
                const outcome = res.data.result || {};
                const label = outcome.title || outcome.task_key || outcome.ticket_number || 'Action complete';
                showToast(`Confirmed: ${label}`, 'success');
                if (result?.proposed_action?.id === proposal.id) {
                    setResult(prev => ({ ...prev, proposed_action: res.data }));
                }
            } else {
                showToast('AI action cancelled.', 'info');
                if (result?.proposed_action?.id === proposal.id) {
                    setResult(prev => ({ ...prev, proposed_action: res.data }));
                }
            }
            fetchPending();
        } catch (err) {
            showToast(errorText(err, 'Could not complete the action.'), 'error');
            fetchPending();
        } finally {
            setWorkingId(null);
        }
    };

    const startSave = () => {
        const fallbackTitle = question.trim() || 'Workspace answer';
        setSaveTitle(fallbackTitle.slice(0, 200));
        setSaveOpen(true);
    };

    const saveReport = async () => {
        const title = saveTitle.trim();
        if (!title || !result || saving) return;
        setSaving(true);
        try {
            await api.post('/ai/reports/', {
                title,
                report_type: 'ANSWER',
                question: question.trim().slice(0, 1000),
                summary: String(result.answer || '').slice(0, 500),
                content: { answer: result.answer || '', sources: result.sources || [] },
            });
            showToast('Report saved.', 'success');
            setSaveOpen(false);
            fetchLibrary();
        } catch (err) {
            showToast(errorText(err, 'Could not save the report.'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const toggleShare = async (report) => {
        try {
            const res = await api.patch(`/ai/reports/${report.id}/`, { is_shared: !report.is_shared });
            setReports(prev => prev.map(row => (row.id === report.id ? res.data : row)));
            showToast(
                res.data.is_shared
                    ? 'Report shared with your company.'
                    : 'Report is private again.',
                'success'
            );
        } catch (err) {
            showToast(errorText(err, 'Could not change sharing.'), 'error');
        }
    };

    const deleteReport = async (report) => {
        try {
            await api.delete(`/ai/reports/${report.id}/`);
            setReports(prev => prev.filter(row => row.id !== report.id));
            showToast('Report deleted.', 'info');
        } catch (err) {
            showToast(errorText(err, 'Could not delete the report.'), 'error');
        }
    };

    const quickPrompts = [
        'What tasks are overdue?',
        'Show open tickets',
        'Where is the deployment guide?',
        'Show open project risks',
    ];

    const activeProposal = result?.proposed_action?.status === 'PENDING'
        ? result.proposed_action
        : null;
    const fallbackMode = Boolean(aiStatus && !aiStatus.configured);

    return (
        <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-6 pb-24 md:pb-8">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'AI Assistant' }]} />
            <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-[#EEF0FB] text-[#3B54D6]">
                    <MessageSquare size={22} />
                </div>
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-[22px] font-semibold text-[#1B1F27]">AI workspace assistant</h1>
                        {aiStatus && (
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                fallbackMode
                                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}>
                                {fallbackMode
                                    ? 'Rule-based mode · AI key not set'
                                    : `Live AI${aiStatus.provider ? ` · ${aiStatus.provider}` : ''}`}
                            </span>
                        )}
                    </div>
                    <p className="text-[#697180] mt-1 text-sm">
                        Ask about real projects, tasks, tickets, risks and knowledge. Any change to data waits for
                        your confirmation before it runs.
                    </p>
                </div>
            </div>

            {fallbackMode && (
                <div role="status" className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
                    <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-700" />
                    <div>
                        <p className="text-sm font-semibold">Real AI is off. Built-in rules are used instead.</p>
                        <p className="text-xs text-amber-800 mt-0.5">
                            No AI provider key is set on the server. Answers, summaries and suggestions use fixed rules, not a live AI model.
                        </p>
                    </div>
                </div>
            )}

            <form onSubmit={ask} className="bg-white p-4 rounded-lg border border-[#E3E6EB] shadow-sm">
                <label htmlFor="ai-question" className="sr-only">Question</label>
                <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                        id="ai-question"
                        rows={2}
                        value={question}
                        onChange={e => setQuestion(e.target.value)}
                        onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                ask();
                            }
                        }}
                        placeholder="Ask a question, or try: create task: Fix billing page in project Alpha"
                        className="flex-1 px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] resize-none"
                    />
                    <button
                        type="submit"
                        disabled={asking || !question.trim()}
                        className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 sm:self-start"
                    >
                        {asking ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                        {asking ? 'Thinking...' : 'Ask'}
                    </button>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                    {quickPrompts.map(prompt => (
                        <button
                            key={prompt}
                            type="button"
                            onClick={() => setQuestion(prompt)}
                            className="px-2.5 py-1 rounded-full border border-[#E3E6EB] bg-[#FBFBFC] text-[11px] text-[#697180] hover:text-[#1B1F27] hover:border-[#C5CFF5]"
                        >
                            {prompt}
                        </button>
                    ))}
                </div>
            </form>

            {result && (
                <div className="bg-white p-5 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#697180]">
                            <FileText size={14} className="text-[#3B54D6]" />
                            Answer {result.used_ai
                                ? `· AI model${aiStatus?.provider ? ` (${aiStatus.provider})` : ''}`
                                : fallbackMode
                                    ? '· built-in rules (AI key not set)'
                                    : '· workspace data'}
                        </div>
                        {!saveOpen ? (
                            <button
                                type="button"
                                onClick={startSave}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E3E6EB] hover:bg-[#F6F7F9] text-xs font-semibold text-[#4B5563] rounded-lg"
                            >
                                <Bookmark size={13} /> Save report
                            </button>
                        ) : (
                            <div className="flex flex-wrap items-center gap-2">
                                <label htmlFor="ai-report-title" className="sr-only">Report title</label>
                                <input
                                    id="ai-report-title"
                                    type="text"
                                    value={saveTitle}
                                    onChange={e => setSaveTitle(e.target.value)}
                                    maxLength={200}
                                    placeholder="Report title"
                                    className="px-3 py-1.5 border border-[#E3E6EB] rounded-lg text-xs outline-none focus:border-[#3B54D6] w-56"
                                />
                                <button
                                    type="button"
                                    onClick={saveReport}
                                    disabled={saving || !saveTitle.trim()}
                                    className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                                >
                                    {saving ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSaveOpen(false)}
                                    disabled={saving}
                                    className="px-3 py-1.5 border border-[#E3E6EB] text-[#4B5563] rounded-lg text-xs font-semibold"
                                >
                                    Cancel
                                </button>
                            </div>
                        )}
                    </div>
                    <p className="text-sm text-[#1B1F27] whitespace-pre-line leading-relaxed">{result.answer}</p>

                    {result.sources?.length > 0 && (
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-[#697180] mb-2">
                                Sources
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {result.sources.map(source => (
                                    <Link
                                        key={`${source.type}-${source.id}`}
                                        to={source.url || '#'}
                                        className="flex items-start gap-2 p-2.5 rounded-lg border border-[#EEF0F4] hover:border-[#C5CFF5] hover:bg-[#FBFBFC] transition-colors"
                                    >
                                        <span className="text-[#697180] mt-0.5">{sourceIcon(source.type)}</span>
                                        <span className="min-w-0">
                                            <span className="block text-xs font-semibold text-[#1B1F27] truncate">{source.title}</span>
                                            <span className="block text-[11px] text-[#697180] truncate">
                                                {source.type}{source.subtitle ? ` · ${source.subtitle}` : ''}
                                            </span>
                                        </span>
                                    </Link>
                                ))}
                            </div>
                        </div>
                    )}

                    {activeProposal && (
                        <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                            <div className="flex items-start gap-2">
                                <AlertTriangle size={17} className="text-amber-700 mt-0.5 shrink-0" />
                                <div>
                                    <p className="text-sm font-semibold text-amber-900">{actionLabel(activeProposal.action)} needs confirmation</p>
                                    <p className="text-xs text-amber-800 mt-0.5">{activeProposal.summary}</p>
                                </div>
                            </div>
                            <div className="flex gap-2 shrink-0">
                                <button
                                    onClick={() => decide(activeProposal, 'cancel')}
                                    disabled={workingId === activeProposal.id}
                                    className="px-3 py-1.5 bg-white border border-amber-300 text-amber-900 rounded-lg text-xs font-bold disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={() => decide(activeProposal, 'confirm')}
                                    disabled={workingId === activeProposal.id}
                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                                >
                                    <CheckCircle2 size={13} />
                                    {workingId === activeProposal.id ? 'Working...' : 'Confirm'}
                                </button>
                            </div>
                        </div>
                    )}

                    {result.proposed_action?.status === 'EXECUTED' && result.proposed_action.result?.url && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center justify-between gap-3">
                            <span className="flex items-center gap-2">
                                <CheckCircle2 size={16} /> Action completed.
                            </span>
                            <Link
                                to={result.proposed_action.result.url}
                                className="font-semibold underline inline-flex items-center gap-1"
                            >
                                Open result <Link2 size={13} />
                            </Link>
                        </div>
                    )}
                </div>
            )}

            <div className="bg-white p-5 rounded-lg border border-[#E3E6EB] shadow-sm space-y-3">
                <div className="flex items-center gap-2">
                    <ShieldCheck size={17} className="text-[#3B54D6]" />
                    <h2 className="text-[15px] font-semibold text-[#1B1F27]">Waiting for your confirmation</h2>
                </div>
                <p className="text-xs text-[#697180]">
                    AI can suggest changes, but it does not create tasks or tickets until you confirm here.
                </p>
                {loadingPending ? (
                    <SkeletonList items={2} />
                ) : pending.length === 0 ? (
                    <p className="text-sm text-[#697180]">No pending AI actions.</p>
                ) : (
                    <div className="space-y-2">
                        {pending.map(proposal => (
                            <div key={proposal.id} className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between p-3 rounded-lg border border-[#EEF0F4]">
                                <div>
                                    <p className="text-xs font-semibold text-[#1B1F27]">{actionLabel(proposal.action)}</p>
                                    <p className="text-xs text-[#697180] mt-0.5">{proposal.summary}</p>
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <button
                                        onClick={() => decide(proposal, 'cancel')}
                                        disabled={workingId === proposal.id}
                                        className="px-3 py-1.5 border border-[#E3E6EB] text-[#4B5563] rounded-lg text-xs font-bold disabled:opacity-50"
                                    >
                                        <XCircle size={13} className="inline mr-1" /> Cancel
                                    </button>
                                    <button
                                        onClick={() => decide(proposal, 'confirm')}
                                        disabled={workingId === proposal.id}
                                        className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold disabled:opacity-50"
                                    >
                                        {workingId === proposal.id ? 'Working...' : 'Confirm'}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div className="bg-white p-5 rounded-lg border border-[#E3E6EB] shadow-sm space-y-3">
                <div className="flex items-center gap-2">
                    <Bookmark size={17} className="text-[#3B54D6]" />
                    <h2 className="text-[15px] font-semibold text-[#1B1F27]">Saved reports</h2>
                </div>
                <p className="text-xs text-[#697180]">
                    Reports you chose to keep. Share a report so people in your company can open it.
                </p>
                {loadingLibrary ? (
                    <SkeletonList items={2} />
                ) : reports.length === 0 ? (
                    <p className="text-sm text-[#697180]">No saved reports yet. Ask a question and choose Save report.</p>
                ) : (
                    <div className="space-y-2">
                        {reports.map(report => {
                            const open = openReportId === report.id;
                            const text = reportText(report);
                            return (
                                <div key={report.id} className="rounded-lg border border-[#EEF0F4]">
                                    <button
                                        type="button"
                                        onClick={() => setOpenReportId(open ? null : report.id)}
                                        aria-expanded={open}
                                        className="w-full flex items-start justify-between gap-3 p-3 text-left hover:bg-[#FBFBFC] rounded-lg"
                                    >
                                        <span className="min-w-0">
                                            <span className="block text-xs font-semibold text-[#1B1F27] truncate">{report.title}</span>
                                            <span className="block text-[11px] text-[#697180] mt-0.5">
                                                {report.report_type_label || report.report_type}
                                                {report.project_name ? ` · ${report.project_name}` : ''}
                                                {report.created_at ? ` · ${shortDate(report.created_at)}` : ''}
                                            </span>
                                        </span>
                                        <span className="flex items-center gap-2 shrink-0">
                                            {report.is_shared && (
                                                <span className="px-2 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-[10px] font-semibold text-emerald-700">Shared</span>
                                            )}
                                            {open ? <ChevronUp size={15} className="text-[#697180]" /> : <ChevronDown size={15} className="text-[#697180]" />}
                                        </span>
                                    </button>
                                    {open && (
                                        <div className="px-3 pb-3 space-y-3 border-t border-[#EEF0F4] pt-3">
                                            {text ? (
                                                <p className="text-xs text-[#1B1F27] whitespace-pre-line leading-relaxed max-h-64 overflow-y-auto">{text}</p>
                                            ) : (
                                                <p className="text-xs text-[#697180]">This report has no text preview.</p>
                                            )}
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => toggleShare(report)}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E3E6EB] hover:bg-[#F6F7F9] text-xs font-semibold text-[#4B5563] rounded-lg"
                                                >
                                                    <Share2 size={13} />
                                                    {report.is_shared ? 'Stop sharing' : 'Share with company'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => deleteReport(report)}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-lg"
                                                >
                                                    <Trash2 size={13} /> Delete
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="bg-white p-5 rounded-lg border border-[#E3E6EB] shadow-sm space-y-3">
                <div className="flex items-center gap-2">
                    <Clock size={17} className="text-[#3B54D6]" />
                    <h2 className="text-[15px] font-semibold text-[#1B1F27]">Recent questions</h2>
                </div>
                <p className="text-xs text-[#697180]">Your last 10 questions and answers on this account.</p>
                {loadingLibrary ? (
                    <SkeletonList items={2} />
                ) : history.length === 0 ? (
                    <p className="text-sm text-[#697180]">No questions yet.</p>
                ) : (
                    <div className="divide-y divide-[#EEF0F4]">
                        {history.map(log => (
                            <div key={log.id} className="py-2.5 first:pt-0 last:pb-0">
                                <div className="flex items-start justify-between gap-3">
                                    <p className="text-xs font-semibold text-[#1B1F27] break-words">{log.input_text}</p>
                                    <span className="text-[10px] text-[#697180] shrink-0">{shortDate(log.created_at)}</span>
                                </div>
                                <p className="text-[11px] text-[#697180] mt-1 whitespace-pre-line line-clamp-3 break-words">
                                    {String(log.output_text || '').slice(0, 240)}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setQuestion(log.input_text || '')}
                                    className="mt-1 text-[11px] font-semibold text-[#3B54D6] hover:underline"
                                >
                                    Ask again
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default AIAssistant;
