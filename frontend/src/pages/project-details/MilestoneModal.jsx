const MilestoneModal = ({ X, handleCreateMilestone, isRoadmapModalOpen, newMilestone, setIsRoadmapModalOpen, setNewMilestone }) => (
    <>
        {isRoadmapModalOpen && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">New Milestone</h3>
                                <button onClick={() => setIsRoadmapModalOpen(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateMilestone} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Title</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newMilestone.name}
                                        onChange={e => setNewMilestone({ ...newMilestone, name: e.target.value })}
                                        placeholder="e.g. Beta Launch"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Due Date</label>
                                    <input
                                        required
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newMilestone.due_date}
                                        onChange={e => setNewMilestone({ ...newMilestone, due_date: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[100px]"
                                        value={newMilestone.description}
                                        onChange={e => setNewMilestone({ ...newMilestone, description: e.target.value })}
                                        placeholder="What does this milestone achieve?"
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#026AA7] transition-colors">
                                        Create Milestone
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
        }
    </>
);

export default MilestoneModal;
