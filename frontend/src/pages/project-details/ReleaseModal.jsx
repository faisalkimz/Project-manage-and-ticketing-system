const ReleaseModal = ({ X, handleCreateRelease, newRelease, setNewRelease, setShowReleaseModal, showReleaseModal }) => (
    <>
        {showReleaseModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">New Release</h3>
                                <button onClick={() => setShowReleaseModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateRelease} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Release Name</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newRelease.name}
                                        onChange={e => setNewRelease({ ...newRelease, name: e.target.value })}
                                        placeholder="e.g. Q4 Platform Update"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Version Tag</label>
                                        <input
                                            type="text"
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newRelease.version}
                                            onChange={e => setNewRelease({ ...newRelease, version: e.target.value })}
                                            placeholder="e.g. v2.1.0"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Release Date</label>
                                        <input
                                            type="date"
                                            required
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newRelease.release_date}
                                            onChange={e => setNewRelease({ ...newRelease, release_date: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[100px] resize-none"
                                        value={newRelease.description}
                                        onChange={e => setNewRelease({ ...newRelease, description: e.target.value })}
                                        placeholder="What's included in this release?"
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4] transition-colors">
                                        Create Release
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
        }
    </>
);

export default ReleaseModal;
