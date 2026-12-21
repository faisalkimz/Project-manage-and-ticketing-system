const TimeTrackingModal = ({ Clock, X, handleLogTime, newTimeEntry, project, setNewTimeEntry, setShowTimeModal, showTimeModal, tasks }) => (
    <>
        {showTimeModal && (
                    <div className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <div className="flex items-center gap-2">
                                    <Clock size={18} className="text-[#3B54D6]" />
                                    <h3 className="font-bold text-[#1B1F27]">Log Work</h3>
                                </div>
                                <button onClick={() => setShowTimeModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={(e) => { e.preventDefault(); handleLogTime(); }} className="p-6 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Issue / Task</label>
                                    <select
                                        required
                                        className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newTimeEntry.task}
                                        onChange={e => setNewTimeEntry({ ...newTimeEntry, task: e.target.value })}
                                    >
                                        <option value="">Select a task</option>
                                        {tasks.map(t => <option key={t.id} value={t.id}>[{t.key || `${project.key}-${t.id}`}] {t.title}</option>)}
                                    </select>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Duration (minutes)</label>
                                        <input
                                            required
                                            type="number"
                                            className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newTimeEntry.duration_minutes}
                                            onChange={e => setNewTimeEntry({ ...newTimeEntry, duration_minutes: parseInt(e.target.value) })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Start Time</label>
                                        <input
                                            required
                                            type="datetime-local"
                                            className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newTimeEntry.start_time}
                                            onChange={e => setNewTimeEntry({ ...newTimeEntry, start_time: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px] resize-none"
                                        value={newTimeEntry.description}
                                        onChange={e => setNewTimeEntry({ ...newTimeEntry, description: e.target.value })}
                                        placeholder="What did you work on?"
                                    />
                                </div>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        id="is-billable"
                                        checked={newTimeEntry.is_billable}
                                        onChange={e => setNewTimeEntry({ ...newTimeEntry, is_billable: e.target.checked })}
                                    />
                                    <label htmlFor="is-billable" className="text-xs font-bold text-[#4B5563] uppercase">Billable Time</label>
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2.5 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4] transition-all shadow-md">
                                        Log Time
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
        }
    </>
);

export default TimeTrackingModal;
