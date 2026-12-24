import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, Building2, Settings, UserPlus, Trash2, ArrowLeft, RotateCcw } from 'lucide-react';
import api from '../services/api';
import useWorkspaceStore from '../store/workspaceStore';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';

const WorkspaceSettings = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [searchParams, setSearchParams] = useSearchParams();
    const {
        workspaces, activeWorkspaceId, fetchWorkspaces, loaded,
        archiveWorkspace, restoreWorkspace,
    } = useWorkspaceStore();
    const [workspace, setWorkspace] = useState(null);
    const [companyUsers, setCompanyUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState({ name: '', description: '', slug: '' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [newMemberId, setNewMemberId] = useState('');
    const [memberBusy, setMemberBusy] = useState(false);

    const requestedId = Number(searchParams.get('id'));
    const selectedId = workspaces.some(ws => ws.id === requestedId)
        ? requestedId
        : (workspaces.some(ws => ws.id === activeWorkspaceId)
            ? activeWorkspaceId
            : workspaces[0]?.id ?? null);

    useEffect(() => {
        if (!loaded) fetchWorkspaces().catch(() => {});
        api.get('/users/list/')
            .then(res => setCompanyUsers(Array.isArray(res.data) ? res.data : (res.data?.results || [])))
            .catch(() => setCompanyUsers([]));
    }, [loaded, fetchWorkspaces]);

    useEffect(() => {
        if (!selectedId) {
            setWorkspace(null);
            setLoading(false);
            return;
        }
        let cancelled = false;
        const loadWorkspace = async () => {
            setLoading(true);
            setError('');
            try {
                const res = await api.get(`/users/workspaces/${selectedId}/`);
                if (cancelled) return;
                setWorkspace(res.data);
                setForm({
                    name: res.data.name || '',
                    description: res.data.description || '',
                    slug: res.data.slug || '',
                });
            } catch {
                if (!cancelled) {
                    setWorkspace(null);
                    setError('Could not load this workspace.');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        loadWorkspace();
        return () => { cancelled = true; };
    }, [selectedId]);

    const refreshWorkspace = async (id) => {
        const res = await api.get(`/users/workspaces/${id}/`);
        setWorkspace(res.data);
        setForm({
            name: res.data.name || '',
            description: res.data.description || '',
            slug: res.data.slug || '',
        });
        await fetchWorkspaces();
    };

    const handleSave = async (e) => {
        e.preventDefault();
        setError('');
        if (!form.name.trim()) {
            setError('Enter a workspace name.');
            return;
        }
        if (!form.slug.trim()) {
            setError('Enter a workspace slug.');
            return;
        }
        setSaving(true);
        try {
            await api.patch(`/users/workspaces/${workspace.id}/`, {
                name: form.name.trim(),
                description: form.description.trim(),
                slug: form.slug.trim(),
            });
            await refreshWorkspace(workspace.id);
            showToast('Workspace settings saved.', 'success');
        } catch (err) {
            const data = err.response?.data;
            const detail = data?.slug?.[0] || data?.name?.[0] || data?.detail
                || 'Could not save workspace settings.';
            setError(detail);
        } finally {
            setSaving(false);
        }
    };

    const updateMembers = async (memberIds) => {
        setMemberBusy(true);
        setError('');
        try {
            await api.patch(`/users/workspaces/${workspace.id}/`, { members: memberIds });
            await refreshWorkspace(workspace.id);
            showToast('Workspace members updated.', 'success');
        } catch (err) {
            const data = err.response?.data;
            const detail = data?.members?.[0] || data?.detail || 'Could not update workspace members.';
            showToast(detail, 'error');
        } finally {
            setMemberBusy(false);
        }
    };

    const handleAddMember = async (e) => {
        e.preventDefault();
        const id = Number(newMemberId);
        if (!id || !workspace) return;
        const current = (workspace.members_details || []).map(m => m.id);
        if (current.includes(id)) return;
        setNewMemberId('');
        await updateMembers([...current, id]);
    };

    const handleRemoveMember = async (userId) => {
        if (!workspace || userId === workspace.owner_details?.id) return;
        const next = (workspace.members_details || []).map(m => m.id).filter(id => id !== userId);
        await updateMembers(next);
    };

    const handleArchive = async () => {
        if (!workspace) return;
        const ok = await confirm({
            title: 'Archive workspace?',
            message: `"${workspace.name}" will leave the workspace list. You can restore it later.`,
            confirmText: 'Archive workspace',
        });
        if (!ok) return;
        try {
            const res = await archiveWorkspace(workspace.id);
            setWorkspace(res);
            showToast('Workspace archived.', 'success');
        } catch (err) {
            showToast(err.response?.data?.detail || 'Could not archive the workspace.', 'error');
        }
    };

    const handleRestore = async () => {
        if (!workspace) return;
        try {
            const res = await restoreWorkspace(workspace.id);
            setWorkspace(res);
            showToast('Workspace restored.', 'success');
        } catch (err) {
            showToast(err.response?.data?.detail || 'Could not restore the workspace.', 'error');
        }
    };

    if (loading && !workspace) {
        return (
            <div className="p-8 bg-[#FBFBFC] min-h-screen">
                <p className="text-sm text-[#697180]">Loading workspace settings…</p>
            </div>
        );
    }

    if (!workspaces.length && !loading) {
        return (
            <div className="max-w-3xl mx-auto px-4 md:px-8 py-8">
                <h1 className="text-[22px] font-semibold text-[#1B1F27]">Workspace settings</h1>
                <div className="bg-white border border-[#E3E6EB] rounded p-12 text-center mt-6">
                    <Building2 size={40} className="mx-auto mb-3 text-[#697180]" />
                    <h2 className="text-base font-semibold text-[#1B1F27]">No workspaces yet</h2>
                    <p className="text-sm text-[#697180] mt-1 mb-5">
                        Create a workspace first to change its settings.
                    </p>
                    <Link to="/workspaces?create=1" className="trello-btn trello-btn-primary">
                        Create workspace
                    </Link>
                </div>
            </div>
        );
    }

    if (!workspace) {
        return (
            <div className="p-12 text-center">
                <h2 className="text-[20px] font-semibold text-[#1B1F27]">{error || 'Workspace not found'}</h2>
                <Link to="/workspaces" className="text-[#3B54D6] hover:underline mt-4 inline-block">Back to Workspaces</Link>
            </div>
        );
    }

    const isOwner = !!workspace.is_owner;
    const members = workspace.members_details || [];
    const ownerId = workspace.owner_details?.id;
    const availableUsers = companyUsers.filter(user => !members.some(m => m.id === user.id));

    return (
        <div className="max-w-4xl mx-auto px-4 md:px-8 py-8">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                <div>
                    <div className="flex items-center gap-2 text-xs text-[#697180] mb-2">
                        <Link to="/workspaces" className="hover:text-[#3B54D6] inline-flex items-center gap-1">
                            <ArrowLeft size={13} /> Workspaces
                        </Link>
                    </div>
                    <h1 className="text-[22px] font-semibold text-[#1B1F27] flex items-center gap-2">
                        <Settings size={20} className="text-[#697180]" />
                        Workspace settings
                    </h1>
                    <p className="text-sm text-[#697180] mt-1">
                        Change workspace details and members.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {workspaces.length > 1 && (
                        <select
                            value={selectedId || ''}
                            onChange={(e) => setSearchParams({ id: e.target.value })}
                            className="h-9 px-3 rounded border border-[#D5D9E0] bg-white text-sm text-[#1B1F27]"
                            aria-label="Choose workspace"
                        >
                            {workspaces.map(ws => (
                                <option key={ws.id} value={ws.id}>{ws.name}</option>
                            ))}
                        </select>
                    )}
                    <Link to={`/workspace/${workspace.id}`} className="trello-btn">
                        Open workspace
                    </Link>
                    {isOwner && !workspace.is_archived && (
                        <button type="button" onClick={handleArchive} className="trello-btn text-[#697180]">
                            <Archive size={14} /> Archive
                        </button>
                    )}
                    {isOwner && workspace.is_archived && (
                        <button type="button" onClick={handleRestore} className="trello-btn trello-btn-primary">
                            <RotateCcw size={14} /> Restore
                        </button>
                    )}
                </div>
            </div>

            {workspace.is_archived && (
                <div className="bg-[#FFF8E6] border border-[#F0D8A8] rounded px-4 py-3 text-sm text-[#7A5B16] mb-6">
                    This workspace is archived. It is hidden from the workspace list and switcher until you restore it.
                </div>
            )}

            {!isOwner && (
                <div className="bg-[#FFF8E6] border border-[#F0D8A8] rounded px-4 py-3 text-sm text-[#7A5B16] mb-6">
                    Only the workspace owner can change these settings.
                </div>
            )}

            {error && (
                <div className="bg-[#FBEAE7] border border-[#E8B8AF] rounded px-4 py-3 text-sm text-[#9E3523] mb-6">
                    {error}
                </div>
            )}

            <form onSubmit={handleSave} className="bg-white border border-[#E3E6EB] rounded shadow-sm mb-6">
                <div className="px-5 py-4 border-b border-[#E3E6EB]">
                    <h2 className="text-sm font-semibold text-[#1B1F27]">Workspace details</h2>
                </div>
                <div className="p-5 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <label className="block">
                            <span className="block text-xs font-semibold text-[#697180] mb-1">Name</span>
                            <input
                                value={form.name}
                                onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                                disabled={!isOwner || saving}
                                maxLength={255}
                                className="w-full h-9 px-3 rounded border border-[#D5D9E0] text-sm text-[#1B1F27] disabled:bg-[#F6F7F9] disabled:text-[#697180] focus:outline-none focus:border-[#3B54D6]"
                            />
                        </label>
                        <label className="block">
                            <span className="block text-xs font-semibold text-[#697180] mb-1">Slug</span>
                            <input
                                value={form.slug}
                                onChange={(e) => setForm(f => ({ ...f, slug: e.target.value }))}
                                disabled={!isOwner || saving}
                                maxLength={255}
                                className="w-full h-9 px-3 rounded border border-[#D5D9E0] text-sm text-[#1B1F27] disabled:bg-[#F6F7F9] disabled:text-[#697180] focus:outline-none focus:border-[#3B54D6]"
                            />
                            <span className="block text-[11px] text-[#697180] mt-1">
                                Lowercase letters, numbers and hyphens.
                            </span>
                        </label>
                    </div>
                    <label className="block">
                        <span className="block text-xs font-semibold text-[#697180] mb-1">Description</span>
                        <textarea
                            value={form.description}
                            onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
                            disabled={!isOwner || saving}
                            rows={3}
                            className="w-full px-3 py-2 rounded border border-[#D5D9E0] text-sm text-[#1B1F27] disabled:bg-[#F6F7F9] disabled:text-[#697180] focus:outline-none focus:border-[#3B54D6]"
                            placeholder="What is this workspace for?"
                        />
                    </label>
                    {isOwner && (
                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={saving}
                                className="trello-btn trello-btn-primary disabled:opacity-50"
                            >
                                {saving ? 'Saving…' : 'Save details'}
                            </button>
                        </div>
                    )}
                </div>
            </form>

            <section className="bg-white border border-[#E3E6EB] rounded shadow-sm">
                <div className="px-5 py-4 border-b border-[#E3E6EB] flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="text-sm font-semibold text-[#1B1F27]">Workspace members</h2>
                        <p className="text-xs text-[#697180] mt-0.5">
                            {members.length} {members.length === 1 ? 'member' : 'members'} from your company.
                        </p>
                    </div>
                    {isOwner && (
                        <form onSubmit={handleAddMember} className="flex items-center gap-2">
                            <select
                                value={newMemberId}
                                onChange={(e) => setNewMemberId(e.target.value)}
                                disabled={memberBusy || availableUsers.length === 0}
                                className="h-8 px-2 rounded border border-[#D5D9E0] bg-white text-xs text-[#1B1F27] disabled:bg-[#F6F7F9]"
                                aria-label="Choose person to add"
                            >
                                <option value="">
                                    {availableUsers.length === 0 ? 'No more people to add' : 'Add a person…'}
                                </option>
                                {availableUsers.map(user => (
                                    <option key={user.id} value={user.id}>
                                        {user.username} ({user.email})
                                    </option>
                                ))}
                            </select>
                            <button
                                type="submit"
                                disabled={!newMemberId || memberBusy}
                                className="trello-btn trello-btn-primary disabled:opacity-50"
                            >
                                <UserPlus size={13} /> Add
                            </button>
                        </form>
                    )}
                </div>
                <div className="divide-y divide-[#E3E6EB]">
                    {members.map(member => {
                        const isWorkspaceOwner = member.id === ownerId;
                        return (
                            <div key={member.id} className="px-5 py-3 flex items-center gap-3">
                                <span className="w-8 h-8 rounded-full bg-[#EEF0F4] text-[#4B5563] text-xs font-bold flex items-center justify-center shrink-0">
                                    {(member.username?.[0] || 'U').toUpperCase()}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-[#1B1F27] truncate">
                                        {member.username}
                                        {isWorkspaceOwner && (
                                            <span className="ml-2 px-1.5 py-0.5 rounded bg-[#EAEDFB] text-[#3B54D6] text-[10px] font-bold uppercase">
                                                Owner
                                            </span>
                                        )}
                                    </p>
                                    <p className="text-xs text-[#697180] truncate">{member.email}</p>
                                </div>
                                <span className="hidden sm:inline px-2 py-0.5 bg-[#EEF0F4] text-[#1B1F27] text-[10px] font-bold uppercase rounded-sm">
                                    {member.role?.replace(/_/g, ' ')}
                                </span>
                                {isOwner && !isWorkspaceOwner && (
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveMember(member.id)}
                                        disabled={memberBusy}
                                        className="p-1.5 rounded text-[#697180] hover:text-[#B43E34] hover:bg-[#F6F7F9] disabled:opacity-40"
                                        title={`Remove ${member.username}`}
                                        aria-label={`Remove ${member.username}`}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            </section>
        </div>
    );
};

export default WorkspaceSettings;
