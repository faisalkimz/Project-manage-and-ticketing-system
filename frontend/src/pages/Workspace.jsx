import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Layout, Settings, Plus, Users, Check, RotateCcw } from 'lucide-react';
import api from '../services/api';
import { SkeletonBoard } from '../components/Skeleton';
import useWorkspaceStore from '../store/workspaceStore';
import { useToast } from '../components/Toast';
import Breadcrumbs from '../components/Breadcrumbs';

const Workspace = () => {
    const { id } = useParams();
    const { showToast } = useToast();
    const { activeWorkspaceId, setActiveWorkspace, fetchWorkspaces, loaded, restoreWorkspace } = useWorkspaceStore();
    const [workspace, setWorkspace] = useState(null);
    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('Overview');

    useEffect(() => {
        if (!loaded) fetchWorkspaces().catch(() => {});
        const fetchWorkspace = async () => {
            setLoading(true);
            try {
                const res = await api.get(`/users/workspaces/${id}/`);
                setWorkspace(res.data);
            } catch (error) {
                console.error('Failed to fetch workspace', error);
                setWorkspace(null);
            } finally {
                setLoading(false);
            }
        };
        fetchWorkspace();
        api.get(`/projects/projects/?workspace=${id}`)
            .then(res => {
                const list = Array.isArray(res.data) ? res.data : (res.data?.results || []);
                setProjects(list.filter(p => !p.is_template));
            })
            .catch(() => setProjects([]));
    }, [id, loaded, fetchWorkspaces]);

    const switchToWorkspace = () => {
        if (!workspace) return;
        setActiveWorkspace(workspace.id);
        showToast(`Switched to ${workspace.name}.`, 'success');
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

    if (loading) return (
        <div className="p-8 bg-[#FBFBFC] min-h-screen">
            <SkeletonBoard columns={3} cardsPerColumn={2} />
        </div>
    );

    if (!workspace) return (
        <div className="p-12 text-center">
            <h2 className="text-[20px] font-semibold text-[#1B1F27]">Workspace not found</h2>
            <Link to="/workspaces" className="text-[#3B54D6] hover:underline mt-4 inline-block">Back to Workspaces</Link>
        </div>
    );

    const style = {
        from: '#3B54D6',
        accent: 'bg-[#EAEDFB] text-[#3B54D6]',
        banner: 'bg-gradient-to-r from-[#3B54D6] to-[#2E42B4]',
    };
    const initials = workspace.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    const isActive = workspace.id === activeWorkspaceId;
    const members = workspace.members_details || [];
    const owner = workspace.owner_details;

    return (
        <div className="min-h-screen bg-[#FBFBFC]">
            <div className={`h-32 ${style.banner} w-full`} />

            <div className="bg-white border-b border-[#E3E6EB] -mt-12">
                <div className="max-w-6xl mx-auto px-6 pt-4 pb-6">
                    <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Workspaces', to: '/workspaces' }, { label: workspace.name }]} />
                    <div className="flex items-end gap-6 relative">
                        <div
                            className="w-24 h-24 rounded-lg flex items-center justify-center text-4xl font-bold text-white shadow-xl border-4 border-white shrink-0 mb-[-12px]"
                            style={{ backgroundColor: style.from }}
                        >
                            {initials}
                        </div>
                        <div className="flex-1 pb-2">
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                                <div className="flex items-center gap-3">
                                    <h1 className="text-[20px] font-semibold text-[#1B1F27]">{workspace.name}</h1>
                                    <span className={`px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-wider ${style.accent}`}>
                                        Workspace
                                    </span>
                                    {isActive && (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#00875A]">
                                            <Check size={11} /> Current
                                        </span>
                                    )}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {!isActive && (
                                        <button
                                            type="button"
                                            onClick={switchToWorkspace}
                                            className="flex items-center gap-2 px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-sm text-xs font-bold transition-colors"
                                        >
                                            Switch to this workspace
                                        </button>
                                    )}
                                    <Link to="/workspaces" className="flex items-center gap-2 px-3 py-1.5 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded-sm text-xs font-bold transition-colors">
                                        All workspaces
                                    </Link>
                                    <Link to="/team?invite=1" className="flex items-center gap-2 px-3 py-1.5 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded-sm text-xs font-bold transition-colors">
                                        <Plus size={14} />
                                        Invite
                                    </Link>
                                </div>
                            </div>
                            <p className="text-[#697180] text-sm max-w-2xl">
                                {workspace.description || 'No description yet.'}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="max-w-6xl mx-auto px-6">
                    <div className="flex gap-8 border-b border-transparent">
                        {['Overview', 'Members', 'Settings'].map(tab => (
                            <button
                                key={tab}
                                onClick={() => setActiveTab(tab)}
                                className={`pb-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab ? 'border-[#3B54D6] text-[#3B54D6]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}
                            >
                                {tab}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="max-w-6xl mx-auto px-6 py-10">
                {workspace.is_archived && (
                    <div className="bg-[#FFF8E6] border border-[#F0D8A8] rounded px-4 py-3 text-sm text-[#7A5B16] mb-6 flex flex-wrap items-center justify-between gap-3">
                        <span>
                            This workspace is archived. It is hidden from the workspace list and switcher.
                        </span>
                        {workspace.is_owner && (
                            <button type="button" onClick={handleRestore} className="trello-btn trello-btn-primary">
                                <RotateCcw size={14} /> Restore workspace
                            </button>
                        )}
                    </div>
                )}
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-10">
                    <div className="lg:col-span-3 space-y-10">
                        {activeTab === 'Overview' && (
                            <section>
                                <h2 className="text-lg font-semibold text-[#1B1F27] flex items-center gap-2 mb-6">
                                    <Layout size={20} className="text-[#697180]" />
                                    Overview
                                </h2>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="bg-white border border-[#E3E6EB] rounded p-5">
                                        <p className="text-xs font-semibold uppercase text-[#697180]">Owner</p>
                                        <p className="text-sm font-semibold text-[#1B1F27] mt-2">{owner?.username || '—'}</p>
                                        <p className="text-xs text-[#697180] truncate">{owner?.email || ''}</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] rounded p-5">
                                        <p className="text-xs font-semibold uppercase text-[#697180]">Members</p>
                                        <p className="text-2xl font-bold text-[#1B1F27] mt-1">{workspace.member_count ?? members.length}</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] rounded p-5">
                                        <p className="text-xs font-semibold uppercase text-[#697180]">Projects</p>
                                        <p className="text-2xl font-bold text-[#1B1F27] mt-1">{workspace.project_count ?? projects.length}</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] rounded p-5">
                                        <p className="text-xs font-semibold uppercase text-[#697180]">Created</p>
                                        <p className="text-sm font-semibold text-[#1B1F27] mt-2">
                                            {workspace.created_at ? new Date(workspace.created_at).toLocaleDateString() : '—'}
                                        </p>
                                    </div>
                                </div>
                                <div className="bg-white border border-[#E3E6EB] rounded p-5 mt-4">
                                    <div className="flex items-center justify-between gap-2 mb-3">
                                        <h3 className="text-sm font-semibold text-[#1B1F27]">Projects in this workspace</h3>
                                        <Link to="/projects?create=1" className="text-xs font-semibold text-[#3B54D6] hover:underline">
                                            New project
                                        </Link>
                                    </div>
                                    {projects.length === 0 ? (
                                        <p className="text-sm text-[#697180]">No projects in this workspace yet.</p>
                                    ) : (
                                        <ul className="divide-y divide-[#E3E6EB] -mx-2">
                                            {projects.map(project => (
                                                <li key={project.id}>
                                                    <Link
                                                        to={`/projects/${project.id}`}
                                                        className="flex items-center justify-between gap-3 px-2 py-2.5 rounded hover:bg-[#F6F7F9]"
                                                    >
                                                        <span className="min-w-0">
                                                            <span className="text-sm font-semibold text-[#1B1F27] truncate block">{project.name}</span>
                                                            <span className="text-xs text-[#697180]">{project.key}</span>
                                                        </span>
                                                        <span className="text-[11px] font-semibold uppercase text-[#697180] shrink-0">
                                                            {project.status?.replace('_', ' ')}
                                                        </span>
                                                    </Link>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                                <div className="bg-white border border-[#E3E6EB] rounded p-5 mt-4">
                                    <h3 className="text-sm font-semibold text-[#1B1F27] mb-3">Next steps</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <Link to="/projects?create=1" className="trello-btn trello-btn-primary">New project</Link>
                                        <Link to="/team?invite=1" className="trello-btn">Invite members</Link>
                                        <Link to="/workspaces?create=1" className="trello-btn">Create another workspace</Link>
                                    </div>
                                </div>
                            </section>
                        )}

                        {activeTab === 'Members' && (
                            <section>
                                <div className="flex items-center justify-between mb-6">
                                    <h2 className="text-lg font-semibold text-[#1B1F27]">Workspace Members</h2>
                                    <Link to="/team?invite=1" className="trello-btn trello-btn-primary">Invite Member</Link>
                                </div>
                                <div className="bg-white border border-[#E3E6EB] rounded-sm overflow-hidden">
                                    <table className="w-full text-left">
                                        <thead className="bg-[#FBFBFC] border-b border-[#E3E6EB]">
                                            <tr>
                                                <th className="px-6 py-3 text-xs font-bold text-[#697180] uppercase">User</th>
                                                <th className="px-6 py-3 text-xs font-bold text-[#697180] uppercase">Role</th>
                                                <th className="px-6 py-3 text-xs font-bold text-[#697180] uppercase">Department</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#E3E6EB]">
                                            {members.map(m => (
                                                <tr key={m.id} className="hover:bg-[#F6F7F9] transition-colors">
                                                    <td className="px-6 py-4 flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-full bg-[#EEF0F4] flex items-center justify-center text-xs font-bold">
                                                            {(m.username?.[0] || 'U').toUpperCase()}
                                                        </div>
                                                        <div>
                                                            <p className="text-sm font-bold text-[#1B1F27]">{m.username}</p>
                                                            <p className="text-xs text-[#697180]">{m.email}</p>
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <span className="px-2 py-0.5 bg-[#EEF0F4] text-[#1B1F27] text-[10px] font-bold uppercase rounded-sm">
                                                            {m.role}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-4 text-sm text-[#697180]">
                                                        {m.department?.replace('_', ' ') || 'General'}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </section>
                        )}

                        {activeTab === 'Settings' && (
                            <section className="bg-white border border-[#E3E6EB] rounded-sm p-12 text-center text-[#697180]">
                                <Settings size={48} className="mx-auto mb-4 opacity-20" />
                                <h3 className="text-lg font-semibold mb-1">Workspace Settings</h3>
                                <p className="text-sm">Change the workspace name, description, slug, and members.</p>
                                <Link
                                    to={`/workspaces/settings?id=${workspace.id}`}
                                    className="mt-8 inline-block px-6 py-2 bg-[#3B54D6] text-white font-bold rounded-sm text-sm hover:bg-[#2E42B4]"
                                >
                                    Open workspace settings
                                </Link>
                            </section>
                        )}
                    </div>

                    <div className="space-y-8">
                        <section className="bg-white border border-[#E3E6EB] rounded-sm p-5 shadow-sm">
                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-4">Workspace Quick Stats</h3>
                            <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                    <span className="text-sm text-[#697180] flex items-center gap-1.5"><Users size={14} /> Members</span>
                                    <span className="text-sm font-bold text-[#1B1F27]">{workspace.member_count ?? members.length}</span>
                                </div>
                            </div>
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Workspace;
