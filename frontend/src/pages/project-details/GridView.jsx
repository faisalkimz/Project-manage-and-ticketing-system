import { Layout } from 'lucide-react';

export function GridView({ project, tasks, setSelectedTask, setIsTaskModalOpen, availableTags, rootTasks, getIssueTypeIcon }) {
    return (
        <>
<div className="flex-1 p-6 overflow-y-auto">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                {(rootTasks.length > 0 ? rootTasks : tasks).length > 0 ? (rootTasks.length > 0 ? rootTasks : tasks).map(task => (
                                    <div key={task.id} onClick={() => setSelectedTask(task)} className="bg-white border border-[#E3E6EB] rounded-sm p-4 hover:shadow-md transition-shadow cursor-pointer">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-[10px] font-bold text-[#697180] uppercase tracking-wider">{task.key || `${project.key}-${task.id}`}</span>
                                            {getIssueTypeIcon(task.issue_type)}
                                        </div>
                                        {/* Tag chips in grid */}
                                        {(() => {
                                            const cardTags = (task.tags_details && task.tags_details.length > 0)
                                                ? task.tags_details
                                                : (task.tags || []).map(t => typeof t === 'object' ? t : availableTags.find(at => at.id === t)).filter(Boolean);
                                            if (!cardTags || cardTags.length === 0) return null;
                                            return (
                                                <div className="flex flex-wrap gap-1 items-center mb-2">
                                                    {cardTags.slice(0, 3).map(tag => (
                                                        <span
                                                            key={tag.id}
                                                            className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                                                            style={{ backgroundColor: tag.color || '#3B54D6' }}
                                                        >
                                                            {tag.name}
                                                        </span>
                                                    ))}
                                                    {cardTags.length > 3 && (
                                                        <span className="text-[10px] font-bold text-[#697180] bg-[#EEF0F4] px-1.5 py-0.5 rounded-full">
                                                            +{cardTags.length - 3}
                                                        </span>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        <h3 className="font-bold text-[#1B1F27] mb-4 min-h-[40px]">{task.title}</h3>
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="flex flex-wrap items-center gap-1">
                                                <span className={`px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase ${task.status === 'DONE' ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EAEDFB] text-[#3B54D6]'}`}>
                                                    {task.status}
                                                </span>
                                                {task.is_blocked && (
                                                    <span
                                                        className="px-1.5 py-0.5 rounded-sm text-[10px] font-bold uppercase bg-[#FBEAE7] text-[#9E3523] border border-[#FFBDAD]"
                                                        title="This task waits for another task"
                                                    >
                                                        Blocked
                                                    </span>
                                                )}
                                                {task.dependents_details?.length > 0 && (
                                                    <span
                                                        className="px-1.5 py-0.5 rounded-sm text-[10px] font-bold uppercase bg-[#FFF4E5] text-[#8A6218] border border-[#F0D8A8]"
                                                        title="Other tasks wait for this task"
                                                    >
                                                        Blocks {task.dependents_details.length}
                                                    </span>
                                                )}
                                            </span>
                                            {(() => {
                                                const cardAssignees = (task.assignees_details && task.assignees_details.length > 0)
                                                    ? task.assignees_details
                                                    : (task.assigned_to_details ? [task.assigned_to_details] : []);
                                                if (cardAssignees.length === 0) return null;
                                                return (
                                                    <div className="flex -space-x-1.5 items-center">
                                                        {cardAssignees.slice(0, 3).map((a, idx) => (
                                                            <div key={a.id || idx} className="w-6 h-6 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold ring-1 ring-white" title={a.username}>
                                                                {a.username?.[0]?.toUpperCase()}
                                                            </div>
                                                        ))}
                                                        {cardAssignees.length > 3 && (
                                                            <div className="w-6 h-6 rounded-full bg-[#EEF0F4] text-[#4B5563] flex items-center justify-center text-[9px] font-bold ring-1 ring-white">
                                                                +{cardAssignees.length - 3}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                )) : (
                                    <div className="col-span-full py-20 text-center bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                        <div className="w-16 h-16 bg-[#FBFBFC] rounded-full flex items-center justify-center mx-auto mb-4">
                                            <Layout size={32} className="text-[#E3E6EB]" />
                                        </div>
                                        <h3 className="text-[15px] font-semibold text-[#1B1F27] mb-2">No tasks found</h3>
                                        <p className="text-sm text-[#697180] mb-6 max-w-xs mx-auto">This project doesn't have any tasks in the grid yet. Start by creating a new issue.</p>
                                        <button
                                            onClick={() => setIsTaskModalOpen(true)}
                                            className="px-4 py-2 bg-[#3B54D6] text-white rounded text-sm font-bold hover:bg-[#2E42B4] transition-colors"
                                        >
                                            Create issue
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
        </>
    );
}

