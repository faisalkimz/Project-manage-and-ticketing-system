import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, Check, Plus, Users, X } from 'lucide-react';
import useWorkspaceStore from '../store/workspaceStore';
import { useToast } from '../components/Toast';

const Workspaces = () => {
    const navigate = useNavigate();
    const { showToast } = useToast();
    const [searchParams] = useSearchParams();
    const {
        workspaces, activeWorkspaceId, loading, loaded,
        fetchWorkspaces, setActiveWorkspace, createWorkspace,
    } = useWorkspaceStore();
    const [showCreate, setShowCreate] = useState(searchParams.get('create') === '1');
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        fetchWorkspaces().catch(() => {});
    }, [fetchWorkspaces]);

    const handleCreate = async (e) => {
        e.preventDefault();
        setError('');
        if (!name.trim()) {
            setError('Enter a workspace name.');
            return;
        }
        setSaving(true);
        try {
            const created = await createWorkspace({ name, description });
            showToast(`Workspace "${created.name}" created.`, 'success');
            navigate(`/workspace/${created.id}`);
        } catch (err) {
            const data = err.response?.data;
            const detail = data?.name?.[0] || data?.slug?.[0] || data?.detail || 'Could not create the workspace.';
            setError(detail);
        } finally {
            setSaving(false);
        }
    };

    const openWorkspace = (ws) => {
        setActiveWorkspace(ws.id);
        navigate(`/workspace/${ws.id}`);
    };

    return (
        <div className="max-w-5xl mx-auto px-4 md:px-8 py-8">
            <div className="flex items-center justify-between gap-4 mb-6">
                <div>
                    <h1 className="text-[22px] font-semibold text-[#1B1F27]">Workspaces</h1>
                    <p className="text-sm text-[#697180] mt-1">
                        Pick a workspace to work in, or create a new one.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => { setShowCreate(true); setError(''); }}
                    className="trello-btn trello-btn-primary"
                >
                    <Plus size={15} /> New workspace
                </button>
            </div>

            {showCreate && (
                <form
                    onSubmit={handleCreate}
                    className="bg-white border border-[#E3E6EB] rounded p-5 mb-6 shadow-sm"
                >
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-sm font-semibold text-[#1B1F27]">Create workspace</h2>
                        <button
                            type="button"
                            onClick={() => setShowCreate(false)}
                            className="p-1 rounded text-[#697180] hover:bg-[#F6F7F9]"
                            aria-label="Close create form"
                        >
                            <X size={15} />
                        </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <label className="block">
                            <span className="block text-xs font-semibold text-[#697180] mb-1">Name</span>
                            <input
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                maxLength={255}
                                placeholder="e.g. Product Team"
                                className="w-full h-9 px-3 rounded border border-[#D5D9E0] text-sm text-[#1B1F27] focus:outline-none focus:border-[#3B54D6]"
                                autoFocus
                            />
                        </label>
                        <label className="block">
                            <span className="block text-xs font-semibold text-[#697180] mb-1">Description</span>
                            <input
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="What is this workspace for?"
                                className="w-full h-9 px-3 rounded border border-[#D5D9E0] text-sm text-[#1B1F27] focus:outline-none focus:border-[#3B54D6]"
                            />
                        </label>
                    </div>
                    {error && <p className="mt-3 text-xs text-[#CF4E42]">{error}</p>}
                    <div className="mt-4 flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setShowCreate(false)}
                            className="trello-btn"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={saving}
                            className="trello-btn trello-btn-primary disabled:opacity-50"
                        >
                            {saving ? 'Creating…' : 'Create workspace'}
                        </button>
                    </div>
                </form>
            )}

            {loading && !loaded ? (
                <p className="text-sm text-[#697180]">Loading workspaces…</p>
            ) : workspaces.length === 0 ? (
                <div className="bg-white border border-[#E3E6EB] rounded p-12 text-center">
                    <Building2 size={40} className="mx-auto mb-3 text-[#9AA2B1]" />
                    <h2 className="text-base font-semibold text-[#1B1F27]">No workspaces yet</h2>
                    <p className="text-sm text-[#697180] mt-1 mb-5">
                        Create your first workspace to get started.
                    </p>
                    <button
                        type="button"
                        onClick={() => setShowCreate(true)}
                        className="trello-btn trello-btn-primary"
                    >
                        <Plus size={15} /> Create workspace
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {workspaces.map(ws => {
                        const isActive = ws.id === activeWorkspaceId;
                        return (
                            <div
                                key={ws.id}
                                className={`bg-white border rounded p-5 shadow-sm transition-colors ${
                                    isActive ? 'border-[#3B54D6]' : 'border-[#E3E6EB]'
                                }`}
                            >
                                <div className="flex items-start gap-3">
                                    <span className="w-10 h-10 rounded bg-[#EEF0F4] text-[#3B54D6] font-bold text-base flex items-center justify-center shrink-0">
                                        {ws.name?.[0]?.toUpperCase() || 'W'}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <h2 className="text-sm font-semibold text-[#1B1F27] truncate">{ws.name}</h2>
                                            {isActive && (
                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EAEDFB] text-[#3B54D6] text-[10px] font-bold uppercase">
                                                    <Check size={10} /> Current
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-[#697180] mt-1 line-clamp-2 min-h-[2rem]">
                                            {ws.description || 'No description.'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-4 mt-4 text-xs text-[#697180]">
                                    <span className="inline-flex items-center gap-1">
                                        <Users size={13} /> {ws.member_count ?? ws.members?.length ?? 0} members
                                    </span>
                                    {ws.is_owner && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#EEF0F4] text-[#4B5563] text-[10px] font-semibold uppercase">
                                            Owner
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2 mt-4">
                                    <button
                                        type="button"
                                        onClick={() => openWorkspace(ws)}
                                        className="trello-btn trello-btn-primary"
                                    >
                                        {isActive ? 'Open workspace' : 'Switch to workspace'}
                                    </button>
                                    <Link
                                        to={`/workspace/${ws.id}`}
                                        onClick={() => setActiveWorkspace(ws.id)}
                                        className="trello-btn"
                                    >
                                        View details
                                    </Link>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default Workspaces;
