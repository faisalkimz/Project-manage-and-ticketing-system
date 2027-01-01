import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    Users, UserPlus, Mail, Edit2, Trash2,
    Search, X, Check, Plus, Settings, MoreHorizontal,
    Briefcase, Shield, Filter
} from 'lucide-react';
import api from '../services/api';
import useAuthStore from '../store/authStore';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';
import Breadcrumbs from '../components/Breadcrumbs';

const Team = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { user: currentUser } = useAuthStore();
    // Role and status changes are admin-only, both here and in the API.
    const isAdmin = currentUser?.role === 'ADMIN';
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [activeTab, setActiveTab] = useState('structure');
    const [users, setUsers] = useState([]);
    const [teams, setTeams] = useState([]);
    const [invites, setInvites] = useState([]);
    const [search, setSearch] = useState('');

    // Modal States
    const [isCreateTeamModalOpen, setIsCreateTeamModalOpen] = useState(false);
    const [isManageTeamModalOpen, setIsManageTeamModalOpen] = useState(false);
    const [isInviteModalOpen, setIsInviteModalOpen] = useState(() => searchParams.get('invite') === '1');

    // Data States
    const [newTeam, setNewTeam] = useState({ name: '', description: '', members: [] });
    const [selectedTeam, setSelectedTeam] = useState(null);
    const [editingTeamForm, setEditingTeamForm] = useState({ name: '', description: '' });
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState('EMPLOYEE');
    const [departmentFilter, setDepartmentFilter] = useState('ALL');
    const [loading, setLoading] = useState(false);
    const [activeUserMenu, setActiveUserMenu] = useState(null);

    const fetchData = async () => {
        try {
            const [usersRes, teamsRes, invitesRes] = await Promise.all([
                api.get('/users/list/'),
                api.get('/users/teams/'),
                api.get('/users/invites/')
            ]);
            setUsers(usersRes.data);
            setTeams(teamsRes.data);
            setInvites(invitesRes.data);
        } catch (error) { console.error('Failed to fetch data', error); }
    };

    // Load once on mount. The request resolves in a promise callback, so state is
    // not set while the effect body runs and the first render stays single-pass.
    useEffect(() => {
        let active = true;
        Promise.all([
            api.get('/users/list/'),
            api.get('/users/teams/'),
            api.get('/users/invites/')
        ]).then(([usersRes, teamsRes, invitesRes]) => {
            if (!active) return;
            setUsers(usersRes.data);
            setTeams(teamsRes.data);
            setInvites(invitesRes.data);
        }).catch(error => console.error('Failed to fetch data', error));
        return () => { active = false; };
    }, []);

    // Handlers
    const handleCreateTeam = async (e) => {
        e.preventDefault();
        try {
            await api.post('/users/teams/', newTeam);
            setIsCreateTeamModalOpen(false);
            setNewTeam({ name: '', description: '', members: [] });
            fetchData();
        } catch (e) {
            const msg = e.response?.data?.detail || e.response?.data?.name?.[0] || 'Failed to create team.';
            showToast(msg, 'error');
        }
    };

    const handleInvite = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            await api.post('/users/invites/', { email: inviteEmail, role_name: inviteRole });
            setIsInviteModalOpen(false);
            setInviteEmail('');
            fetchData();
            showToast(`Invitation sent to ${inviteEmail}`, 'success');
        } catch (e) {
            const msg = e.response?.data?.detail || e.response?.data?.email?.[0] || 'Invite failed.';
            showToast(msg, 'error');
        } finally { setLoading(false); }
    };

    const toggleTeamMember = async (userId) => {
        if (!selectedTeam) return;
        const current = selectedTeam.members || [];
        const updated = current.includes(userId) ? current.filter(id => id !== userId) : [...current, userId];

        // Optimistic update
        const newDetails = users.filter(u => updated.includes(u.id));
        setSelectedTeam({ ...selectedTeam, members: updated, members_details: newDetails });

        try { await api.patch(`/users/teams/${selectedTeam.id}/`, { members: updated }); fetchData(); }
        catch (e) { console.error(e); }
    };

    const handleDeleteTeam = async (id) => {
        const ok = await confirm({
            title: 'Delete Team',
            message: 'Are you sure you want to delete this team? Team members will remain in the organization.',
            confirmText: 'Delete Team',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/users/teams/${id}/`);
            setIsManageTeamModalOpen(false);
            fetchData();
        } catch { showToast("Could not delete team.", 'error'); }
    }

    const handleSettingsClick = () => {
        navigate('/settings');
    };

    const handleUpdateTeamDetails = async (e) => {
        e.preventDefault();
        try {
            await api.patch(`/users/teams/${selectedTeam.id}/`, editingTeamForm);
            // Update local state
            setTeams(teams.map(t => t.id === selectedTeam.id ? { ...t, ...editingTeamForm } : t));
            setSelectedTeam({ ...selectedTeam, ...editingTeamForm });
            showToast('Team updated successfully', 'success');
        } catch { showToast('Failed to update team', 'error'); }
    };

    const handleUpdateUserRole = async (userId, newRole) => {
        try {
            await api.patch(`/users/${userId}/`, { role: newRole });
            setUsers(users.map(u => u.id === userId ? { ...u, role: newRole } : u));
            setActiveUserMenu(null);
            showToast('Role updated successfully', 'success');
        } catch { showToast('Failed to update role', 'error'); }
    };

    const handleUpdateUserDepartment = async (userId, newDept) => {
        try {
            await api.patch(`/users/${userId}/`, { department: newDept });
            setUsers(users.map(u => u.id === userId ? { ...u, department: newDept } : u));
            showToast('Department updated', 'success');
        } catch { showToast('Failed to update department', 'error'); }
    };

    const handleToggleUserStatus = async (userId, userIsActive) => {
        try {
            await api.patch(`/users/${userId}/`, { is_active: !userIsActive });
            setUsers(users.map(u => u.id === userId ? { ...u, is_active: !userIsActive } : u));
            setActiveUserMenu(null);
            showToast(`User ${userIsActive ? 'deactivated' : 'activated'}`, 'info');
        } catch { showToast('Failed to update status', 'error'); }
    };

    const filteredUsers = users.filter(u => {
        const matchSearch = u.username.toLowerCase().includes(search.toLowerCase()) || u.email?.toLowerCase().includes(search.toLowerCase());
        const matchDept = departmentFilter === 'ALL' || (u.department || 'GENERAL') === departmentFilter;
        return matchSearch && matchDept;
    });

    const getRoleParams = (role) => {
        switch (role) {
            case 'ADMIN': return { bg: 'bg-purple-100', text: 'text-purple-700' };
            case 'DEVELOPER': return { bg: 'bg-blue-100', text: 'text-blue-700' };
            case 'PROJECT_MANAGER': return { bg: 'bg-orange-100', text: 'text-orange-700' };
            default: return { bg: 'bg-green-100', text: 'text-green-700' };
        }
    };

    return (
        <div className="min-h-screen bg-[#F8F9FA] p-4 md:p-6 font-sans text-[#1B1F27] pb-24 md:pb-6">
            {/* Professional Header */}
            <div className="max-w-7xl mx-auto">
                <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Team' }]} />
                <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 md:gap-6 mb-8">
                    <div>
                        <div className="flex items-center gap-2 text-[#697180] mb-1">
                            <Briefcase size={16} />
                            <span className="text-sm font-medium uppercase tracking-wide">Workspace</span>
                        </div>
                        <h1 className="text-xl md:text-2xl font-semibold text-[#1B1F27]">Team Management</h1>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                        <button
                            onClick={handleSettingsClick}
                            className="flex items-center justify-center gap-2 px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded-[3px] font-medium transition-colors"
                        >
                            <Settings size={16} />
                            <span>Settings</span>
                        </button>
                        <button
                            onClick={() => setIsInviteModalOpen(true)}
                            className="flex items-center justify-center gap-2 px-3 py-2 bg-[#3B54D6] hover:bg-[#026AA7] text-white rounded-[3px] font-medium transition-colors shadow-sm"
                        >
                            <UserPlus size={16} />
                            <span>Invite Member</span>
                        </button>
                    </div>
                </header>

                {/* Tabs */}
                <div className="border-b border-[#E3E6EB] mb-8">
                    <div className="flex gap-6">
                        {[
                            { id: 'structure', label: 'Teams & Groups' },
                            { id: 'members', label: 'All Members' },
                            { id: 'invites', label: `Pending Invites (${invites.length})` }
                        ].map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`pb-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab.id
                                    ? 'border-[#3B54D6] text-[#3B54D6]'
                                    : 'border-transparent text-[#697180] hover:text-[#1B1F27] hover:border-[#E3E6EB]'
                                    }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Content Area */}
                <div className="animate-fade-in">
                    {/* --- TEAMS TAB --- */}
                    {activeTab === 'structure' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {/* Create Team Card */}
                            <button
                                onClick={() => setIsCreateTeamModalOpen(true)}
                                className="group h-48 border-2 border-dashed border-[#E3E6EB] rounded-[3px] flex flex-col items-center justify-center gap-3 text-[#697180] hover:border-[#3B54D6] hover:text-[#3B54D6] hover:bg-[#F6F7F9] transition-all"
                            >
                                <div className="p-3 bg-[#EEF0F4] rounded-full group-hover:bg-[#3B54D6] group-hover:text-white transition-colors">
                                    <Plus size={24} />
                                </div>
                                <span className="font-medium text-sm">Create a new team</span>
                            </button>

                            {teams.map(team => (
                                <div key={team.id} className="bg-white border border-[#E3E6EB] rounded-[3px] p-5 hover:shadow-md transition-shadow group relative">
                                    <div className="flex justify-between items-start mb-3">
                                        <h3 className="text-lg font-semibold text-[#1B1F27]">{team.name}</h3>
                                        <button
                                            onClick={() => {
                                                setSelectedTeam(team);
                                                setEditingTeamForm({ name: team.name, description: team.description });
                                                setIsManageTeamModalOpen(true);
                                            }}
                                            className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#697180] transition-colors"
                                        >
                                            <Edit2 size={16} />
                                        </button>
                                    </div>
                                    <p className="text-[#697180] text-sm mb-6 h-10 line-clamp-2">{team.description || "No description provided."}</p>

                                    <div className="flex items-center justify-between pt-4 border-t border-[#E3E6EB]">
                                        <div className="flex -space-x-1">
                                            {team.members_details?.slice(0, 4).map((m, i) => (
                                                <div key={i} title={m.username} className="w-7 h-7 rounded-full bg-[#E3E6EB] border border-white flex items-center justify-center text-[10px] font-bold text-[#1B1F27]">
                                                    {m.username?.[0]?.toUpperCase()}
                                                </div>
                                            ))}
                                            {(team.members_details?.length || 0) > 4 && (
                                                <div className="w-7 h-7 rounded-full bg-[#FBFBFC] border border-[#E3E6EB] flex items-center justify-center text-[10px] font-medium text-[#697180]">
                                                    +{team.members_details.length - 4}
                                                </div>
                                            )}
                                        </div>
                                        <span className="text-xs font-semibold text-[#697180] uppercase">{team.member_count} Members</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* --- MEMBERS TAB --- */}
                    {activeTab === 'members' && (
                        <div className="space-y-6">
                            <div className="flex flex-wrap gap-3 items-center">
                                <div className="max-w-md flex-1 min-w-[220px] relative">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#697180]" size={16} />
                                    <input
                                        type="text"
                                        placeholder="Search members..."
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        className="w-full pl-9 pr-4 py-2 bg-white border border-[#E3E6EB] rounded-[3px] text-sm focus:border-[#3B54D6] outline-none transition-colors"
                                    />
                                </div>
                                <select
                                    value={departmentFilter}
                                    onChange={(e) => setDepartmentFilter(e.target.value)}
                                    className="px-3 py-2 bg-white border border-[#E3E6EB] rounded-[3px] text-sm text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                >
                                    <option value="ALL">All Departments</option>
                                    <option value="GENERAL">General</option>
                                    <option value="ENGINEERING">Engineering</option>
                                    <option value="DESIGN">Design</option>
                                    <option value="PRODUCT">Product</option>
                                    <option value="SUPPORT">Support</option>
                                    <option value="OPERATIONS">Operations</option>
                                </select>
                            </div>

                            <div className="bg-white border border-[#E3E6EB] rounded-[3px] overflow-x-auto custom-scrollbar shadow-sm">
                                <table className="w-full min-w-[760px]">
                                    <thead className="bg-[#FBFBFC] border-b border-[#E3E6EB]">
                                        <tr>
                                            <th className="px-6 py-3 text-left text-xs font-semibold text-[#697180] uppercase tracking-wider">User</th>
                                            <th className="px-6 py-3 text-left text-xs font-semibold text-[#697180] uppercase tracking-wider">Role</th>
                                            <th className="px-6 py-3 text-left text-xs font-semibold text-[#697180] uppercase tracking-wider">Department</th>
                                            <th className="px-6 py-3 text-left text-xs font-semibold text-[#697180] uppercase tracking-wider">Status</th>
                                            <th className="px-6 py-3 text-left text-xs font-semibold text-[#697180] uppercase tracking-wider">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E3E6EB]">
                                        {filteredUsers.map(user => {
                                            const roleStyle = getRoleParams(user.role);
                                            return (
                                                <tr key={user.id} className="hover:bg-[#F6F7F9] transition-colors">
                                                    <td className="px-6 py-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-8 h-8 rounded-full bg-[#E3E6EB] flex items-center justify-center text-xs font-bold text-[#1B1F27]">
                                                                {user.username?.[0]?.toUpperCase()}
                                                            </div>
                                                            <div>
                                                                <p className="text-sm font-medium text-[#1B1F27]">{user.username}</p>
                                                                <p className="text-xs text-[#697180]">{user.email}</p>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <span className={`px-2 py-1 rounded-[3px] text-xs font-bold uppercase ${roleStyle.bg} ${roleStyle.text}`}>
                                                            {user.role}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <select
                                                            value={user.department || 'GENERAL'}
                                                            onChange={(e) => handleUpdateUserDepartment(user.id, e.target.value)}
                                                            className="px-2 py-1 border border-[#E3E6EB] rounded text-xs bg-white text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                                        >
                                                            <option value="GENERAL">General</option>
                                                            <option value="ENGINEERING">Engineering</option>
                                                            <option value="DESIGN">Design</option>
                                                            <option value="PRODUCT">Product</option>
                                                            <option value="SUPPORT">Support</option>
                                                            <option value="OPERATIONS">Operations</option>
                                                        </select>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        {user.is_active ? (
                                                            <span className="flex items-center gap-1.5 text-xs font-medium text-green-600">
                                                                <span className="w-2 h-2 rounded-full bg-green-500"></span> Active
                                                            </span>
                                                        ) : (
                                                            <span className="flex items-center gap-1.5 text-xs font-medium text-[#697180]">
                                                                <span className="w-2 h-2 rounded-full bg-[#E3E6EB]"></span> Inactive
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-6 py-4 relative">
                                                        {isAdmin && user.id !== currentUser?.id && (
                                                        <>
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); setActiveUserMenu(activeUserMenu === user.id ? null : user.id); }}
                                                            className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]"
                                                        >
                                                            <MoreHorizontal size={16} />
                                                        </button>
                                                        {activeUserMenu === user.id && (
                                                            <div className="absolute right-8 top-8 w-56 bg-white border border-[#E3E6EB] rounded-[3px] shadow-xl z-20 animate-scale-in" onClick={e => e.stopPropagation()}>
                                                                <div className="p-2 border-b border-[#E3E6EB]">
                                                                    <p className="text-xs font-bold text-[#697180] px-2 mb-2 uppercase">Change Role</p>
                                                                    {['EMPLOYEE', 'MEMBER', 'MANAGER', 'ADMIN', 'GUEST'].map(role => (
                                                                        <button
                                                                            key={role}
                                                                            onClick={() => handleUpdateUserRole(user.id, role)}
                                                                            className={`w-full text-left px-2 py-1.5 text-xs rounded-[3px] mb-0.5 ${user.role === role ? 'bg-blue-50 text-[#3B54D6] font-semibold' : 'text-[#1B1F27] hover:bg-[#F6F7F9]'}`}
                                                                        >
                                                                            {role}
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                                <div className="p-2">
                                                                    <button
                                                                        onClick={() => handleToggleUserStatus(user.id, user.is_active)}
                                                                        className="w-full text-left px-2 py-1.5 text-xs text-[#B43E34] hover:bg-[#FAF0D3] rounded-[3px] font-medium"
                                                                    >
                                                                        {user.is_active ? 'Deactivate User' : 'Activate User'}
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        )}
                                                        </>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* --- INVITES TAB --- */}
                    {activeTab === 'invites' && (
                        <div className="max-w-3xl">
                            {invites.length === 0 ? (
                                <div className="text-center py-12 border-2 border-dashed border-[#E3E6EB] rounded-[3px] bg-[#FBFBFC]">
                                    <Mail className="mx-auto mb-3 text-[#E3E6EB]" size={48} />
                                    <p className="text-[#697180] font-medium">No pending invitations</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {invites.map(invite => (
                                        <div key={invite.id} className="bg-white border border-[#E3E6EB] rounded-[3px] p-4 flex items-center justify-between">
                                            <div className="flex items-center gap-4">
                                                <div className="w-10 h-10 rounded-full bg-[#EEF0F4] flex items-center justify-center text-[#697180]">
                                                    <Mail size={20} />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-semibold text-[#1B1F27]">{invite.email}</p>
                                                    <p className="text-xs text-[#697180]">Role: {invite.role_name}</p>
                                                </div>
                                            </div>
                                            <span className="px-2 py-1 bg-[#FAF0D3] text-[#1B1F27] text-xs font-bold uppercase rounded-[3px]">Pending</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* --- MODALS (Trello Style) --- */}

            {/* Create Team Modal */}
            {isCreateTeamModalOpen && (
                <div className="fixed inset-0 z-50 bg-[#14181D]/50 flex items-center justify-center p-4" onClick={() => setIsCreateTeamModalOpen(false)}>
                    <div className="bg-white w-full max-w-md rounded-[3px] shadow-lg animate-scale-in" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-[#E3E6EB] flex justify-between items-center">
                            <h3 className="text-lg font-semibold text-[#1B1F27]">Create Team</h3>
                            <button onClick={() => setIsCreateTeamModalOpen(false)} className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]"><X size={20} /></button>
                        </div>
                        <form onSubmit={handleCreateTeam} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Team Name</label>
                                <input
                                    autoFocus
                                    required
                                    className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded-[3px] text-sm focus:border-[#3B54D6] outline-none"
                                    value={newTeam.name}
                                    onChange={e => setNewTeam({ ...newTeam, name: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                <textarea
                                    className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded-[3px] text-sm focus:border-[#3B54D6] outline-none min-h-[100px] resize-none"
                                    value={newTeam.description}
                                    onChange={e => setNewTeam({ ...newTeam, description: e.target.value })}
                                />
                            </div>
                            <div className="flex justify-end pt-2">
                                <button type="submit" className="px-6 py-2 bg-[#3B54D6] text-white font-bold rounded-[3px] hover:bg-[#026AA7] transition-colors text-sm">
                                    Create
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Manage Team Modal */}
            {isManageTeamModalOpen && selectedTeam && (
                <div className="fixed inset-0 z-50 bg-[#14181D]/50 flex items-center justify-center p-4" onClick={() => setIsManageTeamModalOpen(false)}>
                    <div className="bg-white w-full max-w-2xl h-[80vh] rounded-[3px] flex flex-col shadow-lg animate-scale-in" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-[#E3E6EB] flex justify-between items-center">
                            <h3 className="text-lg font-semibold text-[#1B1F27]">{selectedTeam.name}</h3>
                            <button onClick={() => setIsManageTeamModalOpen(false)} className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]"><X size={20} /></button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6 bg-[#F8F9FA]">
                            {/* Team Details Form */}
                            <form onSubmit={handleUpdateTeamDetails} className="mb-8 p-4 bg-white border border-[#E3E6EB] rounded-[3px]">
                                <h4 className="text-xs font-bold text-[#697180] uppercase mb-3">Team Details</h4>
                                <div className="space-y-3">
                                    <div>
                                        <label className="block text-xs font-semibold text-[#697180] mb-1">Name</label>
                                        <input
                                            className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded-[3px] text-sm focus:border-[#3B54D6] outline-none"
                                            value={editingTeamForm.name}
                                            onChange={e => setEditingTeamForm({ ...editingTeamForm, name: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-[#697180] mb-1">Description</label>
                                        <textarea
                                            className="w-full px-2 py-1.5 border border-[#E3E6EB] rounded-[3px] text-sm focus:border-[#3B54D6] outline-none resize-none h-20"
                                            value={editingTeamForm.description}
                                            onChange={e => setEditingTeamForm({ ...editingTeamForm, description: e.target.value })}
                                        />
                                    </div>
                                    <div className="flex justify-end">
                                        <button type="submit" className="px-3 py-1.5 bg-[#3B54D6] text-white text-xs font-bold rounded-[3px] hover:bg-[#026AA7]">Save Details</button>
                                    </div>
                                </div>
                            </form>

                            <div className="flex justify-between items-center mb-4">
                                <h4 className="text-xs font-bold text-[#697180] uppercase">Members</h4>
                                <button onClick={() => handleDeleteTeam(selectedTeam.id)} className="text-xs text-red-600 hover:underline font-medium">Delete Team</button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {users.map(u => {
                                    const isMember = selectedTeam.members?.includes(u.id);
                                    return (
                                        <div
                                            key={u.id}
                                            onClick={() => toggleTeamMember(u.id)}
                                            className={`flex items-center gap-3 p-2 rounded-[3px] border cursor-pointer transition-colors ${isMember
                                                ? 'bg-blue-50 border-[#3B54D6]'
                                                : 'bg-white border-[#E3E6EB] hover:border-[#b3bac5]'
                                                }`}
                                        >
                                            <div className="w-8 h-8 rounded-full bg-[#EEF0F4] flex items-center justify-center text-xs font-bold text-[#1B1F27]">
                                                {u.username?.[0]?.toUpperCase()}
                                            </div>
                                            <div className="flex-1">
                                                <p className="text-sm font-semibold text-[#1B1F27]">{u.username}</p>
                                                <p className="text-xs text-[#697180]">{u.role}</p>
                                            </div>
                                            {isMember && <Check size={16} className="text-[#3B54D6]" />}
                                        </div>
                                    )
                                })}
                            </div>
                        </div>

                        <div className="p-4 border-t border-[#E3E6EB] bg-white flex justify-end">
                            <button onClick={() => setIsManageTeamModalOpen(false)} className="px-4 py-2 bg-[#14181D] text-white rounded-[3px] font-medium hover:bg-[#253858] transition-colors text-sm">
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Invite Modal */}
            {isInviteModalOpen && (
                <div className="fixed inset-0 z-50 bg-[#14181D]/50 flex items-center justify-center p-4" onClick={() => setIsInviteModalOpen(false)}>
                    <div className="bg-white w-full max-w-md rounded-[3px] shadow-lg animate-scale-in" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-[#E3E6EB] flex justify-between items-center bg-[#F6F7F9]">
                            <h3 className="text-lg font-semibold text-[#1B1F27]">Invite to Workspace</h3>
                            <button onClick={() => setIsInviteModalOpen(false)} className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]"><X size={20} /></button>
                        </div>

                        <form onSubmit={handleInvite} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Email Address</label>
                                <input
                                    type="email"
                                    required
                                    className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded-[3px] text-sm focus:border-[#3B54D6] outline-none"
                                    value={inviteEmail}
                                    onChange={e => setInviteEmail(e.target.value)}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Role</label>
                                <select
                                    value={inviteRole}
                                    onChange={e => setInviteRole(e.target.value)}
                                    className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded-[3px] text-sm focus:border-[#3B54D6] outline-none bg-white"
                                >
                                    <option value="EMPLOYEE">Employee</option>
                                    <option value="MEMBER">Member</option>
                                    {isAdmin && <option value="MANAGER">Manager</option>}
                                    {isAdmin && <option value="ADMIN">Admin</option>}
                                    <option value="GUEST">Guest (External)</option>
                                </select>
                            </div>

                            <button type="submit" disabled={loading} className="w-full mt-2 py-2 bg-[#3B54D6] text-white font-bold rounded-[3px] hover:bg-[#026AA7] transition-colors text-sm disabled:opacity-50">
                                {loading ? 'Sending...' : 'Send Invitation'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Team;
