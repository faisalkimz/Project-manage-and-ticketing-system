import { Activity, CheckSquare, Users, Target, Plus, Check, Calendar, History, User, Edit2, GitMerge, PieChart } from 'lucide-react';
import api from '../../services/api';

export function OverviewView({ id, navigate, showToast, project, setProject, setShowGoalModal, auditLogs, allProjectsList, showManageDeps, setShowManageDeps, selectedDepId, setSelectedDepId, showNewSubForm, setShowNewSubForm, newSubName, setNewSubName, fetchProjectDetails, openSettings, handleToggleGoal }) {
    return (
        <>
<div className="flex-1 overflow-y-auto p-8 bg-white">
                            <div className="max-w-6xl">
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                    <div className="lg:col-span-2 space-y-8">
                                        <section>
                                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest mb-4">Project Vitality</h3>
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm transition-all hover:shadow-md">
                                                    <div className="flex items-center justify-between mb-1">
                                                        <span className="text-[11px] font-bold text-[#697180] uppercase">Health</span>
                                                        <Activity size={14} className={project.task_stats?.overdue > 5 ? "text-red-500" : "text-green-500"} />
                                                    </div>
                                                    <p className={`text-[15px] font-semibold ${project.task_stats?.overdue > 5 ? "text-[#C0442E]" : "text-[#00875A]"}`}>
                                                        {project.task_stats?.overdue > 10 ? "At Risk" : project.task_stats?.overdue > 0 ? "Watch" : "On Track"}
                                                    </p>
                                                </div>
                                                <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                                                    <div className="flex items-center justify-between mb-1">
                                                        <span className="text-[11px] font-bold text-[#697180] uppercase">Progress</span>
                                                        <CheckSquare size={14} className="text-[#3B54D6]" />
                                                    </div>
                                                    <p className="text-[15px] font-semibold text-[#1B1F27]">{(project.task_stats?.percentage || 0).toFixed(0)}%</p>
                                                </div>
                                                <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                                                    <div className="flex items-center justify-between mb-1">
                                                        <span className="text-[11px] font-bold text-[#697180] uppercase">Members</span>
                                                        <Users size={14} className="text-[#3B54D6]" />
                                                    </div>
                                                    <p className="text-[15px] font-semibold text-[#1B1F27]">{project.members_details?.length || 0}</p>
                                                </div>
                                            </div>
                                        </section>

                                        {/* Goals Section */}
                                        <section className="bg-white border border-[#E3E6EB] p-6 rounded-sm">
                                            <div className="flex items-center justify-between mb-4">
                                                <h3 className="text-xs font-bold text-[#1B1F27] uppercase tracking-widest flex items-center gap-2">
                                                    <Target size={14} /> Goals & Objectives
                                                </h3>
                                                <button onClick={() => setShowGoalModal(true)} className="text-[#3B54D6] hover:underline text-xs font-bold flex items-center gap-1">
                                                    <Plus size={14} /> Add Goal
                                                </button>
                                            </div>
                                            <div className="space-y-3">
                                                {project.goals?.map(goal => (
                                                    <div key={goal.id} className="flex items-start gap-3 p-3 bg-[#FBFBFC] rounded border border-[#E3E6EB]">
                                                        <div
                                                            onClick={() => handleToggleGoal(goal.id, goal.is_achieved)}
                                                            className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${goal.is_achieved ? 'bg-green-500 border-green-500 text-white' : 'border-[#E3E6EB] bg-white hover:border-[#3B54D6]'}`}
                                                        >
                                                            {goal.is_achieved && <Check size={10} />}
                                                        </div>
                                                        <div className="flex-1">
                                                            <h4 className={`text-sm font-bold ${goal.is_achieved ? 'text-[#697180] line-through' : 'text-[#1B1F27]'}`}>{goal.title}</h4>
                                                            <p className="text-xs text-[#697180] mt-1">{goal.description}</p>
                                                            {goal.target_date && (
                                                                <div className="mt-2 flex items-center gap-1 text-[10px] font-bold text-[#697180] uppercase">
                                                                    <CalendarIcon size={10} /> Target: {new Date(goal.target_date).toLocaleDateString()}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                                {(!project.goals || project.goals.length === 0) && (
                                                    <div className="text-center py-4 border-2 border-dashed border-[#E3E6EB] rounded">
                                                        <Target size={20} className="mx-auto text-[#E3E6EB] mb-2" />
                                                        <p className="text-xs text-[#697180]">Define project goals to align your team.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </section>

                                        <section className="bg-white border border-[#E3E6EB] p-6 rounded-sm">
                                            <div className="flex items-center justify-between mb-4">
                                                <h3 className="text-xs font-bold text-[#1B1F27] uppercase tracking-widest">Sub-projects</h3>
                                                <button onClick={() => setShowNewSubForm(s => !s)} className="text-[#3B54D6] hover:underline text-xs font-bold flex items-center gap-1">
                                                    <Plus size={14} /> {showNewSubForm ? 'Cancel' : 'Create'}
                                                </button>
                                            </div>
                                            {showNewSubForm && (
                                                <form
                                                    onSubmit={async (e) => {
                                                        e.preventDefault();
                                                        if (!newSubName.trim()) return;
                                                        try {
                                                            await api.post('/projects/projects/', {
                                                                name: newSubName.trim(),
                                                                parent_project: project.id,
                                                                team: project.team,
                                                                visibility: project.visibility || 'TEAM_ONLY'
                                                            });
                                                            setNewSubName('');
                                                            setShowNewSubForm(false);
                                                            showToast('Sub-project created!', 'success');
                                                            fetchProjectDetails();
                                                        } catch (err) {
                                                            showToast(err.response?.data?.detail || 'Failed to create sub-project', 'error');
                                                        }
                                                    }}
                                                    className="flex gap-2 mb-4"
                                                >
                                                    <input
                                                        type="text"
                                                        value={newSubName}
                                                        onChange={e => setNewSubName(e.target.value)}
                                                        placeholder="Sub-project name..."
                                                        className="flex-1 px-3 py-1.5 border border-[#E3E6EB] rounded text-xs focus:border-[#3B54D6] outline-none"
                                                        required
                                                    />
                                                    <button type="submit" className="px-3 py-1.5 bg-[#3B54D6] text-white text-xs font-bold rounded hover:bg-[#4A62E0]">
                                                        Add
                                                    </button>
                                                </form>
                                            )}
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                {project.child_projects_details?.map(sub => (
                                                    <div key={sub.id} onClick={() => navigate(`/projects/${sub.id}`)} className="p-3 border border-[#E3E6EB] rounded-sm hover:border-[#3B54D6] cursor-pointer group transition-all">
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <div className="w-4 h-4 bg-[#3B54D6] rounded-[2px]" />
                                                            <span className="text-sm font-bold text-[#1B1F27] group-hover:text-[#3B54D6]">{sub.name}</span>
                                                        </div>
                                                        <p className="text-[10px] text-[#697180] uppercase font-bold tracking-wider">{sub.key || 'SUB'}</p>
                                                    </div>
                                                ))}
                                                {(!project.child_projects_details || project.child_projects_details.length === 0) && (
                                                    <p className="col-span-2 text-xs text-[#697180] italic py-2 text-center border border-dashed border-[#E3E6EB] rounded-sm">No sub-projects created yet.</p>
                                                )}
                                            </div>
                                        </section>

                                        {/* Activity Log */}
                                        <section className="bg-white border border-[#E3E6EB] p-6 rounded-sm">
                                            <div className="flex items-center justify-between mb-6">
                                                <h3 className="text-xs font-bold text-[#1B1F27] uppercase tracking-widest flex items-center gap-2">
                                                    <History size={14} className="text-[#3B54D6]" /> Recent Activity
                                                </h3>
                                                <button className="text-[#3B54D6] hover:underline text-xs font-bold">View full stream</button>
                                            </div>
                                            <div className="space-y-6">
                                                {auditLogs.slice(0, 10).map((log, idx) => (
                                                    <div key={log.id} className="flex gap-4 relative">
                                                        {idx !== auditLogs.slice(0, 10).length - 1 && (
                                                            <div className="absolute left-[11px] top-6 bottom-[-24px] w-[2px] bg-[#EEF0F4]" />
                                                        )}
                                                        <div className="w-6 h-6 rounded-full bg-[#EEF0F4] border-2 border-white flex items-center justify-center shrink-0 z-10">
                                                            <User size={12} className="text-[#4B5563]" />
                                                        </div>
                                                        <div className="flex-1 pb-1">
                                                            <div className="flex items-baseline justify-between gap-2">
                                                                <p className="text-sm text-[#1B1F27]">
                                                                    <span className="font-bold hover:text-[#3B54D6] cursor-pointer">
                                                                        {log.user_details?.username || 'System'}
                                                                    </span>
                                                                    <span className="text-[#4B5563] mx-1">
                                                                        {log.action === 'UPDATE_TASK' ? 'updated task' :
                                                                            log.action === 'CREATE_TASK' ? 'created task' :
                                                                                log.action.toLowerCase().replace('_', ' ')}
                                                                    </span>
                                                                    {log.details?.title && (
                                                                        <span className="font-medium text-[#3B54D6] hover:underline cursor-pointer">
                                                                            "{log.details.title}"
                                                                        </span>
                                                                    )}
                                                                </p>
                                                                <span className="text-[10px] font-bold text-[#697180] whitespace-nowrap uppercase">
                                                                    {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                </span>
                                                            </div>
                                                            <p className="text-[10px] text-[#697180] mt-1 flex items-center gap-1 uppercase tracking-wider font-bold">
                                                                {new Date(log.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                            </p>
                                                        </div>
                                                    </div>
                                                ))}
                                                {auditLogs.length === 0 && (
                                                    <div className="text-center py-10 opacity-60">
                                                        <History size={32} className="mx-auto text-[#E3E6EB] mb-2" />
                                                        <p className="text-xs text-[#697180]">No activity history yet.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </section>
                                    </div>

                                    <div className="space-y-8">
                                        <section>
                                            <div className="flex items-center justify-between mb-4">
                                                <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest">Details</h3>
                                                <button type="button" onClick={openSettings} aria-label="Edit project description" className="p-1 hover:bg-[#F6F7F9] rounded text-[#697180]"><Edit2 size={14} /></button>
                                            </div>
                                            <div className="space-y-4 text-sm bg-[#FBFBFC] border border-[#E3E6EB] p-4 rounded-sm">
                                                <div className="flex justify-between items-center">
                                                    <span className="text-[#59667E] font-medium">Lead</span>
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-5 h-5 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[8px] font-bold">
                                                            {project.created_by_details?.username?.[0].toUpperCase()}
                                                        </div>
                                                        <span className="font-bold text-[#1B1F27]">{project.created_by_details?.username}</span>
                                                    </div>
                                                </div>
                                                <div className="flex justify-between items-center">
                                                    <span className="text-[#59667E] font-medium">Category</span>
                                                    <span className="px-2 py-0.5 bg-[#E3E6EB] text-[#4B5563] rounded-sm text-[10px] font-bold uppercase">{project.category_details?.name || 'Software'}</span>
                                                </div>
                                                <div className="flex justify-between items-center">
                                                    <span className="text-[#59667E] font-medium">Visibility</span>
                                                    <select
                                                        value={project.visibility || 'TEAM_ONLY'}
                                                        onChange={async (e) => {
                                                            const visibility = e.target.value;
                                                            try {
                                                                await api.patch(`/projects/projects/${id}/set_visibility/`, { visibility });
                                                                setProject(prev => ({ ...prev, visibility }));
                                                                showToast(`Visibility updated to ${visibility}`, 'success');
                                                            } catch (err) {
                                                                showToast('Failed to update visibility', 'error');
                                                            }
                                                        }}
                                                        className="text-[10px] font-bold text-[#443B8E] uppercase bg-[#F0EDFB] px-2 py-1 rounded-sm border border-[#C0B6F2] outline-none cursor-pointer"
                                                    >
                                                        <option value="PRIVATE">PRIVATE</option>
                                                        <option value="TEAM_ONLY">TEAM ONLY</option>
                                                        <option value="PUBLIC">PUBLIC</option>
                                                    </select>
                                                </div>
                                            </div>
                                        </section>

                                        <section>
                                            <div className="flex items-center justify-between mb-4">
                                                <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest">Dependencies</h3>
                                                <button onClick={() => setShowManageDeps(m => !m)} className="text-[#3B54D6] hover:underline text-[11px] font-bold">
                                                    {showManageDeps ? 'Done' : 'Manage'}
                                                </button>
                                            </div>
                                            <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm space-y-3">
                                                {showManageDeps && (
                                                    <div className="flex gap-2 pb-2 border-b border-[#E3E6EB]">
                                                        <select
                                                            value={selectedDepId}
                                                            onChange={e => setSelectedDepId(e.target.value)}
                                                            className="flex-1 text-xs border border-[#E3E6EB] rounded px-2 py-1.5 bg-white outline-none focus:border-[#3B54D6]"
                                                        >
                                                            <option value="">Select project dependency...</option>
                                                            {allProjectsList
                                                                .filter(p => String(p.id) !== String(id) && !(project.dependencies_details || []).some(d => d.id === p.id))
                                                                .map(p => (
                                                                    <option key={p.id} value={p.id}>{p.name} ({p.key})</option>
                                                                ))}
                                                        </select>
                                                        <button
                                                            type="button"
                                                            disabled={!selectedDepId}
                                                            onClick={async () => {
                                                                if (!selectedDepId) return;
                                                                try {
                                                                    await api.post(`/projects/projects/${id}/toggle_dependency/`, { target_id: Number(selectedDepId), action: 'add' });
                                                                    setSelectedDepId('');
                                                                    showToast('Dependency added', 'success');
                                                                    fetchProjectDetails();
                                                                } catch (err) {
                                                                    showToast(err.response?.data?.error || 'Failed to add dependency', 'error');
                                                                }
                                                            }}
                                                            className="px-2.5 py-1 bg-[#3B54D6] text-white text-xs font-bold rounded hover:bg-[#4A62E0] disabled:opacity-40"
                                                        >
                                                            Add
                                                        </button>
                                                    </div>
                                                )}
                                                {project.dependencies_details?.length > 0 ? project.dependencies_details.map(dep => (
                                                    <div key={dep.id} className="flex items-center justify-between gap-2 text-sm group">
                                                        <div className="flex items-center gap-3 min-w-0 cursor-pointer" onClick={() => navigate(`/projects/${dep.id}`)}>
                                                            <div className="w-1.5 h-1.5 bg-amber-500 rounded-full shrink-0" />
                                                            <span className="font-medium text-[#1B1F27] group-hover:text-[#3B54D6] group-hover:underline truncate">{dep.name}</span>
                                                        </div>
                                                        {showManageDeps && (
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    try {
                                                                        await api.post(`/projects/projects/${id}/toggle_dependency/`, { target_id: dep.id, action: 'remove' });
                                                                        showToast('Dependency removed', 'success');
                                                                        fetchProjectDetails();
                                                                    } catch (err) {
                                                                        showToast('Failed to remove dependency', 'error');
                                                                    }
                                                                }}
                                                                className="text-[11px] font-bold text-[#C0442E] hover:underline shrink-0"
                                                            >
                                                                Remove
                                                            </button>
                                                        )}
                                                    </div>
                                                )) : (
                                                    <div className="text-center py-4">
                                                        <GitMerge size={24} className="text-[#E3E6EB] mx-auto mb-2 rotate-90" />
                                                        <p className="text-[11px] text-[#697180] italic">No active dependencies.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </section>

                                        <section className="bg-gradient-to-br from-[#3B54D6] to-[#2E42B4] p-4 rounded-sm text-white relative overflow-hidden group">
                                            <div className="relative z-10">
                                                <h4 className="font-bold text-sm mb-1">Try Atlas</h4>
                                                <p className="text-[11px] text-blue-100 mb-3 leading-snug">Connect your project goals with team performance.</p>
                                                <button className="text-[11px] font-bold bg-white text-[#3B54D6] px-3 py-1.5 rounded-sm hover:bg-blue-50 transition-colors">Learn more</button>
                                            </div>
                                            <PieChart size={80} className="absolute -right-4 -bottom-4 text-white/10 group-hover:scale-110 transition-transform duration-500" />
                                        </section>
                                    </div>
                                </div>
                            </div>
                        </div>
        </>
    );
}

