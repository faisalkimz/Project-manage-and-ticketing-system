import { Plus, ChevronRight, ChevronDown } from 'lucide-react';
import api from '../../services/api';

export function ListView({ showToast, confirm, tasks, setSelectedTask, sprints, setShowSprintModal, fetchProjectDetails, handleUpdateTask, getIssueTypeIcon }) {
    return (
        <>
<div className="flex-1 flex flex-col p-6 overflow-hidden">
                        <div className="border border-[#E3E6EB] rounded-sm overflow-hidden flex flex-col bg-white">
                            <div className="bg-[#FBFBFC] border-b border-[#E3E6EB] flex items-center justify-between h-10 px-4">
                                <h3 className="text-xs font-bold text-[#697180] uppercase tracking-wider">Project Backlog</h3>
                                <button
                                    onClick={() => setShowSprintModal(true)}
                                    className="px-2 py-1 hover:bg-[#EEF0F4] rounded text-[11px] font-bold text-[#3B54D6] flex items-center gap-1.5 transition-colors"
                                >
                                    <Plus size={14} /> Create sprint
                                </button>
                            </div>

                            {/* Sprints List */}
                            <div className="flex-1 overflow-y-auto custom-scrollbar">
                                {sprints.filter(s => s.status !== 'COMPLETED').map(sprint => (
                                    <div key={sprint.id} className="border-b border-[#E3E6EB] bg-white group/sprint">
                                        <div className="bg-[#F6F7F9] px-4 py-2 flex items-center justify-between sticky top-0 z-20">
                                            <div className="flex items-center gap-3">
                                                <ChevronRight size={14} className="text-[#697180] group-hover/sprint:text-[#3B54D6]" />
                                                <span className="text-xs font-bold text-[#1B1F27]">{sprint.name}</span>
                                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${sprint.status === 'ACTIVE' ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EEF0F4] text-[#4B5563]'}`}>
                                                    {sprint.status}
                                                </span>
                                                <span className="text-[10px] text-[#697180]">{tasks.filter(t => t.sprint === sprint.id).length} issues</span>
                                                <span className="text-[10px] font-bold text-[#3B54D6] bg-[#EAEDFB] px-1.5 py-0.5 rounded">
                                                    {tasks.filter(t => t.sprint === sprint.id).reduce((sum, t) => sum + (t.story_points || 0), 0)} pts
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-4">
                                                <span className="text-[10px] text-[#697180] font-medium">{new Date(sprint.start_date).toLocaleDateString()} - {new Date(sprint.end_date).toLocaleDateString()}</span>
                                                {sprint.status === 'PLANNED' && (
                                                    <button onClick={async () => {
                                                        await api.post(`/projects/sprints/${sprint.id}/start_sprint/`);
                                                        fetchProjectDetails();
                                                    }} className="px-3 py-1 bg-[#3B54D6] text-white text-[10px] font-bold rounded hover:bg-[#2E42B4] transition-colors">
                                                        Start sprint
                                                    </button>
                                                )}
                                                {sprint.status === 'ACTIVE' && (
                                                    <button onClick={async () => {
                                                        const nextPlanned = sprints.find(s => s.status === 'PLANNED' && s.id !== sprint.id);
                                                        const ok = await confirm({
                                                            title: 'Complete Sprint & Auto-Rollover',
                                                            message: nextPlanned
                                                                ? `Complete "${sprint.name}" and automatically roll over unfinished tasks to "${nextPlanned.name}"?`
                                                                : `Complete "${sprint.name}" and move unfinished tasks back to the Backlog?`,
                                                            confirmText: 'Complete Sprint',
                                                            isDanger: false,
                                                        });
                                                        if (ok) {
                                                            const res = await api.post(`/projects/sprints/${sprint.id}/complete_sprint/`, {
                                                                rollover_to: nextPlanned ? 'next_sprint' : 'backlog'
                                                            });
                                                            showToast(
                                                                `Sprint completed! ${res.data.rolled_over_count} unfinished task(s) moved to ${res.data.target_sprint_name}.`,
                                                                'success'
                                                            );
                                                            fetchProjectDetails();
                                                        }
                                                    }} className="px-3 py-1 bg-[#F6F7F9] border border-[#E3E6EB] text-[#1B1F27] text-[10px] font-bold rounded hover:bg-[#EEF0F4]">
                                                        Complete sprint
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                        <div className="divide-y divide-[#F6F7F9]">
                                            {tasks.filter(t => t.sprint === sprint.id).map(task => (
                                                <div key={task.id} onClick={() => setSelectedTask(task)} className="px-10 py-2 flex items-center justify-between hover:bg-[#FBFBFC] cursor-pointer group/item">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        {getIssueTypeIcon(task.issue_type)}
                                                        <span className={`text-xs truncate group-hover/item:text-[#3B54D6] transition-colors ${task.status === 'DONE' ? 'line-through text-[#697180]' : 'text-[#1B1F27]'}`}>{task.title}</span>
                                                        {task.is_blocked && (
                                                            <span
                                                                className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold uppercase bg-[#FBEAE7] text-[#9E3523] border border-[#FFBDAD] shrink-0"
                                                                title="This task waits for another task"
                                                            >
                                                                Blocked
                                                            </span>
                                                        )}
                                                        {task.dependents_details?.length > 0 && (
                                                            <span
                                                                className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold uppercase bg-[#FFF4E5] text-[#8A6218] border border-[#F0D8A8] shrink-0"
                                                                title="Other tasks wait for this task"
                                                            >
                                                                Blocks {task.dependents_details.length}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-3 shrink-0" onClick={e => e.stopPropagation()}>
                                                        <select
                                                            value={task.story_points || 0}
                                                            onChange={e => handleUpdateTask(task.id, { story_points: Number(e.target.value) })}
                                                            className="text-[10px] font-bold bg-[#F6F7F9] border border-[#E3E6EB] rounded px-1.5 py-0.5 text-[#1B1F27] outline-none"
                                                            title="Story Points"
                                                        >
                                                            {[0, 1, 2, 3, 5, 8, 13, 21].map(pts => (
                                                                <option key={pts} value={pts}>{pts} pts</option>
                                                            ))}
                                                        </select>
                                                        <select
                                                            value={task.sprint || ''}
                                                            onChange={e => handleUpdateTask(task.id, { sprint: e.target.value ? Number(e.target.value) : null })}
                                                            className="text-[10px] font-medium bg-white border border-[#E3E6EB] rounded px-1.5 py-0.5 text-[#4B5563] outline-none"
                                                            title="Move to Sprint / Backlog"
                                                        >
                                                            <option value="">Backlog</option>
                                                            {sprints.filter(s => s.status !== 'COMPLETED').map(s => (
                                                                <option key={s.id} value={s.id}>{s.name}</option>
                                                            ))}
                                                        </select>
                                                        <div className={`w-5 h-5 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[9px] font-bold`}>
                                                            {task.assigned_to_details?.username?.[0].toUpperCase() || '?'}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                            {tasks.filter(t => t.sprint === sprint.id).length === 0 && (
                                                <div className="px-10 py-4 text-xs text-[#697180] italic">Drag items here or edit issues to plan this sprint.</div>
                                            )}
                                        </div>
                                    </div>
                                ))}

                                {/* Backlog (No Sprint) */}
                                <div className="bg-white">
                                    <div className="bg-[#EEF0F4] px-4 py-2 flex items-center justify-between sticky top-0 z-20">
                                        <div className="flex items-center gap-3">
                                            <ChevronDown size={14} className="text-[#697180]" />
                                            <span className="text-xs font-bold text-[#1B1F27]">Backlog</span>
                                            <span className="text-[10px] text-[#697180]">{tasks.filter(t => !t.sprint).length} issues</span>
                                            <span className="text-[10px] font-bold text-[#4B5563] bg-white px-1.5 py-0.5 rounded">
                                                {tasks.filter(t => !t.sprint).reduce((sum, t) => sum + (t.story_points || 0), 0)} pts
                                            </span>
                                        </div>
                                    </div>
                                    <div className="divide-y divide-[#F6F7F9]">
                                        {tasks.filter(t => !t.sprint).map(task => (
                                            <div key={task.id} onClick={() => setSelectedTask(task)} className="px-10 py-2 flex items-center justify-between hover:bg-[#FBFBFC] cursor-pointer group/item">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    {getIssueTypeIcon(task.issue_type)}
                                                    <span className="text-xs text-[#1B1F27] truncate group-hover/item:text-[#3B54D6] transition-colors">{task.title}</span>
                                                    {task.is_blocked && (
                                                        <span
                                                            className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold uppercase bg-[#FBEAE7] text-[#9E3523] border border-[#FFBDAD] shrink-0"
                                                            title="This task waits for another task"
                                                        >
                                                            Blocked
                                                        </span>
                                                    )}
                                                    {task.dependents_details?.length > 0 && (
                                                        <span
                                                            className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold uppercase bg-[#FFF4E5] text-[#8A6218] border border-[#F0D8A8] shrink-0"
                                                            title="Other tasks wait for this task"
                                                        >
                                                            Blocks {task.dependents_details.length}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-3 text-[10px] text-[#697180] font-bold shrink-0" onClick={e => e.stopPropagation()}>
                                                    <span className="uppercase">{task.priority}</span>
                                                    <select
                                                        value={task.story_points || 0}
                                                        onChange={e => handleUpdateTask(task.id, { story_points: Number(e.target.value) })}
                                                        className="text-[10px] font-bold bg-[#F6F7F9] border border-[#E3E6EB] rounded px-1.5 py-0.5 text-[#1B1F27] outline-none"
                                                        title="Story Points"
                                                    >
                                                        {[0, 1, 2, 3, 5, 8, 13, 21].map(pts => (
                                                            <option key={pts} value={pts}>{pts} pts</option>
                                                        ))}
                                                    </select>
                                                    <select
                                                        value={task.sprint || ''}
                                                        onChange={e => handleUpdateTask(task.id, { sprint: e.target.value ? Number(e.target.value) : null })}
                                                        className="text-[10px] font-medium bg-white border border-[#E3E6EB] rounded px-1.5 py-0.5 text-[#3B54D6] outline-none"
                                                        title="Assign to Sprint"
                                                    >
                                                        <option value="">Backlog</option>
                                                        {sprints.filter(s => s.status !== 'COMPLETED').map(s => (
                                                            <option key={s.id} value={s.id}>Move to {s.name}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
        </>
    );
}

