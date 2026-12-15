import { Flag, Plus, Calendar, Package, Check, Clock } from 'lucide-react';

export function RoadmapView({ project, tasks, setViewMode, setShowDeliverableModal, setIsRoadmapModalOpen, handleToggleDeliverable }) {
    return (
        <>
<div className="flex-1 overflow-y-auto p-8 bg-[#F6F7F9]">
                            <div className="max-w-5xl mx-auto">
                                {/* Roadmap Header Summary */}
                                <div className="bg-white rounded-lg border border-[#E3E6EB] p-8 shadow-sm mb-8 flex flex-col md:flex-row md:items-center justify-between gap-8 relative overflow-hidden">
                                    <div className="absolute top-0 right-0 w-64 h-64 bg-[#3B54D6]/5 rounded-full -mr-32 -mt-32" />
                                    <div className="relative z-10">
                                        <h1 className="text-[20px] font-semibold text-[#1B1F27] mb-2">Project Roadmap</h1>
                                        <p className="text-sm text-[#697180] max-w-md">Strategic milestones and key project outputs. Track progress across all major deliverables and objectives.</p>
                                    </div>

                                    <div className="flex items-center gap-12 relative z-10">
                                        <div className="text-center">
                                            <div className="text-[22px] font-semibold text-[#3B54D6]">
                                                {project.milestones?.filter(m => m.is_completed).length || 0} / {project.milestones?.length || 0}
                                            </div>
                                            <div className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mt-1">Milestones</div>
                                        </div>
                                        <div className="text-center">
                                            <div className="text-[22px] font-semibold text-[#00875A]">
                                                {project.deliverables?.filter(d => d.is_completed).length || 0}
                                            </div>
                                            <div className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mt-1">Delivered</div>
                                        </div>
                                        <div className="w-32">
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-[10px] font-bold text-[#697180]">PROGRESS</span>
                                                <span className="text-[10px] font-bold text-[#1B1F27]">{(project.task_stats?.percentage || 0).toFixed(0)}%</span>
                                            </div>
                                            <div className="h-2 bg-[#EEF0F4] rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-[#3B54D6] transition-all duration-1000"
                                                    style={{ width: `${project.task_stats?.percentage || 0}%` }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                    {/* Left: Milestones Timeline */}
                                    <div className="lg:col-span-2 space-y-6">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest flex items-center gap-2">
                                                <Flag size={14} className="text-[#3B54D6]" /> Milestones
                                            </h3>
                                            <button onClick={() => setIsRoadmapModalOpen(true)} className="text-xs font-bold text-[#3B54D6] hover:underline flex items-center gap-1">
                                                <Plus size={14} /> New Milestone
                                            </button>
                                        </div>

                                        <div className="bg-white rounded-lg border border-[#E3E6EB] overflow-hidden">
                                            {project.milestones && project.milestones.length > 0 ? (
                                                <div className="divide-y divide-[#E3E6EB]">
                                                    {project.milestones.map((m) => {
                                                        const milestoneTasks = tasks.filter(t => t.milestone === m.id);
                                                        const completedTasks = milestoneTasks.filter(t => t.status === 'DONE').length;
                                                        const progress = milestoneTasks.length > 0 ? (completedTasks / milestoneTasks.length) * 100 : 0;

                                                        return (
                                                            <div key={m.id} className="p-6 hover:bg-[#FBFBFC] transition-colors group">
                                                                <div className="flex justify-between items-start mb-4">
                                                                    <div className="flex items-center gap-3">
                                                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${m.is_completed ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EAEDFB] text-[#3B54D6]'}`}>
                                                                            <Flag size={16} />
                                                                        </div>
                                                                        <div>
                                                                            <h4 className="font-bold text-[#1B1F27]">{m.name}</h4>
                                                                            <div className="flex items-center gap-2 mt-0.5">
                                                                                <CalendarIcon size={12} className="text-[#697180]" />
                                                                                <span className="text-[10px] font-bold text-[#697180] uppercase tracking-wider">
                                                                                    {new Date(m.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                                                                </span>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                    <div className="text-right">
                                                                        <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${m.is_completed ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EEF0F4] text-[#697180]'}`}>
                                                                            {m.is_completed ? 'Completed' : 'Planned'}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                                <p className="text-sm text-[#697180] mb-4">{m.description}</p>

                                                                <div className="space-y-1.5">
                                                                    <div className="flex justify-between text-[10px] font-bold text-[#697180]">
                                                                        <span>OBJECTIVE PROGRESS</span>
                                                                        <span>{Math.round(progress)}%</span>
                                                                    </div>
                                                                    <div className="h-1.5 bg-[#EEF0F4] rounded-full overflow-hidden">
                                                                        <div
                                                                            className={`h-full transition-all duration-700 ${progress === 100 ? 'bg-[#00875A]' : 'bg-[#3B54D6]'}`}
                                                                            style={{ width: `${progress}%` }}
                                                                        />
                                                                    </div>
                                                                    <div className="flex justify-between text-[10px] text-[#697180] pt-1">
                                                                        <span>{completedTasks} of {milestoneTasks.length} tasks completed</span>
                                                                        <button onClick={() => {
                                                                            // Future: Filter tasks list by this milestone
                                                                            setViewMode('list');
                                                                        }} className="text-[#3B54D6] hover:underline font-bold">View Tasks</button>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <div className="p-12 text-center">
                                                    <Flag size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                                    <p className="text-[#697180]">Setting milestones helps keep the project on track.</p>
                                                    <button onClick={() => setIsRoadmapModalOpen(true)} className="mt-4 px-4 py-2 bg-[#3B54D6] text-white rounded font-bold text-sm">Add First Milestone</button>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Right: Deliverables & Stats */}
                                    <div className="space-y-6">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest flex items-center gap-2">
                                                <Package size={14} className="text-[#3B54D6]" /> Deliverables
                                            </h3>
                                            <button onClick={() => setShowDeliverableModal(true)} className="text-xs font-bold text-[#3B54D6] hover:underline flex items-center gap-1">
                                                <Plus size={14} /> New deliverable
                                            </button>
                                        </div>

                                        <div className="space-y-3">
                                            {project.deliverables?.map((d) => (
                                                <div key={d.id} className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
                                                    <div className={`absolute left-0 top-0 bottom-0 w-1 ${d.is_completed ? 'bg-[#00875A]' : 'bg-[#D08A2C]'}`} />
                                                    <div className="flex justify-between items-start mb-2">
                                                        <h4 className="text-sm font-bold text-[#1B1F27]">{d.name}</h4>
                                                        <button
                                                            onClick={() => handleToggleDeliverable(d.id, d.is_completed)}
                                                            className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${d.is_completed ? 'bg-[#00875A] border-[#00875A] text-white' : 'border-[#E3E6EB] bg-white group-hover:border-[#3B54D6]'}`}
                                                        >
                                                            {d.is_completed && <Check size={12} />}
                                                        </button>
                                                    </div>
                                                    <p className="text-xs text-[#697180] mb-3 line-clamp-2">{d.description}</p>
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#697180] uppercase">
                                                            <Clock size={10} />
                                                            {d.due_date ? new Date(d.due_date).toLocaleDateString() : 'TBD'}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                            {(!project.deliverables || project.deliverables.length === 0) && (
                                                <div className="bg-[#EEF0F4]/30 border-2 border-dashed border-[#E3E6EB] rounded-lg p-8 text-center">
                                                    <p className="text-xs text-[#697180]">Define concrete deliverables to measure project success.</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
        </>
    );
}

