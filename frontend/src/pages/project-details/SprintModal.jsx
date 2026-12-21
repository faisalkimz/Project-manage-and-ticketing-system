const SprintModal = ({ X, handleCreateSprint, newSprint, setNewSprint, setShowSprintModal, showSprintModal }) => (
    <>
        {showSprintModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">Create Sprint</h3>
                                <button onClick={() => setShowSprintModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <div className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Sprint Name</label>
                                    <input
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newSprint.name}
                                        onChange={e => setNewSprint({ ...newSprint, name: e.target.value })}
                                        placeholder="e.g. Sprint 1"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Start Date</label>
                                        <input
                                            type="date"
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newSprint.start_date}
                                            onChange={e => setNewSprint({ ...newSprint, start_date: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">End Date</label>
                                        <input
                                            type="date"
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newSprint.end_date}
                                            onChange={e => setNewSprint({ ...newSprint, end_date: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Sprint Goal</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px]"
                                        value={newSprint.goal}
                                        onChange={e => setNewSprint({ ...newSprint, goal: e.target.value })}
                                        placeholder="What are we aiming for?"
                                    />
                                </div>
                                <button onClick={handleCreateSprint} className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4] transition-colors">
                                    Create
                                </button>
                            </div>
                        </div>
                    </div>
                )
        }
    </>
);

export default SprintModal;
