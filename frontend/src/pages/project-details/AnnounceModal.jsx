const AnnounceModal = ({ Flag, X, handleCreateAnnouncement, newAnnounce, setNewAnnounce, setShowAnnounceModal, showAnnounceModal }) => (
    <>
        {showAnnounceModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <div className="flex items-center gap-2">
                                    <Flag size={18} className="text-[#3B54D6]" />
                                    <h3 className="font-bold text-[#1B1F27]">New Project Announcement</h3>
                                </div>
                                <button onClick={() => setShowAnnounceModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded transition-colors"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateAnnouncement} className="p-6 space-y-5">
                                <div>
                                    <label className="block text-[11px] font-bold text-[#697180] uppercase tracking-wider mb-2">Subject</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-4 py-2.5 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] transition-all"
                                        value={newAnnounce.title}
                                        onChange={e => setNewAnnounce({ ...newAnnounce, title: e.target.value })}
                                        placeholder="Summarize your announcement..."
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-[#697180] uppercase tracking-wider mb-2">Message</label>
                                    <textarea
                                        required
                                        className="w-full px-4 py-2.5 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[150px] resize-none transition-all"
                                        value={newAnnounce.content}
                                        onChange={e => setNewAnnounce({ ...newAnnounce, content: e.target.value })}
                                        placeholder="Enter the full message for your team..."
                                    />
                                </div>
                                <div className="flex items-center gap-2 py-1">
                                    <input
                                        type="checkbox"
                                        id="announce-pin"
                                        className="w-4 h-4 rounded text-[#3B54D6] focus:ring-[#3B54D6]"
                                        checked={newAnnounce.is_pinned}
                                        onChange={e => setNewAnnounce({ ...newAnnounce, is_pinned: e.target.checked })}
                                    />
                                    <label htmlFor="announce-pin" className="text-sm font-medium text-[#4B5563] cursor-pointer">Pin to top of list</label>
                                </div>
                                <div className="pt-2 flex gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowAnnounceModal(false)}
                                        className="flex-1 py-1.5 px-4 bg-[#EEF0F4] text-[#4B5563] font-bold rounded hover:bg-[#E3E6EB] transition-colors"
                                    >
                                        Discard
                                    </button>
                                    <button
                                        type="submit"
                                        className="flex-[2] py-2.5 px-4 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4] transition-all shadow-md active:scale-95"
                                    >
                                        Post Announcement
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
        }
    </>
);

export default AnnounceModal;
