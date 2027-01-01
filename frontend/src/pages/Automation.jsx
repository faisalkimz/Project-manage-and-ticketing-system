import { useState, useEffect } from 'react';
import { 
    Zap, 
    Play, 
    Plus, 
    Trash2, 
    CheckCircle2, 
    AlertCircle, 
    Clock, 
    ArrowRight, 
    RefreshCw, 
    X, 
    Check, 
    Sliders, 
    Bell, 
    UserCheck, 
    Layers, 
    Activity,
    Loader2
} from 'lucide-react';
import api from '../services/api';
import { Skeleton } from '../components/Skeleton';
import { SkeletonList } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import Breadcrumbs from '../components/Breadcrumbs';

const executionStatusClass = (status) => {
    if (status === 'SUCCESS') return 'bg-emerald-100 text-emerald-800';
    if (status === 'PARTIAL') return 'bg-amber-100 text-amber-800';
    if (status === 'SKIPPED') return 'bg-slate-100 text-slate-700';
    return 'bg-red-100 text-red-800';
};

const blankRule = () => ({
    name: '',
    description: '',
    target_model: 'task',
    trigger_type: 'STATUS_CHANGE',
    trigger_field: 'status',
    trigger_operator: 'eq',
    trigger_value: 'DONE',
    days_before: 1,
    schedule_cron: '0 9 * * 1-5',
    action_type: 'send_notification',
    action_user_id: '',
    action_message: 'Task status updated automatically.',
    action_verb: 'requires your attention',
    action_status: 'DONE',
    action_priority: 'HIGH',
    action_days: 3,
    action_title: '',
    action_description: '',
    action_tag_id: '',
    action_project_name: '',
    action_project_status: '',
    action_project_health: '',
    action_project_end_date: '',
    action_project_description: '',
    action_webhook_id: '',
});

const ruleActionLabels = {
    send_notification: 'Notify user',
    assign_to: 'Assign user',
    update_status: 'Update status',
    set_priority: 'Set priority',
    set_due_date: 'Set due date',
    create_task: 'Create follow-up task',
    add_label: 'Add label',
    update_project: 'Update project details',
    trigger_webhook: 'Trigger webhook',
};

const ruleFormFromSuggestion = (suggestion) => {
    const form = blankRule();
    form.name = suggestion.name || form.name;
    form.description = suggestion.description || form.description;
    form.target_model = suggestion.target_model || 'task';
    form.trigger_type = suggestion.trigger_type || 'STATUS_CHANGE';
    const conditions = suggestion.trigger_conditions || {};
    if (form.trigger_type === 'DUE_DATE_APPROACHING') {
        form.days_before = conditions.days_before ?? 1;
    }
    if (form.trigger_type === 'SCHEDULED') {
        form.schedule_cron = suggestion.schedule_cron || form.schedule_cron;
    }
    const conditionKey = Object.keys(conditions).find(key => key !== 'days_before');
    if (conditionKey) {
        const [field, operator] = conditionKey.split('__');
        if (['status', 'priority', 'title', 'assigned_to_id', 'story_points'].includes(field)) {
            form.trigger_field = field;
        }
        if (operator) form.trigger_operator = operator;
        const raw = conditions[conditionKey];
        form.trigger_value = Array.isArray(raw) ? raw.join(',') : String(raw ?? '');
    }
    const action = (suggestion.actions || [])[0] || {};
    if (action.type) form.action_type = action.type;
    if (action.type === 'send_notification') {
        form.action_message = action.message || form.action_message;
        form.action_verb = action.verb || form.action_verb;
    } else if (action.type === 'update_status') {
        form.action_status = action.status || form.action_status;
    } else if (action.type === 'set_priority' || action.type === 'create_task') {
        form.action_priority = action.priority || form.action_priority;
    } else if (action.type === 'update_project') {
        const fields = action.fields || {};
        if (fields.name) form.action_project_name = fields.name;
        if (fields.description) form.action_project_description = fields.description;
        if (fields.status) form.action_project_status = fields.status;
        if (fields.health_status) form.action_project_health = fields.health_status;
        if (fields.end_date) form.action_project_end_date = fields.end_date;
    }
    if (action.type === 'set_due_date' || action.type === 'create_task') {
        form.action_days = action.due_in_days ?? form.action_days;
    }
    if (action.type === 'create_task') {
        form.action_title = action.title || form.action_title;
        form.action_description = action.description || form.action_description;
    }
    return form;
};

const Automation = () => {
    const { showToast } = useToast();
    const [activeTab, setActiveTab] = useState('rules'); // 'rules', 'templates', 'executions'
    
    // Data states
    const [rules, setRules] = useState([]);
    const [templates, setTemplates] = useState([]);
    const [executions, setExecutions] = useState([]);
    const [users, setUsers] = useState([]);
    const [webhooks, setWebhooks] = useState([]);
    const [tags, setTags] = useState([]);
    const [loading, setLoading] = useState(true);
    const [actionLoadingId, setActionLoadingId] = useState(null);

    // Modal states
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [selectedTemplate, setSelectedTemplate] = useState(null);
    const [newRule, setNewRule] = useState(blankRule());
    const [runningScheduled, setRunningScheduled] = useState(false);

    // AI rule suggestion states
    const [aiPrompt, setAiPrompt] = useState('');
    const [aiSuggestions, setAiSuggestions] = useState([]);
    const [isGeneratingAiRule, setIsGeneratingAiRule] = useState(false);

    const handleGenerateAiRule = async () => {
        if (!aiPrompt.trim()) return;
        setIsGeneratingAiRule(true);
        setAiSuggestions([]);
        try {
            const res = await api.post('/ai/automation-suggestions/', {
                prompt: aiPrompt.trim(),
            });
            const suggestions = res.data.suggestions || [];
            setAiSuggestions(suggestions);
            if (suggestions.length === 0) {
                showToast('No rule suggestion found. Add more detail to the request.', 'info');
            } else {
                showToast(
                    res.data.used_ai
                        ? 'AI suggested rules to review.'
                        : 'Built-in rules suggested rules to review.',
                    'success'
                );
            }
        } catch (err) {
            console.error('Failed to suggest rule:', err);
            showToast(err.response?.data?.error || 'Failed to suggest a rule', 'error');
        } finally {
            setIsGeneratingAiRule(false);
        }
    };

    const handleUseSuggestion = (suggestion) => {
        setNewRule(ruleFormFromSuggestion(suggestion));
        setAiSuggestions([]);
        setShowCreateModal(true);
    };

    useEffect(() => {
        fetchRules();
        fetchTemplates();
        fetchExecutions();
        api.get('/users/list/')
            .then(res => setUsers(res.data.results || res.data || []))
            .catch(() => {});
        api.get('/automation/webhooks/')
            .then(res => setWebhooks(res.data.results || res.data || []))
            .catch(() => {});
        api.get('/projects/tags/')
            .then(res => setTags(res.data.results || res.data || []))
            .catch(() => {});
    }, []);

    const fetchRules = async () => {
        try {
            setLoading(true);
            const res = await api.get('/automation/rules/');
            setRules(res.data.results || res.data || []);
        } catch (err) {
            console.error('Failed to fetch rules:', err);
        } finally {
            setLoading(false);
        }
    };

    const fetchTemplates = async () => {
        try {
            const res = await api.get('/automation/templates/');
            setTemplates(res.data.results || res.data || []);
        } catch (err) {
            console.error('Failed to fetch templates:', err);
        }
    };

    const fetchExecutions = async () => {
        try {
            const res = await api.get('/automation/executions/');
            setExecutions(res.data.results || res.data || []);
        } catch (err) {
            console.error('Failed to fetch executions:', err);
        }
    };

    const handleToggleRuleActive = async (ruleId) => {
        setActionLoadingId(ruleId);
        try {
            const res = await api.post(`/automation/rules/${ruleId}/toggle_active/`);
            setRules(prev => prev.map(r => r.id === ruleId ? { ...r, is_active: res.data.is_active } : r));
            showToast(res.data.message || 'Rule status updated', 'success');
        } catch (err) {
            showToast('Failed to toggle rule state', 'error');
        } finally {
            setActionLoadingId(null);
        }
    };

    const handleTestRuleExecution = async (ruleId) => {
        setActionLoadingId(ruleId);
        try {
            const res = await api.post(`/automation/rules/${ruleId}/test_execution/`);
            const execution = res.data.execution;
            if (execution?.status === 'SUCCESS') {
                showToast('Test run succeeded.', 'success');
            } else {
                showToast(res.data.message || `Test run ${execution?.status || 'finished'}.`, 'error');
            }
            fetchRules();
            fetchExecutions();
        } catch (err) {
            showToast(err.response?.data?.error || 'Test run failed', 'error');
        } finally {
            setActionLoadingId(null);
        }
    };

    const handleDeleteRule = async (ruleId) => {
        try {
            await api.delete(`/automation/rules/${ruleId}/`);
            setRules(prev => prev.filter(r => r.id !== ruleId));
            showToast('Rule deleted', 'success');
        } catch (err) {
            showToast('Failed to delete rule', 'error');
        }
    };

    const handleCreateRule = async (e) => {
        e.preventDefault();
        const actionType = newRule.action_type;
        if (['send_notification', 'assign_to'].includes(actionType) && !newRule.action_user_id) {
            showToast('Choose a user for this action', 'info');
            return;
        }
        if (actionType === 'trigger_webhook' && !newRule.action_webhook_id) {
            showToast('Choose a webhook for this action', 'info');
            return;
        }
        if (actionType === 'add_label' && !newRule.action_tag_id) {
            showToast('Choose a label for this action', 'info');
            return;
        }
        const projectFields = {};
        if (actionType === 'update_project') {
            if (newRule.action_project_name.trim()) projectFields.name = newRule.action_project_name.trim();
            if (newRule.action_project_description.trim()) projectFields.description = newRule.action_project_description.trim();
            if (newRule.action_project_status) projectFields.status = newRule.action_project_status;
            if (newRule.action_project_health) projectFields.health_status = newRule.action_project_health;
            if (newRule.action_project_end_date) projectFields.end_date = newRule.action_project_end_date;
            if (Object.keys(projectFields).length === 0) {
                showToast('Set at least one project field', 'info');
                return;
            }
        }
        const conditions = {};
        if (newRule.trigger_type === 'DUE_DATE_APPROACHING') {
            conditions.days_before = Number(newRule.days_before) || 1;
        } else if (!['SCHEDULED', 'OVERDUE'].includes(newRule.trigger_type) && newRule.trigger_field && newRule.trigger_value !== '') {
            const op = newRule.trigger_operator;
            let value = newRule.trigger_value;
            if (['in', 'not_in'].includes(op)) {
                value = String(value).split(',').map(part => part.trim()).filter(Boolean);
            } else if (op === 'isnull') {
                value = ['true', '1', 'yes'].includes(String(value).toLowerCase());
            }
            conditions[`${newRule.trigger_field}__${op}`] = value;
        }
        const action = { type: actionType };
        if (actionType === 'send_notification') {
            action.user_ids = [Number(newRule.action_user_id)];
            action.message = newRule.action_message;
            action.verb = newRule.action_verb;
        } else if (actionType === 'assign_to') {
            action.user_id = Number(newRule.action_user_id);
        } else if (actionType === 'update_status') {
            action.status = newRule.action_status;
        } else if (actionType === 'set_priority') {
            action.priority = newRule.action_priority;
        } else if (actionType === 'set_due_date') {
            action.due_in_days = Number(newRule.action_days) || 1;
        } else if (actionType === 'create_task') {
            action.title = newRule.action_title || 'Follow-up task';
            action.description = newRule.action_description;
            action.priority = newRule.action_priority;
            action.due_in_days = Number(newRule.action_days) || 1;
        } else if (actionType === 'add_label') {
            action.tag_id = Number(newRule.action_tag_id);
        } else if (actionType === 'update_project') {
            action.fields = projectFields;
        } else if (actionType === 'trigger_webhook') {
            action.webhook_id = Number(newRule.action_webhook_id);
        }
        try {
            const payload = {
                name: newRule.name,
                description: newRule.description,
                target_model: newRule.target_model,
                trigger_type: newRule.trigger_type,
                trigger_conditions: conditions,
                actions: [action],
                is_scheduled: newRule.trigger_type === 'SCHEDULED',
                schedule_cron: newRule.trigger_type === 'SCHEDULED' ? newRule.schedule_cron : '',
                is_active: true,
            };
            const res = await api.post('/automation/rules/', payload);
            setRules([res.data, ...rules]);
            setShowCreateModal(false);
            setNewRule(blankRule());
            showToast('Automation rule created!', 'success');
        } catch (err) {
            console.error('Failed to create rule:', err);
            showToast('Failed to create automation rule', 'error');
        }
    };

    const handleUseTemplate = async (template) => {
        try {
            const res = await api.post(`/automation/templates/${template.id}/use_template/`, {
                name: `${template.name} (Active)`
            });
            setRules([res.data, ...rules]);
            setSelectedTemplate(null);
            setActiveTab('rules');
            showToast(`Activated template: ${template.name}`, 'success');
        } catch (err) {
            console.error('Failed to apply template:', err);
            showToast('Failed to activate template', 'error');
        }
    };

    return (
        <div className="px-4 md:px-7 py-5 md:py-6 pb-24 md:pb-8 max-w-6xl mx-auto space-y-5">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Automation' }]} />
            {/* Header */}
            <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <p className="eyebrow mb-1">Workflow</p>
                    <h1 className="page-title">Automation</h1>
                    <p className="meta mt-1">
                        Event triggers and scheduled rules that update work without manual steps.
                    </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        disabled={runningScheduled}
                        onClick={async () => {
                            setRunningScheduled(true);
                            try {
                                const res = await api.post('/automation/rules/run-scheduled/', {});
                                showToast(`Executed ${res.data.executed_count || 0} scheduled rule(s).`, 'success');
                                fetchRules();
                                fetchExecutions();
                            } catch (err) {
                                showToast('Failed to run scheduled rules', 'error');
                            } finally {
                                setRunningScheduled(false);
                            }
                        }}
                        className="btn btn-secondary"
                    >
                        <Clock size={14} strokeWidth={1.9} /> {runningScheduled ? 'Running…' : 'Run scheduled'}
                    </button>
                    <button
                        onClick={() => setShowCreateModal(true)}
                        className="btn btn-primary"
                    >
                        <Plus size={14} strokeWidth={1.9} /> New rule
                    </button>
                </div>
            </header>

            {/* Navigation Tabs */}
            <div className="flex border-b border-[#E3E6EB] gap-6 -mt-1">
                {[
                    { id: 'rules', label: 'Rules', count: rules.length, icon: Sliders },
                    { id: 'templates', label: 'Templates', count: templates.length, icon: Layers },
                    { id: 'executions', label: 'Execution log', count: executions.length, icon: Activity }
                ].map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative pb-2.5 pt-1 text-[13px] flex items-center gap-1.5 transition-colors ${
                            activeTab === tab.id
                                ? 'text-[#1B1F27] font-medium'
                                : 'text-[#697180] hover:text-[#1B1F27]'
                        }`}
                    >
                        <tab.icon size={13} strokeWidth={1.9} />
                        {tab.label}
                        <span className="meta tabular">{tab.count}</span>
                        {activeTab === tab.id && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1B1F27]" />}
                    </button>
                ))}
            </div>

            {/* TAB 1: ACTIVE RULES */}
            {activeTab === 'rules' && (
                <div className="space-y-4">
                    {/* AI rule suggestions */}
                    <div className="p-3 border border-[#E3E6EB] bg-[#FBFBFC] rounded">
                        <div className="flex items-center gap-1.5 mb-1">
                            <span className="text-[12px] font-medium text-[#1B1F27]">Rule suggestions</span>
                        </div>
                        <p className="meta mb-2.5">
                            Describe a rule in plain English. For example: “When a critical bug is reported, notify the team lead.”
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2">
                            <input
                                type="text"
                                placeholder="When a task moves to Done, notify the team…"
                                value={aiPrompt}
                                onChange={e => setAiPrompt(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') handleGenerateAiRule(); }}
                                className="field flex-1"
                                aria-label="Describe an automation rule"
                            />
                            <button
                                type="button"
                                onClick={handleGenerateAiRule}
                                disabled={isGeneratingAiRule || !aiPrompt.trim()}
                                className="btn btn-secondary shrink-0"
                            >
                                {isGeneratingAiRule
                                    ? <><Skeleton className="w-3 h-3 rounded-full" /> Suggesting…</>
                                    : <>Suggest rules</>}
                            </button>
                        </div>
                        {aiSuggestions.length > 0 && (
                            <div className="mt-3 grid gap-2">
                                <p className="meta">Open a suggestion in the rule form to review it and pick recipients.</p>
                                {aiSuggestions.map((suggestion, index) => (
                                    <div
                                        key={`${suggestion.name}-${index}`}
                                        className="bg-white border border-[#E3E6EB] rounded p-3 flex flex-col sm:flex-row sm:items-center gap-3"
                                    >
                                        <div className="flex-1 min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="text-[13px] font-medium text-[#1B1F27]">{suggestion.name}</span>
                                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                                                    {suggestion.target_model}
                                                </span>
                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 uppercase">
                                                    {suggestion.trigger_type}
                                                </span>
                                            </div>
                                            {suggestion.description && (
                                                <p className="meta mt-1">{suggestion.description}</p>
                                            )}
                                            <p className="text-[11px] text-[#697180] mt-1">
                                                Actions: {(suggestion.actions || []).map(action => ruleActionLabels[action.type] || action.type).join(', ')}
                                            </p>
                                            {suggestion.reason && (
                                                <p className="text-[11px] text-[#697180] mt-1">{suggestion.reason}</p>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleUseSuggestion(suggestion)}
                                            className="btn btn-secondary shrink-0"
                                        >
                                            Use suggestion
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    {loading ? (
                        <div className="py-12 text-center text-[#697180] flex items-center justify-center gap-2">
                            <div className="p-4"><SkeletonList items={4} /></div>
                        </div>
                    ) : rules.length === 0 ? (
                        <div className="empty-state bg-white border border-dashed border-[#E3E6EB] rounded">
                            <Zap size={22} strokeWidth={1.6} className="text-[#C9CFD9] mb-3" />
                            <h3 className="text-[14px] font-semibold text-[#1B1F27]">No automation rules yet</h3>
                            <p className="meta mt-1 max-w-sm">
                                Save hours of manual updates by setting up rules or activating one of our pre-built recipe templates.
                            </p>
                            <div className="mt-4 flex justify-center gap-3">
                                <button
                                    onClick={() => setActiveTab('templates')}
                                    className="btn btn-secondary"
                                >
                                    Browse Templates
                                </button>
                                <button
                                    onClick={() => setShowCreateModal(true)}
                                    className="btn btn-primary"
                                >
                                    Create Custom Rule
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-4">
                            {rules.map(rule => {
                                const isLoading = actionLoadingId === rule.id;
                                return (
                                    <div
                                        key={rule.id}
                                        className={`bg-white p-5 rounded border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                                            rule.is_active ? 'border-[#E3E6EB]' : 'border-slate-200 bg-slate-50'
                                        }`}
                                    >
                                        <div className="space-y-2 flex-1 min-w-0">
                                            <div className="flex items-center gap-3">
                                                <span className={`w-2.5 h-2.5 rounded-full ${rule.is_active ? 'bg-emerald-500 ring-2 ring-emerald-200' : 'bg-slate-400'}`} />
                                                <h3 className="font-medium text-[#1B1F27] text-base truncate">{rule.name}</h3>
                                                <span className="text-[10px] font-mono px-2 py-0.5 rounded font-medium uppercase bg-slate-100 text-slate-700">
                                                    {rule.target_model || 'task'}
                                                </span>
                                                <span className="text-[10px] px-2 py-0.5 rounded font-medium uppercase bg-blue-50 text-blue-700">
                                                    {rule.trigger_type}
                                                </span>
                                            </div>
                                            <p className="text-xs text-[#697180] leading-relaxed">
                                                {rule.description || 'Executes automated actions when trigger conditions match.'}
                                            </p>
                                            <div className="flex items-center gap-4 text-xs text-[#697180] pt-1">
                                                <span>Runs: <strong className="text-[#1B1F27]">{rule.execution_count}</strong></span>
                                                <span>Last run: <strong className="text-[#1B1F27]">{rule.last_executed ? new Date(rule.last_executed).toLocaleString() : 'Never'}</strong></span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <button
                                                onClick={() => handleTestRuleExecution(rule.id)}
                                                disabled={isLoading}
                                                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors"
                                                title="Execute a test run of this rule"
                                            >
                                                <Play size={13} /> Test Run
                                            </button>
                                            <button
                                                onClick={() => handleToggleRuleActive(rule.id)}
                                                disabled={isLoading}
                                                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                                                    rule.is_active 
                                                        ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200' 
                                                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                                }`}
                                            >
                                                {rule.is_active ? 'Active' : 'Disabled'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteRule(rule.id)}
                                                aria-label={`Delete rule ${rule.name}`}
                                                className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                                title="Delete rule"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* TAB 2: RECIPE TEMPLATES */}
            {activeTab === 'templates' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {templates.map(tmpl => (
                        <div key={tmpl.id} className="bg-white p-6 rounded border border-[#E3E6EB] transition-shadow flex flex-col justify-between">
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded-[3px] bg-[#F2F3F6] text-[#4B5563]">
                                        {tmpl.category}
                                    </span>
                                    <span className="text-xs text-[#697180]">Used {tmpl.usage_count} times</span>
                                </div>
                                <h3 className="font-medium text-[#1B1F27] text-base mb-1.5">{tmpl.name}</h3>
                                <p className="text-xs text-[#697180] leading-relaxed mb-4">{tmpl.description}</p>
                            </div>

                            <button
                                onClick={() => handleUseTemplate(tmpl)}
                                className="btn btn-secondary w-full"
                            >
                                Use template
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {/* TAB 3: EXECUTION LOGS */}
            {activeTab === 'executions' && (
                <div className="bg-white rounded border border-[#E3E6EB] overflow-hidden">
                    <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-slate-50">
                        <h3 className="font-medium text-[#1B1F27] text-sm">Recent Execution History</h3>
                        <button
                            onClick={fetchExecutions}
                            className="text-xs font-semibold text-[#3B54D6] hover:underline flex items-center gap-1"
                        >
                            <RefreshCw size={12} /> Refresh
                        </button>
                    </div>

                    {executions.length === 0 ? (
                        <div className="py-12 text-center text-[#697180] text-sm">
                            No execution history recorded yet. Rules log each run automatically.
                        </div>
                    ) : (
                        <div className="divide-y divide-[#EEF0F4]">
                            {executions.map(exec => (
                                <div key={exec.id} className="p-4 flex items-center justify-between text-xs">
                                    <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                            <span className={`px-2 py-0.5 rounded font-medium uppercase text-[10px] ${
                                                executionStatusClass(exec.status)
                                            }`}>
                                                {exec.status}
                                            </span>
                                            <span className="font-medium text-[#1B1F27]">{exec.rule_name || `Rule #${exec.rule}`}</span>
                                        </div>
                                        <p className="text-[#697180] font-mono whitespace-pre-line">{exec.execution_log || 'Action executed successfully.'}</p>
                                    </div>
                                    <div className="text-right text-[#697180]">
                                        <div>{new Date(exec.executed_at).toLocaleTimeString()}</div>
                                        <div className="text-[10px]">{new Date(exec.executed_at).toLocaleDateString()}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Modal: Create Custom Automation Rule */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded w-full max-w-lg overflow-hidden animate-scale-in border border-slate-200">
                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-slate-50">
                            <h3 className="font-medium text-[#1B1F27] text-base flex items-center gap-2">
                                <Zap size={18} className="text-amber-500" /> Create Custom Automation Rule
                            </h3>
                            <button onClick={() => setShowCreateModal(false)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>

                        <form onSubmit={handleCreateRule} className="p-6 space-y-4 text-sm">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Rule Name</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. Auto-Notify Team on Critical Bug"
                                    value={newRule.name}
                                    onChange={e => setNewRule({ ...newRule, name: e.target.value })}
                                    className="w-full px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Target Entity</label>
                                <select
                                    value={newRule.target_model}
                                    onChange={e => setNewRule({ ...newRule, target_model: e.target.value })}
                                    className="w-full px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                                >
                                    <option value="task">Tasks</option>
                                    <option value="ticket">Tickets</option>
                                    <option value="project">Projects</option>
                                    <option value="document">Documents</option>
                                    <option value="timeentry">Time entries</option>
                                    <option value="timesheet">Timesheets</option>
                                </select>
                            </div>

                            <div className="p-4 bg-slate-50 rounded border border-slate-200 space-y-3">
                                <h4 className="text-xs font-medium text-slate-700 uppercase">Trigger: When this happens</h4>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Event</label>
                                        <select
                                            value={newRule.trigger_type}
                                            onChange={e => {
                                                const trigger_type = e.target.value;
                                                setNewRule({
                                                    ...newRule,
                                                    trigger_type,
                                                    trigger_value: ['FORM_SUBMITTED', 'APPROVAL_GRANTED', 'OVERDUE'].includes(trigger_type) ? '' : newRule.trigger_value,
                                                });
                                            }}
                                            className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                        >
                                            <option value="CREATED">Item Created</option>
                                            <option value="UPDATED">Item Updated</option>
                                            <option value="STATUS_CHANGE">Status Changes</option>
                                            <option value="ASSIGNMENT">Assigned</option>
                                            <option value="PRIORITY_CHANGE">Priority Changes</option>
                                            <option value="DUE_DATE_CHANGED">Due Date Changes</option>
                                            <option value="COMMENT_ADDED">Comment Added</option>
                                            <option value="DUE_DATE_APPROACHING">Due Date Approaching</option>
                                            <option value="OVERDUE">Overdue</option>
                                            <option value="FORM_SUBMITTED">Form Submitted</option>
                                            <option value="APPROVAL_GRANTED">Approval Granted</option>
                                            <option value="SCHEDULED">Scheduled Time (Cron)</option>
                                        </select>
                                    </div>
                                    <div>
                                        {newRule.trigger_type === 'SCHEDULED' && (
                                            <>
                                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cron Schedule</label>
                                                <input
                                                    type="text"
                                                    value={newRule.schedule_cron}
                                                    onChange={e => setNewRule({ ...newRule, schedule_cron: e.target.value })}
                                                    placeholder="0 9 * * 1-5"
                                                    className="w-full px-3 py-1.5 border rounded text-xs bg-white font-mono"
                                                />
                                            </>
                                        )}
                                        {newRule.trigger_type === 'DUE_DATE_APPROACHING' && (
                                            <>
                                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Days Before Due</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={newRule.days_before}
                                                    onChange={e => setNewRule({ ...newRule, days_before: e.target.value })}
                                                    className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                                />
                                            </>
                                        )}
                                    </div>
                                </div>
                                {!['SCHEDULED', 'DUE_DATE_APPROACHING', 'OVERDUE'].includes(newRule.trigger_type) && (
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Condition Field</label>
                                            <select
                                                value={newRule.trigger_field}
                                                onChange={e => setNewRule({ ...newRule, trigger_field: e.target.value })}
                                                className="w-full px-2 py-1.5 border rounded text-xs bg-white"
                                            >
                                                <option value="status">Status</option>
                                                <option value="priority">Priority</option>
                                                <option value="title">Title</option>
                                                <option value="assigned_to_id">Assignee ID</option>
                                                <option value="story_points">Story points</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Operator</label>
                                            <select
                                                value={newRule.trigger_operator}
                                                onChange={e => setNewRule({ ...newRule, trigger_operator: e.target.value })}
                                                className="w-full px-2 py-1.5 border rounded text-xs bg-white"
                                            >
                                                <option value="eq">Equals</option>
                                                <option value="ne">Not equals</option>
                                                <option value="in">In list</option>
                                                <option value="not_in">Not in list</option>
                                                <option value="icontains">Contains</option>
                                                <option value="startswith">Starts with</option>
                                                <option value="endswith">Ends with</option>
                                                <option value="gte">At least</option>
                                                <option value="lte">At most</option>
                                                <option value="isnull">Is empty</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Value (optional)</label>
                                            <input
                                                type="text"
                                                value={newRule.trigger_value}
                                                onChange={e => setNewRule({ ...newRule, trigger_value: e.target.value })}
                                                placeholder={newRule.trigger_operator === 'in' ? 'HIGH,CRITICAL' : 'e.g. DONE'}
                                                className="w-full px-2 py-1.5 border rounded text-xs bg-white"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="p-4 bg-blue-50/60 rounded border border-blue-200 space-y-3">
                                <h4 className="text-xs font-medium text-blue-900 uppercase">Action: Then execute this</h4>
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Action Type</label>
                                    <select
                                        value={newRule.action_type}
                                        onChange={e => setNewRule({ ...newRule, action_type: e.target.value })}
                                        className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                    >
                                        <option value="send_notification">Send Notification</option>
                                        <option value="assign_to">Assign To User</option>
                                        <option value="update_status">Update Status</option>
                                        <option value="set_priority">Set Priority</option>
                                        <option value="set_due_date">Set Due Date</option>
                                        <option value="create_task">Create Follow-up Task</option>
                                        <option value="add_label">Add Label</option>
                                        <option value="update_project">Update Project Details</option>
                                        <option value="trigger_webhook">Trigger Webhook</option>
                                    </select>
                                </div>
                                {['send_notification', 'assign_to'].includes(newRule.action_type) && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                {newRule.action_type === 'assign_to' ? 'Assign To' : 'Notify User'}
                                            </label>
                                            <select
                                                value={newRule.action_user_id}
                                                onChange={e => setNewRule({ ...newRule, action_user_id: e.target.value })}
                                                className="w-full px-2 py-1.5 border rounded text-xs bg-white"
                                            >
                                                <option value="">Select a user</option>
                                                {users.map(person => (
                                                    <option key={person.id} value={person.id}>{person.username}</option>
                                                ))}
                                            </select>
                                        </div>
                                        {newRule.action_type === 'send_notification' && (
                                            <div>
                                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Message</label>
                                                <input
                                                    type="text"
                                                    value={newRule.action_message}
                                                    onChange={e => setNewRule({ ...newRule, action_message: e.target.value })}
                                                    className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}
                                {newRule.action_type === 'update_status' && (
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">New Status</label>
                                        <input
                                            type="text"
                                            value={newRule.action_status}
                                            onChange={e => setNewRule({ ...newRule, action_status: e.target.value })}
                                            placeholder="e.g. DONE, REVIEW or RESOLVED"
                                            className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                        />
                                    </div>
                                )}
                                {['set_priority', 'create_task'].includes(newRule.action_type) && (
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Priority</label>
                                        <select
                                            value={newRule.action_priority}
                                            onChange={e => setNewRule({ ...newRule, action_priority: e.target.value })}
                                            className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                        >
                                            <option value="LOW">Low</option>
                                            <option value="MEDIUM">Medium</option>
                                            <option value="HIGH">High</option>
                                            <option value="CRITICAL">Critical</option>
                                        </select>
                                    </div>
                                )}
                                {['set_due_date', 'create_task'].includes(newRule.action_type) && (
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Due In (days)</label>
                                        <input
                                            type="number"
                                            value={newRule.action_days}
                                            onChange={e => setNewRule({ ...newRule, action_days: e.target.value })}
                                            className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                        />
                                    </div>
                                )}
                                {newRule.action_type === 'create_task' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Task Title</label>
                                            <input
                                                type="text"
                                                value={newRule.action_title}
                                                onChange={e => setNewRule({ ...newRule, action_title: e.target.value })}
                                                placeholder="Follow-up task"
                                                className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Description</label>
                                            <input
                                                type="text"
                                                value={newRule.action_description}
                                                onChange={e => setNewRule({ ...newRule, action_description: e.target.value })}
                                                className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                            />
                                        </div>
                                    </div>
                                )}
                                {newRule.action_type === 'add_label' && (
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Label</label>
                                        <select
                                            value={newRule.action_tag_id}
                                            onChange={e => setNewRule({ ...newRule, action_tag_id: e.target.value })}
                                            className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                        >
                                            <option value="">Select a label</option>
                                            {tags.map(tag => (
                                                <option key={tag.id} value={tag.id}>{tag.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                {newRule.action_type === 'update_project' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Project Name</label>
                                            <input
                                                type="text"
                                                value={newRule.action_project_name}
                                                onChange={e => setNewRule({ ...newRule, action_project_name: e.target.value })}
                                                placeholder="Leave blank to keep"
                                                className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Project Status</label>
                                            <select
                                                value={newRule.action_project_status}
                                                onChange={e => setNewRule({ ...newRule, action_project_status: e.target.value })}
                                                className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                            >
                                                <option value="">Leave unchanged</option>
                                                <option value="PLANNING">Planning</option>
                                                <option value="ACTIVE">Active</option>
                                                <option value="ON_HOLD">On Hold</option>
                                                <option value="COMPLETED">Completed</option>
                                                <option value="CANCELLED">Cancelled</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Project Health</label>
                                            <select
                                                value={newRule.action_project_health}
                                                onChange={e => setNewRule({ ...newRule, action_project_health: e.target.value })}
                                                className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                            >
                                                <option value="">Leave unchanged</option>
                                                <option value="HEALTHY">Healthy</option>
                                                <option value="AT_RISK">At Risk</option>
                                                <option value="OFF_TRACK">Off Track</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">End Date</label>
                                            <input
                                                type="date"
                                                value={newRule.action_project_end_date}
                                                onChange={e => setNewRule({ ...newRule, action_project_end_date: e.target.value })}
                                                className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                            />
                                        </div>
                                        <div className="sm:col-span-2">
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Description</label>
                                            <input
                                                type="text"
                                                value={newRule.action_project_description}
                                                onChange={e => setNewRule({ ...newRule, action_project_description: e.target.value })}
                                                placeholder="Leave blank to keep"
                                                className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                            />
                                        </div>
                                    </div>
                                )}
                                {newRule.action_type === 'trigger_webhook' && (
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Webhook</label>
                                        <select
                                            value={newRule.action_webhook_id}
                                            onChange={e => setNewRule({ ...newRule, action_webhook_id: e.target.value })}
                                            className="w-full px-3 py-1.5 border rounded text-xs bg-white"
                                        >
                                            <option value="">Select a webhook</option>
                                            {webhooks.map(hook => (
                                                <option key={hook.id} value={hook.id}>{hook.name} ({hook.event})</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <button
                                    type="button"
                                    onClick={() => setShowCreateModal(false)}
                                    className="px-4 py-2 border rounded text-xs font-medium text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-xs font-medium"
                                >
                                    Save & Activate Rule
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Automation;

