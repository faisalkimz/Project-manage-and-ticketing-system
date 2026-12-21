const DatesModal = ({ X, handleUpdateDates, handleUpdateTask, selectedTask, setShowDatesModal, setTempDueDate, setTempStartDate, showDatesModal, tempDueDate, tempStartDate }) => (
    <>
        {showDatesModal && selectedTask && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" onClick={() => setShowDatesModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-sm p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-[#697180] uppercase">Dates</h3>
                                <button onClick={() => setShowDatesModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded">
                                    <X size={16} className="text-[#697180]" />
                                </button>
                            </div>
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-xs font-semibold text-[#697180] mb-1 uppercase tracking-wider">Start Date</label>
                                    <input
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={tempStartDate || (selectedTask.start_date ? selectedTask.start_date.split('T')[0] : '')}
                                        onChange={(e) => setTempStartDate(e.target.value)}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-[#697180] mb-1 uppercase tracking-wider">Due Date</label>
                                    <input
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={tempDueDate || (selectedTask.due_date ? selectedTask.due_date.split('T')[0] : '')}
                                        onChange={(e) => setTempDueDate(e.target.value)}
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={handleUpdateDates}
                                        className="flex-1 px-4 py-2 bg-[#3B54D6] text-white rounded hover:bg-[#026AA7] transition-colors text-sm font-bold"
                                    >
                                        Save Dates
                                    </button>
                                    {(selectedTask.due_date || selectedTask.start_date) && (
                                        <button
                                            onClick={() => {
                                                handleUpdateTask(selectedTask.id, { due_date: null, start_date: null });
                                                setShowDatesModal(false);
                                                setTempDueDate('');
                                                setTempStartDate('');
                                            }}
                                            className="px-4 py-2 bg-[#EEF0F4] text-[#1B1F27] rounded hover:bg-[#FBEAE7] hover:text-[#9E3523] transition-colors text-sm font-bold"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )
        }
    </>
);

export default DatesModal;
