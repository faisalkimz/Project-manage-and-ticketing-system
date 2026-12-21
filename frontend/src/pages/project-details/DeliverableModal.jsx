const DeliverableModal = ({ X, handleCreateDeliverable, newDeliverable, project, setNewDeliverable, setShowDeliverableModal, showDeliverableModal }) => (
    <>
        {showDeliverableModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">New Deliverable</h3>
                                <button onClick={() => setShowDeliverableModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateDeliverable} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Name</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newDeliverable.name}
                                        onChange={e => setNewDeliverable({ ...newDeliverable, name: e.target.value })}
                                        placeholder="e.g. API Documentation"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Link to Milestone</label>
                                    <select
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] appearance-none bg-white"
                                        value={newDeliverable.milestone || ''}
                                        onChange={e => setNewDeliverable({ ...newDeliverable, milestone: e.target.value })}
                                    >
                                        <option value="">No Milestone</option>
                                        {project.milestones?.map(m => (
                                            <option key={m.id} value={m.id}>{m.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Due Date</label>
                                    <input
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newDeliverable.due_date}
                                        onChange={e => setNewDeliverable({ ...newDeliverable, due_date: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[100px]"
                                        value={newDeliverable.description}
                                        onChange={e => setNewDeliverable({ ...newDeliverable, description: e.target.value })}
                                        placeholder="Describe this output..."
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#026AA7] transition-colors">
                                        Create Deliverable
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
        }
    </>
);

export default DeliverableModal;
