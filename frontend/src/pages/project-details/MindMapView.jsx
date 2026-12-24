
export function MindMapView({ project, tasks, setSelectedTask }) {
    return (
        <>
<div className="flex-1 overflow-auto p-8 bg-[#F6F7F9]">
                        <div className="max-w-5xl mx-auto">
                            <div className="flex flex-col items-center">
                                <div className="px-6 py-3 bg-[#3B54D6] text-white font-bold rounded-lg shadow-md mb-8">
                                    {project?.name || 'Project Mind Map'}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full">
                                    {['TODO', 'IN_PROGRESS', 'DONE'].map(statusKey => (
                                        <div key={statusKey} className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                                            <div className="text-xs font-bold uppercase text-[#697180] mb-3 pb-2 border-b border-[#E3E6EB]">
                                                {statusKey.replace('_', ' ')} ({tasks.filter(t => t.status === statusKey).length})
                                            </div>
                                            <div className="space-y-2">
                                                {tasks.filter(t => t.status === statusKey).map(t => (
                                                    <div
                                                        key={t.id}
                                                        onClick={() => setSelectedTask(t)}
                                                        className="p-2.5 bg-[#FBFBFC] hover:bg-[#EAEDFB] border border-[#E3E6EB] rounded cursor-pointer text-xs font-medium text-[#1B1F27] transition"
                                                    >
                                                        {t.title}
                                                    </div>
                                                ))}
                                                {tasks.filter(t => t.status === statusKey).length === 0 && (
                                                    <p className="text-[11px] text-[#697180] text-center py-2">No tasks</p>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
        </>
    );
}

