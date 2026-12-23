import { Sparkles, Package, Circle, Users } from 'lucide-react';
import api from '../../services/api';
import { SkeletonList } from '../../components/Skeleton';

export function WorkloadAIBalance({ id, showToast, setViewMode, reportData, isLoadingReports, setGroupBy, workloadRecs, setWorkloadRecs, isBalancingWorkload, setIsBalancingWorkload, fetchProjectDetails, fetchReportData }) {
    return (
        <>
<div className="flex-1 p-8 overflow-y-auto">
                            <div className="max-w-4xl mx-auto space-y-8">
                                <div className="flex flex-wrap items-center justify-between gap-4">
                                    <h2 className="text-[20px] font-semibold text-[#1B1F27]">Resource Workload</h2>
                                    <div className="flex items-center gap-4">
                                        <button
                                            type="button"
                                            disabled={isBalancingWorkload}
                                            onClick={async () => {
                                                setIsBalancingWorkload(true);
                                                try {
                                                    const res = await api.post('/ai/balance-workload/', { project_id: id });
                                                    setWorkloadRecs(res.data);
                                                    showToast(res.data.summary || 'Workload analysis complete!', 'info');
                                                } catch (err) {
                                                    showToast('Failed to balance workload', 'error');
                                                } finally {
                                                    setIsBalancingWorkload(false);
                                                }
                                            }}
                                            className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                                        >
                                            <Sparkles size={13} /> {isBalancingWorkload ? 'Analyzing...' : 'AI Balance Workload'}
                                        </button>
                                        <div className="flex items-center gap-2">
                                            <div className="w-3 h-3 bg-[#2F9E63] rounded-full" />
                                            <span className="text-[10px] font-bold text-[#697180] uppercase">Capacity</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="w-3 h-3 bg-[#EEF0F4] rounded-full" />
                                            <span className="text-[10px] font-bold text-[#697180] uppercase">Available</span>
                                        </div>
                                    </div>
                                </div>
                                {workloadRecs && (
                                    <div className="bg-purple-50 border border-purple-200 rounded-lg p-5 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-sm font-bold text-purple-900 flex items-center gap-2">
                                                <Sparkles size={15} /> Predictive Reassignment Suggestions
                                            </h3>
                                            <button onClick={() => setWorkloadRecs(null)} className="text-xs text-purple-600 hover:underline">Dismiss</button>
                                        </div>
                                        <p className="text-xs text-purple-800">{workloadRecs.summary}</p>
                                        {workloadRecs.recommendations?.length > 0 && (
                                            <div className="space-y-2">
                                                {workloadRecs.recommendations.map((rec, rIdx) => (
                                                    <div key={rIdx} className="bg-white border border-purple-100 rounded p-3 flex items-center justify-between gap-3 text-xs">
                                                        <div>
                                                            <p className="font-bold text-[#1B1F27]">{rec.task_title}</p>
                                                            <p className="text-[#697180]">Move from <strong>{rec.from_username}</strong> → <strong>{rec.to_username}</strong> ({rec.reason})</p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                try {
                                                                    await api.patch(`/projects/tasks/${rec.task_id}/`, { assigned_to: rec.to_user_id });
                                                                    setWorkloadRecs(prev => ({
                                                                        ...prev,
                                                                        recommendations: prev.recommendations.filter((_, i) => i !== rIdx)
                                                                    }));
                                                                    showToast(`Reassigned to ${rec.to_username}`, 'success');
                                                                    fetchProjectDetails();
                                                                    fetchReportData();
                                                                } catch (err) {
                                                                    showToast('Reassignment failed', 'error');
                                                                }
                                                            }}
                                                            className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded font-bold shrink-0"
                                                        >
                                                            Apply
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                                {isLoadingReports ? (
                                    <div className="py-6"><SkeletonList items={3} /></div>
                                ) : (
                                    <div className="grid gap-6">
                                        {reportData.workload.map(u => (
                                            <div key={u.assigned_to__id} className="bg-white border border-[#E3E6EB] rounded-lg p-6 shadow-sm hover:shadow-md transition-shadow">
                                                <div className="flex items-start justify-between mb-6">
                                                    <div className="flex items-center gap-4">
                                                        <div className="w-12 h-12 bg-[#3B54D6] text-white rounded-full flex items-center justify-center text-[15px] font-semibold shadow-sm">
                                                            {u.assigned_to__username[0].toUpperCase()}
                                                        </div>
                                                        <div>
                                                            <h3 className="font-bold text-[#1B1F27] text-lg">{u.assigned_to__username}</h3>
                                                            <div className="flex items-center gap-3 mt-1 text-xs text-[#697180]">
                                                                <span className="flex items-center gap-1"><Package size={12} /> {u.total_tasks} Tasks</span>
                                                                <span className="flex items-center gap-1"><Circle size={8} className="fill-amber-400 text-amber-400" /> {u.open_tasks} Open</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="text-right">
                                                        <p className="text-[22px] font-semibold text-[#1B1F27]">{u.total_points || 0}</p>
                                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest">Story Points</p>
                                                    </div>
                                                </div>
                                                <div className="space-y-4">
                                                    <div className="flex items-center justify-between text-xs font-bold text-[#697180] uppercase">
                                                        <span>Completion Ratio</span>
                                                        <span>{(((u.total_tasks - u.open_tasks) / u.total_tasks) * 100 || 0).toFixed(0)}%</span>
                                                    </div>
                                                    <div className="h-3 bg-[#EEF0F4] rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full bg-[#2F9E63] transition-all duration-1000 shadow-[inset_0_1px_1px_rgba(0,0,0,0.1)]"
                                                            style={{ width: `${u.total_tasks > 0 ? ((u.total_tasks - u.open_tasks) / u.total_tasks) * 100 : 0}%` }}
                                                        />
                                                    </div>
                                                    <div className="flex items-center justify-between pt-2">
                                                        <div className="flex gap-4">
                                                            <div className="flex flex-col">
                                                                <span className="text-[10px] text-[#697180] uppercase font-bold">Planned</span>
                                                                <span className="text-sm font-bold text-[#1B1F27]">{u.total_points || 0} pts</span>
                                                            </div>
                                                            <div className="flex flex-col">
                                                                <span className="text-[10px] text-[#697180] uppercase font-bold">Remaining</span>
                                                                <span className="text-sm font-bold text-[#C0442E]">{u.open_points || 0} pts</span>
                                                            </div>
                                                        </div>
                                                        <button
                                                            onClick={() => { setViewMode('board'); setGroupBy('assignee'); }}
                                                            className="text-xs font-bold text-[#3B54D6] hover:underline"
                                                        >
                                                            View tasks
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                        {reportData.workload.length === 0 && (
                                            <div className="text-center py-20 bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                                <Users size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                                <p className="text-[#697180]">No workload data available for this project.</p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
        </>
    );
}

export function WorkloadResources({ project, tasks, setShowCapacityModal, timeEntries, workloadRows = [] }) {
    return (
        <>
<div className="flex-1 p-8 overflow-y-auto bg-[#F6F7F9]">
                            <div className="max-w-6xl mx-auto space-y-6">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-[20px] font-semibold text-[#1B1F27]">Workload & Resources</h2>
                                        <p className="text-sm text-[#697180]">Team capacity and task allocation across the project.</p>
                                    </div>
                                    <button
                                        onClick={() => setShowCapacityModal(true)}
                                        className="px-4 py-2 bg-white border border-[#E3E6EB] rounded text-sm font-bold text-[#1B1F27] hover:bg-[#FBFBFC]"
                                    >
                                        Manage Capacity
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {project.members_details?.map(member => {
                                        const memberTasks = tasks.filter(t => t.assigned_to === member.id);
                                        const openTasks = memberTasks.filter(t => t.status !== 'DONE');
                                        const totalPoints = memberTasks.reduce((acc, t) => acc + (t.story_points || 0), 0);
                                        const openPoints = openTasks.reduce((acc, t) => acc + (t.story_points || 0), 0);

                                        const memberTime = timeEntries.filter(e => e.user === member.id).reduce((acc, e) => acc + (e.duration_minutes || 0), 0);
                                        const workloadRow = workloadRows.find(row => row.assigned_to__id === member.id);
                                        const weeklyHours = Number(workloadRow?.capacity_hours ?? 40);
                                        const loggedHours = Number(workloadRow?.logged_hours ?? memberTime / 60);
                                        const utilization = Number(workloadRow?.utilization ?? (weeklyHours > 0 ? (loggedHours / weeklyHours) * 100 : 0));
                                        const overAllocated = Boolean(workloadRow?.over_allocated);
                                        const holidayDays = Number(workloadRow?.holiday_days || 0);

                                        return (
                                            <div key={member.id} className="bg-white border border-[#E3E6EB] rounded-lg p-6 shadow-sm hover:shadow-md transition-all">
                                                <div className="flex items-center gap-4 mb-6">
                                                    <div className="w-12 h-12 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[15px] font-semibold">
                                                        {member.username[0].toUpperCase()}
                                                    </div>
                                                    <div>
                                                        <h3 className="font-bold text-[#1B1F27]">{member.username}</h3>
                                                        <p className="text-xs text-[#697180] uppercase font-bold tracking-wider">{member.role_details?.name || 'Developer'}</p>
                                                    </div>
                                                </div>

                                                <div className="space-y-4">
                                                    <div className="flex justify-between items-end">
                                                        <div className="space-y-1">
                                                            <p className="text-[10px] font-bold text-[#697180] uppercase">Capacity Utilization</p>
                                                            <p className="text-[15px] font-semibold text-[#1B1F27]">{utilization.toFixed(0)}%</p>
                                                        </div>
                                                        <div className="text-right">
                                                            <p className="text-[10px] font-bold text-[#697180] uppercase tracking-wider">{loggedHours}h / {weeklyHours}h</p>
                                                            {holidayDays > 0 && (
                                                                <p className="text-[10px] font-semibold text-amber-600">{holidayDays} holiday day{holidayDays === 1 ? '' : 's'} this week</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="h-2 bg-[#EEF0F4] rounded-full overflow-hidden">
                                                        <div
                                                            className={`h-full transition-all duration-700 ${overAllocated ? 'bg-red-500' : utilization > 80 ? 'bg-amber-500' : 'bg-green-500'}`}
                                                            style={{ width: `${Math.min(utilization, 100)}%` }}
                                                        />
                                                    </div>
                                                    {overAllocated && (
                                                        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                                            Over-allocated by {(loggedHours - weeklyHours).toFixed(1)}h
                                                        </div>
                                                    )}

                                                    <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[#E3E6EB]">
                                                        <div>
                                                            <p className="text-[10px] font-bold text-[#697180] uppercase mb-1">Open Points</p>
                                                            <p className="text-[16px] font-semibold text-[#1B1F27]">{openPoints} / {totalPoints}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[10px] font-bold text-[#697180] uppercase mb-1">Tasks</p>
                                                            <p className="text-[16px] font-semibold text-[#1B1F27]">{openTasks.length} / {memberTasks.length}</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
        </>
    );
}

