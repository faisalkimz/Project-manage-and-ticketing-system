import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
    Users, Layout, Settings, Plus, Briefcase,
    ChevronRight, Star, Clock, MessageSquare, Shield, Edit2
} from 'lucide-react';
import api from '../services/api';
import useAuthStore from '../store/authStore';

const Workspace = () => {
    const { id } = useParams();
    const { user } = useAuthStore();
    const [workspace, setWorkspace] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('Boards');

    useEffect(() => {
        const fetchWorkspace = async () => {
            try {
                const res = await api.get(`/users/teams/${id}/`);
                setWorkspace(res.data);
            } catch (error) {
                console.error('Failed to fetch workspace', error);
            } finally {
                setLoading(false);
            }
        };
        fetchWorkspace();
    }, [id]);

    if (loading) return (
        <div className="flex items-center justify-center h-screen bg-[#FBFBFC]">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#3B54D6]"></div>
        </div>
    );

    if (!workspace) return (
        <div className="p-12 text-center">
            <h2 className="text-[20px] font-semibold text-[#1B1F27]">Workspace not found</h2>
            <Link to="/" className="text-[#3B54D6] hover:underline mt-4 inline-block">Back to Dashboard</Link>
        </div>
    );

    const getWorkspaceStyle = (name) => {
        const lowerName = name.toLowerCase();
        if (lowerName.includes('engineering')) return {
            from: '#3B54D6', to: '#2E42B4',
            accent: 'bg-[#EAEDFB] text-[#3B54D6]',
            banner: 'bg-gradient-to-r from-[#3B54D6] to-[#2E42B4]'
        };
        if (lowerName.includes('design')) return {
            from: '#C24734', to: '#9E3523',
            accent: 'bg-[#FBEAE7] text-[#9E3523]',
            banner: 'bg-gradient-to-r from-[#C24734] to-[#9E3523]'
        };
        if (lowerName.includes('success') || lowerName.includes('customer')) return {
            from: '#00875A', to: '#1F6B4A',
            accent: 'bg-[#E6F4EC] text-[#1F6B4A]',
            banner: 'bg-gradient-to-r from-[#00875A] to-[#1F6B4A]'
        };
        return {
            from: '#3B54D6', to: '#026AA7',
            accent: 'bg-[#E6F0F7] text-[#3B54D6]',
            banner: 'bg-gradient-to-r from-[#3B54D6] to-[#026AA7]'
        };
    };

    const style = getWorkspaceStyle(workspace.name);
    const initials = workspace.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

    return (
        <div className="min-h-screen bg-[#FBFBFC]">
            {/* Workspace Hero Banner */}
            <div className={`h-32 ${style.banner} w-full`} />

            <div className="bg-white border-b border-[#E3E6EB] -mt-12">
                <div className="max-w-6xl mx-auto px-6 pb-6">
                    <div className="flex items-end gap-6 relative">
                        <div
                            className="w-24 h-24 rounded-lg flex items-center justify-center text-4xl font-bold text-white shadow-xl border-4 border-white shrink-0 mb-[-12px]"
                            style={{ backgroundColor: style.from }}
                        >
                            {initials}
                        </div>
                        <div className="flex-1 pb-2">
                            <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-3">
                                    <h1 className="text-[20px] font-semibold text-[#1B1F27]">{workspace.name}</h1>
                                    <span className={`px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-wider ${style.accent}`}>
                                        Workspace
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    <button className="flex items-center gap-2 px-3 py-1.5 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded-sm text-xs font-bold transition-colors">
                                        <Plus size={14} />
                                        Invite
                                    </button>
                                    <button className="flex items-center gap-2 px-3 py-1.5 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded-sm text-xs font-bold transition-colors">
                                        <Settings size={14} />
                                        Settings
                                    </button>
                                </div>
                            </div>
                            <p className="text-[#697180] text-sm max-w-2xl">
                                {workspace.description || "The central hub for all our projects and team collaboration."}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Navigation Tabs */}
                <div className="max-w-6xl mx-auto px-6">
                    <div className="flex gap-8 border-b border-transparent">
                        {['Boards', 'Members', 'Settings'].map(tab => (
                            <button
                                key={tab}
                                onClick={() => setActiveTab(tab)}
                                className={`pb-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab ? 'border-[#3B54D6] text-[#3B54D6]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                                    }`}
                            >
                                {tab}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="max-w-6xl mx-auto px-6 py-10">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-10">
                    {/* Main Content */}
                    <div className="lg:col-span-3 space-y-10">
                        {activeTab === 'Boards' ? (
                            <section>
                                <div className="flex items-center justify-between mb-6">
                                    <h2 className="text-lg font-semibold text-[#1B1F27] flex items-center gap-2">
                                        <Layout size={20} className="text-[#697180]" />
                                        Boards
                                    </h2>
                                    <button className="text-sm font-bold text-[#3B54D6] hover:underline flex items-center gap-1">
                                        <Plus size={16} />
                                        New Board
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    {workspace.projects_details?.map((project) => (
                                        <Link
                                            key={project.id}
                                            to={`/projects/${project.id}`}
                                            className="group relative h-28 rounded-sm overflow-hidden shadow-sm hover:shadow-md transition-all p-4 flex flex-col justify-between"
                                            style={{ backgroundColor: project.background_color || '#3B54D6' }}
                                        >
                                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                                            <div className="relative z-10">
                                                <h3 className="text-white font-bold text-base leading-tight">{project.name}</h3>
                                            </div>
                                            <div className="relative z-10 flex items-center justify-between text-white/90 text-xs font-medium">
                                                <span>{project.task_stats?.total || 0} tasks</span>
                                                <div className="flex items-center gap-1">
                                                    <div className="w-1.5 h-1.5 rounded-full bg-white" />
                                                    {project.task_stats?.percentage || 0}%
                                                </div>
                                            </div>
                                        </Link>
                                    ))}

                                    <button className="h-28 border-2 border-dashed border-[#E3E6EB] rounded-sm flex flex-col items-center justify-center gap-1.5 text-[#697180] hover:border-[#3B54D6] hover:text-[#3B54D6] hover:bg-[#F6F7F9] transition-all">
                                        <Plus size={20} />
                                        <span className="text-xs font-bold uppercase tracking-wider">Create Board</span>
                                    </button>
                                </div>
                            </section>
                        ) : activeTab === 'Members' ? (
                            <section>
                                <div className="flex items-center justify-between mb-6">
                                    <h2 className="text-lg font-semibold text-[#1B1F27]">Workspace Members</h2>
                                    <button className="trello-btn trello-btn-primary">Invite Member</button>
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
                                            {workspace.members_details?.map(m => (
                                                <tr key={m.id} className="hover:bg-[#F6F7F9] transition-colors">
                                                    <td className="px-6 py-4 flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-full bg-[#EEF0F4] flex items-center justify-center text-xs font-bold">{m.username[0].toUpperCase()}</div>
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
                        ) : (
                            <section className="bg-white border border-[#E3E6EB] rounded-sm p-12 text-center text-[#697180]">
                                <Settings size={48} className="mx-auto mb-4 opacity-20" />
                                <h3 className="text-lg font-semibold mb-1">Workspace Settings</h3>
                                <p className="text-sm">Manage visibility, integrations, and workspace preferences.</p>
                                <button className="mt-8 px-6 py-2 bg-[#F6F7F9] text-[#1B1F27] font-bold rounded-sm text-sm hover:bg-[#EEF0F4]">
                                    Open Settings
                                </button>
                            </section>
                        )}
                    </div>

                    {/* Right Sidebar */}
                    <div className="space-y-8">
                        <section className="bg-white border border-[#E3E6EB] rounded-sm p-5 shadow-sm">
                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-4">Workspace Quick Stats</h3>
                            <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                    <span className="text-sm text-[#697180]">Total Projects</span>
                                    <span className="text-sm font-bold text-[#1B1F27]">{workspace.projects_details?.length || 0}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                    <span className="text-sm text-[#697180]">Active Members</span>
                                    <span className="text-sm font-bold text-[#1B1F27]">{workspace.member_count}</span>
                                </div>
                            </div>
                        </section>

                        <section className="bg-gradient-to-br from-[#3B54D6] to-[#026AA7] rounded-sm p-6 text-white shadow-lg">
                            <Star className="mb-4 text-yellow-400" fill="currentColor" size={24} />
                            <h3 className="text-[15px] font-semibold mb-2">Workspace Premium</h3>
                            <p className="text-sm text-white/90 mb-6">
                                Unlock timeline views, advanced reporting, and project security features.
                            </p>
                            <button className="w-full py-2 bg-white text-[#3B54D6] rounded-sm font-bold text-xs uppercase tracking-widest transition-transform hover:scale-105">
                                Upgrade Now
                            </button>
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Workspace;
