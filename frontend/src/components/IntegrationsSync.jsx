import { useEffect, useState } from 'react';
import {
    Github, Gitlab, GitPullRequest, RefreshCw, Trash2, Plus, Upload, CheckCircle2,
    AlertCircle, Clock, Link2, FileUp, Trello,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmModal';
import { SkeletonList } from './Skeleton';

const listOf = (data) => (Array.isArray(data) ? data : (data?.results || []));
const errorText = (err, fallback) => {
    const data = err.response?.data;
    if (!data) return err.message || fallback;
    if (typeof data === 'string') return data;
    if (data.error) return data.error;
    if (data.detail) return data.detail;
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return first[0];
    return typeof first === 'string' ? first : fallback;
};

const statusStyle = (value) => {
    if (value === 'SUCCESS') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (value === 'PARTIAL') return 'bg-amber-50 text-amber-700 border-amber-200';
    if (value === 'FAILED') return 'bg-rose-50 text-rose-700 border-rose-200';
    return 'bg-slate-50 text-slate-600 border-slate-200';
};

const ProviderIcon = ({ provider }) => {
    if (provider === 'GITLAB') return <Gitlab size={20} className="text-orange-600" />;
    if (provider === 'BITBUCKET') return <GitPullRequest size={20} className="text-[#0052CC]" />;
    return <Github size={20} className="text-slate-900" />;
};

const IntegrationsSync = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [connections, setConnections] = useState([]);
    const [jobs, setJobs] = useState([]);
    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [syncingId, setSyncingId] = useState(null);
    const [importing, setImporting] = useState(false);
    const [lastImport, setLastImport] = useState(null);
    const [fileKey, setFileKey] = useState(0);
    const [form, setForm] = useState({
        provider: 'GITHUB', project: '', repository: '', username: '', token: '', base_url: '',
    });
    const [importForm, setImportForm] = useState({
        provider: 'TRELLO', project: '', file: null,
    });

    const loadConnections = async () => {
        try {
            const res = await api.get('/integrations/repositories/');
            setConnections(listOf(res.data));
        } catch (err) {
            showToast(errorText(err, 'Failed to load repository connections.'), 'error');
        }
    };

    const loadJobs = async () => {
        try {
            const res = await api.get('/integrations/imports/');
            setJobs(listOf(res.data));
        } catch (err) {
            showToast(errorText(err, 'Failed to load import history.'), 'error');
        }
    };

    useEffect(() => {
        (async () => {
            try {
                const projectsRes = await api.get('/projects/projects/');
                const projectList = listOf(projectsRes.data);
                setProjects(projectList);
                const firstProject = projectList[0]?.id || '';
                setForm(prev => ({ ...prev, project: prev.project || firstProject }));
                setImportForm(prev => ({ ...prev, project: prev.project || firstProject }));
            } catch (err) {
                showToast(errorText(err, 'Failed to load projects.'), 'error');
            }
            await Promise.all([loadConnections(), loadJobs()]);
            setLoading(false);
        })();
    }, []);

    const createConnection = async (e) => {
        e.preventDefault();
        if (!form.project || !form.repository.trim() || !form.token.trim()) {
            showToast('Choose a project and enter the repository and token.', 'error');
            return;
        }
        setSaving(true);
        try {
            const res = await api.post('/integrations/repositories/', {
                provider: form.provider,
                project: form.project,
                repository: form.repository.trim(),
                username: form.provider === 'BITBUCKET' ? form.username.trim() : '',
                token: form.token.trim(),
                base_url: form.base_url.trim(),
            });
            setConnections(prev => [res.data, ...prev]);
            setForm(prev => ({ ...prev, repository: '', username: '', token: '', base_url: '' }));
            showToast(
                form.provider === 'BITBUCKET'
                    ? 'Repository connected. Run Sync to import pull requests.'
                    : 'Repository connected. Run Sync to import issues.',
                'success',
            );
        } catch (err) {
            showToast(errorText(err, 'Could not connect the repository.'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const syncNow = async (connection) => {
        setSyncingId(connection.id);
        try {
            const res = await api.post(`/integrations/repositories/${connection.id}/sync/`);
            const updated = res.data.connection || { ...connection, ...res.data };
            setConnections(prev => prev.map(row => row.id === connection.id ? updated : row));
            const s = res.data.summary || {};
            const item = connection.provider === 'BITBUCKET' ? 'pull request' : 'issue';
            const tail = s.error_count ? ` ${s.error_count} ${item}(s) had errors.` : '';
            showToast(
                `Sync complete: ${s.created || 0} new, ${s.updated || 0} updated, ${s.pushed || 0} pushed back.${tail}`,
                s.error_count ? 'error' : 'success',
            );
        } catch (err) {
            showToast(errorText(err, 'Repository sync failed.'), 'error');
            await loadConnections();
        } finally {
            setSyncingId(null);
        }
    };

    const removeConnection = async (connection) => {
        const ok = await confirm({
            title: 'Remove repository connection',
            message: `Disconnect ${connection.repository} from ${connection.project_name}? Linked tasks stay in the project.`,
            confirmText: 'Remove',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/integrations/repositories/${connection.id}/`);
            setConnections(prev => prev.filter(row => row.id !== connection.id));
            showToast('Repository connection removed.', 'info');
        } catch (err) {
            showToast(errorText(err, 'Could not remove the connection.'), 'error');
        }
    };

    const submitImport = async (e) => {
        e.preventDefault();
        const importsProjects = importForm.provider === 'EXCEL_PROJECTS';
        if ((!importsProjects && !importForm.project) || !importForm.file) {
            showToast(importsProjects ? 'Choose a file to import.' : 'Choose a project and a file to import.', 'error');
            return;
        }
        setImporting(true);
        try {
            const data = new FormData();
            data.append('provider', importForm.provider);
            if (!importsProjects) data.append('project', importForm.project);
            data.append('file', importForm.file);
            const res = await api.post('/integrations/imports/', data);
            const summary = res.data.summary || {};
            setLastImport({ provider: importForm.provider, summary, file: importForm.file.name });
            setJobs(prev => [res.data, ...prev]);
            setImportForm(prev => ({ ...prev, file: null }));
            setFileKey(k => k + 1);
            showToast(
                importsProjects
                    ? `Import complete: ${summary.projects_imported || 0} project(s), ${summary.tasks_imported || 0} task(s) added, ${summary.duplicate_count || 0} duplicate(s).`
                    : `Import complete: ${summary.imported || 0} task(s) added, ${summary.duplicate_count || 0} duplicate(s).`,
                'success',
            );
        } catch (err) {
            showToast(errorText(err, 'Import failed.'), 'error');
        } finally {
            setImporting(false);
        }
    };

    return (
        <div className="space-y-8">
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 text-blue-900 flex items-start gap-3">
                <Link2 size={20} className="text-[#3B54D6] shrink-0 mt-0.5" />
                <div>
                    <h3 className="font-bold text-sm">Issue sync and board import</h3>
                    <p className="text-xs text-blue-800 mt-1 leading-relaxed">
                        Connect a GitHub or GitLab repository to a project. Issues become tasks, remote updates flow in,
                        and a local done or reopen state flows back to the issue. Bitbucket Cloud no longer has an
                        issue tracker, so a Bitbucket repository syncs pull requests as tasks: merged, declined and
                        superseded pull requests mark the task done, and the state flows one way only. Import a Trello
                        board JSON export, a Jira CSV export or an Excel workbook into an existing project, or import
                        projects and tasks together from an Excel workbook.
                    </p>
                </div>
            </div>

            <section className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-5">
                <div>
                    <h2 className="text-[16px] font-semibold text-[#1B1F27]">Connect a repository</h2>
                    <p className="text-xs text-[#697180] mt-0.5">
                        Use an access token with read access to issues or pull requests and write access to close or
                        reopen them. For Bitbucket, use workspace/repo and a repository or workspace access token,
                        or add an Atlassian username with an app password.
                    </p>
                </div>
                <form onSubmit={createConnection} className="grid grid-cols-1 md:grid-cols-6 gap-3">
                    <select
                        value={form.provider}
                        onChange={e => setForm({ ...form, provider: e.target.value })}
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm bg-white"
                        aria-label="Repository provider"
                    >
                        <option value="GITHUB">GitHub</option>
                        <option value="GITLAB">GitLab</option>
                        <option value="BITBUCKET">Bitbucket</option>
                    </select>
                    <select
                        value={form.project}
                        onChange={e => setForm({ ...form, project: e.target.value })}
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm bg-white"
                        aria-label="Project for repository"
                        required
                    >
                        <option value="">Choose project</option>
                        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <input
                        value={form.repository}
                        onChange={e => setForm({ ...form, repository: e.target.value })}
                        placeholder={
                            form.provider === 'GITHUB'
                                ? 'owner/repo'
                                : (form.provider === 'BITBUCKET' ? 'workspace/repo' : 'group/project or id')
                        }
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm md:col-span-2"
                        aria-label="Repository"
                        required
                    />
                    {form.provider === 'BITBUCKET' && (
                        <input
                            value={form.username}
                            onChange={e => setForm({ ...form, username: e.target.value })}
                            placeholder="Atlassian username (app passwords only)"
                            className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm"
                            aria-label="Bitbucket username for app passwords"
                        />
                    )}
                    <input
                        type="password"
                        value={form.token}
                        onChange={e => setForm({ ...form, token: e.target.value })}
                        placeholder="Access token"
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm"
                        aria-label="Repository access token"
                        required
                    />
                    <input
                        value={form.base_url}
                        onChange={e => setForm({ ...form, base_url: e.target.value })}
                        placeholder="API base URL (optional)"
                        className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm"
                        aria-label="Repository API base URL"
                    />
                    <div className="md:col-span-6 flex justify-end">
                        <button
                            type="submit"
                            disabled={saving}
                            className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50"
                        >
                            <Plus size={15} /> {saving ? 'Connecting...' : 'Connect repository'}
                        </button>
                    </div>
                </form>
            </section>

            <section className="bg-white rounded-lg border border-[#E3E6EB] shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E3E6EB] flex items-center justify-between">
                    <div>
                        <h2 className="text-[16px] font-semibold text-[#1B1F27]">Connected repositories</h2>
                        <p className="text-xs text-[#697180] mt-0.5">Sync issues or pull requests on demand, or let a project manager run it after changes.</p>
                    </div>
                    <button
                        onClick={loadConnections}
                        className="p-1.5 text-[#697180] hover:bg-[#F6F7F9] rounded"
                        title="Refresh list"
                    >
                        <RefreshCw size={15} />
                    </button>
                </div>
                {loading ? (
                    <div className="p-8"><SkeletonList items={2} /></div>
                ) : connections.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#697180]">
                        No repositories are connected yet.
                    </div>
                ) : (
                    <div className="divide-y divide-[#EEF0F4]">
                        {connections.map(connection => {
                            const summary = connection.last_sync_summary || {};
                            const isSyncing = syncingId === connection.id;
                            return (
                                <div key={connection.id} className="p-5 flex flex-col lg:flex-row lg:items-center gap-4">
                                    <div className="flex items-start gap-3 flex-1 min-w-0">
                                        <div className="w-10 h-10 rounded-lg bg-[#F6F7F9] flex items-center justify-center shrink-0">
                                            <ProviderIcon provider={connection.provider} />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h3 className="font-semibold text-sm text-[#1B1F27] truncate">{connection.repository}</h3>
                                                <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${statusStyle(connection.last_sync_status)}`}>
                                                    {connection.last_sync_status || 'NEVER'}
                                                </span>
                                            </div>
                                            <p className="text-xs text-[#697180] mt-0.5">
                                                {connection.project_name} · {connection.provider}
                                            </p>
                                            {connection.last_synced_at && (
                                                <p className="text-[11px] text-[#697180] mt-1 flex items-center gap-1">
                                                    <Clock size={11} /> Last sync {new Date(connection.last_synced_at).toLocaleString()}
                                                </p>
                                            )}
                                            {connection.last_sync_status !== 'NEVER' && (
                                                <p className="text-[11px] text-[#697180] mt-1">
                                                    {summary.created || 0} new · {summary.updated || 0} updated · {summary.pushed || 0} pushed · {summary.error_count || 0} errors
                                                </p>
                                            )}
                                            {connection.last_sync_error && (
                                                <p className="text-[11px] text-rose-700 mt-1 break-words">{connection.last_sync_error}</p>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            onClick={() => syncNow(connection)}
                                            disabled={isSyncing || !connection.is_active}
                                            className="px-3 py-1.5 bg-[#F6F7F9] hover:bg-[#EEF0F4] text-[#1B1F27] rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                                        >
                                            <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />
                                            {isSyncing ? 'Syncing...' : 'Sync now'}
                                        </button>
                                        <button
                                            onClick={() => removeConnection(connection)}
                                            className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg"
                                            title="Remove connection"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                    <div className="flex items-center gap-2">
                        <FileUp size={18} className="text-[#3B54D6]" />
                        <h2 className="text-[16px] font-semibold text-[#1B1F27]">Import a board</h2>
                    </div>
                    <p className="text-xs text-[#697180]">
                        Trello: upload the board JSON export. Jira: upload a CSV export with at least a Summary column.
                        Excel: upload an .xlsx file with a Tasks sheet, or a Projects sheet with an optional Tasks sheet.
                        Duplicate projects and tasks are skipped.
                    </p>
                    <form onSubmit={submitImport} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <select
                                value={importForm.provider}
                                onChange={e => setImportForm({ ...importForm, provider: e.target.value, file: null })}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm bg-white"
                                aria-label="Import source"
                            >
                                <option value="TRELLO">Trello JSON</option>
                                <option value="JIRA">Jira CSV</option>
                                <option value="EXCEL">Excel tasks (.xlsx)</option>
                                <option value="EXCEL_PROJECTS">Excel projects + tasks (.xlsx)</option>
                            </select>
                            {importForm.provider !== 'EXCEL_PROJECTS' ? (
                                <select
                                    value={importForm.project}
                                    onChange={e => setImportForm({ ...importForm, project: e.target.value })}
                                    className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm bg-white"
                                    aria-label="Project for import"
                                    required
                                >
                                    <option value="">Choose project</option>
                                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            ) : (
                                <div className="px-3 py-2 rounded-lg bg-[#F6F7F9] text-xs text-[#697180] flex items-center">
                                    Projects are created from the workbook.
                                </div>
                            )}
                        </div>
                        <input
                            key={fileKey}
                            type="file"
                            accept={importForm.provider === 'TRELLO' ? '.json' : (importForm.provider === 'JIRA' ? '.csv' : '.xlsx')}
                            onChange={e => setImportForm({ ...importForm, file: e.target.files?.[0] || null })}
                            className="block w-full text-xs text-[#697180] file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-[#EEF0F4] file:text-[#1B1F27] file:font-semibold"
                            aria-label="Import file"
                            required
                        />
                        <button
                            type="submit"
                            disabled={importing}
                            className="w-full px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                            <Upload size={15} /> {importing ? 'Importing...' : (importForm.provider === 'EXCEL_PROJECTS' ? 'Import projects and tasks' : 'Import tasks')}
                        </button>
                    </form>
                    {lastImport && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
                            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                            <div>
                                <p className="font-semibold">{lastImport.provider} import finished: {lastImport.file}</p>
                                <p className="mt-0.5">
                                    {lastImport.provider === 'EXCEL_PROJECTS'
                                        ? `${lastImport.summary.projects_imported || 0} project(s), ${lastImport.summary.tasks_imported || 0} task(s) added`
                                        : `${lastImport.summary.imported || 0} added`},
                                    {' '}{lastImport.summary.duplicate_count || 0} duplicates skipped
                                    {lastImport.summary.error_count ? `, ${lastImport.summary.error_count} errors` : ''}.
                                </p>
                            </div>
                        </div>
                    )}
                </div>

                <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                    <div className="flex items-center gap-2">
                        <Trello size={18} className="text-[#3B54D6]" />
                        <h2 className="text-[16px] font-semibold text-[#1B1F27]">Recent imports</h2>
                    </div>
                    {jobs.length === 0 ? (
                        <p className="text-sm text-[#697180]">No imports yet.</p>
                    ) : (
                        <div className="space-y-2">
                            {jobs.slice(0, 8).map(job => (
                                <div key={job.id} className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-[#FBFBFC] border border-[#EEF0F4]">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-[#1B1F27] truncate">
                                            {job.provider} · {job.project_name}
                                        </p>
                                        <p className="text-[11px] text-[#697180] truncate">{job.file_name || 'Uploaded file'}</p>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <p className="text-xs font-bold text-[#1B1F27]">{job.summary?.imported || 0} added</p>
                                        <p className="text-[10px] text-[#697180]">{new Date(job.created_at).toLocaleDateString()}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
};

export default IntegrationsSync;
