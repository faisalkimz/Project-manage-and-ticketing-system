import { useEffect, useState } from 'react';
import {
    FolderOpen, RefreshCw, Trash2, ExternalLink, AlertCircle, CheckCircle2,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmModal';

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

const GoogleDriveAppSync = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [connections, setConnections] = useState([]);
    const [folders, setFolders] = useState([]);
    const [projects, setProjects] = useState([]);
    const [authorize, setAuthorize] = useState({ configured: false, url: '' });
    const [loading, setLoading] = useState(true);
    const [syncingId, setSyncingId] = useState(null);
    const [savingFolderId, setSavingFolderId] = useState(null);

    const loadAll = async () => {
        try {
            const [connRes, authRes, folderRes, projectRes] = await Promise.all([
                api.get('/integrations/drive/connections/'),
                api.get('/integrations/drive/connections/authorize/'),
                api.get('/integrations/drive/folders/'),
                api.get('/projects/projects/'),
            ]);
            setConnections(listOf(connRes.data));
            setAuthorize(authRes.data || { configured: false, url: '' });
            setFolders(listOf(folderRes.data));
            setProjects(listOf(projectRes.data));
        } catch (err) {
            showToast(errorText(err, 'Failed to load Google Drive sync.'), 'error');
        }
    };

    useEffect(() => {
        (async () => {
            await loadAll();
            setLoading(false);
        })();
    }, []);

    const connect = () => {
        if (!authorize.url) {
            showToast('Google Drive sign-in is not configured. Set GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET.', 'error');
            return;
        }
        window.location.href = authorize.url;
    };

    const syncNow = async (connection) => {
        setSyncingId(connection.id);
        try {
            const res = await api.post(`/integrations/drive/connections/${connection.id}/sync/`);
            const summary = res.data.summary || {};
            showToast(
                `Google Drive sync: ${summary.folders || 0} folder(s) found, `
                + `${summary.documents_created || 0} document(s) added, `
                + `${summary.documents_updated || 0} updated, `
                + `${summary.files_skipped || 0} skipped.`,
                'success',
            );
            await loadAll();
        } catch (err) {
            showToast(errorText(err, 'Google Drive sync failed.'), 'error');
            await loadAll();
        } finally {
            setSyncingId(null);
        }
    };

    const disconnect = async (connection) => {
        const confirmed = await confirm({
            title: 'Disconnect Google Drive',
            message: 'Saved folders and Drive file links for this account will be removed. Imported documents stay in their projects.',
            confirmText: 'Disconnect',
            cancelText: 'Cancel',
            isDanger: true,
        });
        if (!confirmed) return;
        try {
            await api.delete(`/integrations/drive/connections/${connection.id}/`);
            showToast('Google Drive disconnected.', 'info');
            await loadAll();
        } catch (err) {
            showToast(errorText(err, 'Could not disconnect Google Drive.'), 'error');
        }
    };

    const updateFolder = async (folder, changes) => {
        setSavingFolderId(folder.id);
        try {
            const res = await api.patch(`/integrations/drive/folders/${folder.id}/`, changes);
            setFolders(prev => prev.map(row => row.id === folder.id ? res.data : row));
            const delta = Number(res.data.sync_enabled) - Number(folder.sync_enabled);
            if (delta) {
                setConnections(prev => prev.map(conn => conn.id === res.data.connection
                    ? { ...conn, enabled_folder_count: conn.enabled_folder_count + delta }
                    : conn));
            }
            showToast(
                res.data.sync_enabled
                    ? (res.data.project ? `${res.data.name} will import files as project documents.` : `${res.data.name} is on. Pick a project to import files.`)
                    : `${res.data.name} is off.`,
                'success',
            );
        } catch (err) {
            showToast(errorText(err, 'Could not update the folder.'), 'error');
        } finally {
            setSavingFolderId(null);
        }
    };

    if (loading) {
        return (
            <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm text-xs text-[#697180]">
                Loading Google Drive sync...
            </div>
        );
    }

    return (
        <div id="google-drive-app-sync" className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-lg flex items-center justify-center shrink-0">
                        <FolderOpen size={20} />
                    </div>
                    <div>
                        <h3 className="font-bold text-[#1B1F27] text-sm">Google Drive Sync</h3>
                        <p className="text-xs text-[#697180] mt-0.5">
                            Connect a Google account with OAuth to list Drive folders, refresh the token, and import files from chosen folders as project documents.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={connect}
                    disabled={!authorize.configured}
                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                >
                    <ExternalLink size={13} /> Connect Google Drive
                </button>
            </div>

            {!authorize.configured && (
                <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    <span>
                        Google Drive OAuth is off until <code>GOOGLE_DRIVE_CLIENT_ID</code> and <code>GOOGLE_DRIVE_CLIENT_SECRET</code> are set on the server.
                    </span>
                </div>
            )}

            {connections.length === 0 ? (
                <p className="text-xs text-[#697180]">
                    No Google Drive account connected yet.
                </p>
            ) : connections.map(connection => {
                const rows = folders.filter(folder => folder.connection === connection.id);
                const summary = connection.last_sync_summary || {};
                return (
                    <div key={connection.id} className="border border-[#E3E6EB] rounded-lg p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-sm text-[#1B1F27]">
                                        {connection.account_email || connection.account_id || 'Google account'}
                                    </span>
                                    {connection.last_sync_status === 'SUCCESS' && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                            <CheckCircle2 size={11} /> Synced
                                        </span>
                                    )}
                                    {connection.last_sync_status === 'FAILED' && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
                                            <AlertCircle size={11} /> Sync failed
                                        </span>
                                    )}
                                    {connection.has_refresh_token && (
                                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-700">
                                            Token refresh on
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-[#697180] mt-1">
                                    {connection.last_synced_at
                                        ? `Last sync: ${new Date(connection.last_synced_at).toLocaleString()}`
                                        : 'Never synced'}
                                    {' · '}
                                    {connection.enabled_folder_count}/{connection.folder_count} folder(s) on
                                    {connection.last_sync_status === 'SUCCESS' && (
                                        <> · {summary.documents_created || 0} document(s) imported in the last sync</>
                                    )}
                                </p>
                                {connection.last_sync_error && (
                                    <p className="text-xs text-rose-700 mt-1">{connection.last_sync_error}</p>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => syncNow(connection)}
                                    disabled={syncingId === connection.id}
                                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold disabled:opacity-50 flex items-center gap-1.5"
                                >
                                    <RefreshCw size={13} className={syncingId === connection.id ? 'animate-spin' : ''} />
                                    {syncingId === connection.id ? 'Syncing...' : 'Sync now'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => disconnect(connection)}
                                    className="p-1.5 text-[#697180] hover:text-rose-600 hover:bg-rose-50 rounded"
                                    aria-label="Disconnect Google Drive"
                                >
                                    <Trash2 size={15} />
                                </button>
                            </div>
                        </div>

                        {rows.length === 0 ? (
                            <p className="text-xs text-[#697180]">
                                No folders yet. Run Sync now to list Drive folders.
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="text-left text-[#697180] border-b border-[#E3E6EB]">
                                            <th className="py-2 pr-3 font-semibold">Folder</th>
                                            <th className="py-2 pr-3 font-semibold">Import files</th>
                                            <th className="py-2 font-semibold">Project for imported files</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.map(folder => (
                                            <tr key={folder.id} className="border-b last:border-0 border-[#F1F3F6]">
                                                <td className="py-2 pr-3">
                                                    <span className="inline-flex items-center gap-1 text-[#1B1F27]">
                                                        <FolderOpen size={12} />
                                                        {folder.name}
                                                    </span>
                                                    {folder.document_count > 0 && (
                                                        <span className="ml-2 text-[10px] text-[#697180]">
                                                            {folder.document_count} document(s)
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-2 pr-3">
                                                    <input
                                                        type="checkbox"
                                                        checked={folder.sync_enabled}
                                                        disabled={savingFolderId === folder.id}
                                                        onChange={(e) => updateFolder(folder, { sync_enabled: e.target.checked })}
                                                        aria-label={`Import files from ${folder.name}`}
                                                    />
                                                </td>
                                                <td className="py-2">
                                                    <select
                                                        value={folder.project || ''}
                                                        disabled={savingFolderId === folder.id}
                                                        onChange={(e) => updateFolder(folder, {
                                                            project: e.target.value ? Number(e.target.value) : null,
                                                        })}
                                                        aria-label={`Project for ${folder.name}`}
                                                        className="px-2 py-1 border border-[#E3E6EB] rounded text-xs bg-white max-w-[220px]"
                                                    >
                                                        <option value="">No project</option>
                                                        {projects.map(project => (
                                                            <option key={project.id} value={project.id}>{project.name}</option>
                                                        ))}
                                                    </select>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default GoogleDriveAppSync;
