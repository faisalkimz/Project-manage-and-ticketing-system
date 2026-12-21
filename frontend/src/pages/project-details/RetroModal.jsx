const RetroModal = ({ Loader2, Sparkles, X, activeSprintForRetro, handleAiGenerateRetro, handleCreateRetro, isGeneratingAiRetro, newRetro, setNewRetro, setShowRetroModal, showRetroModal }) => (
    <>
        {showRetroModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">Sprint Retrospective: {activeSprintForRetro?.name}</h3>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleAiGenerateRetro}
                                        disabled={isGeneratingAiRetro}
                                        className="px-2.5 py-1 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm hover:from-purple-700 hover:to-indigo-700 transition-all disabled:opacity-50"
                                        title="Generate retrospective based on sprint completion metrics"
                                    >
                                        {isGeneratingAiRetro ? <><Loader2 size={12} className="animate-spin" /> Analyzing...</> : <><Sparkles size={12} /> AI Auto-Fill</>}
                                    </button>
                                    <button onClick={() => setShowRetroModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                                </div>
                            </div>
                            <form onSubmit={handleCreateRetro} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">What went well?</label>
                                    <textarea
                                        required
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px] resize-none"
                                        value={newRetro.what_went_well}
                                        onChange={e => setNewRetro({ ...newRetro, what_went_well: e.target.value })}
                                        placeholder="Successes and wins..."
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">What could be improved?</label>
                                    <textarea
                                        required
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px] resize-none"
                                        value={newRetro.what_could_be_improved}
                                        onChange={e => setNewRetro({ ...newRetro, what_could_be_improved: e.target.value })}
                                        placeholder="Challenges and blockers..."
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Action Items</label>
                                    <textarea
                                        required
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px] resize-none"
                                        value={newRetro.action_items}
                                        onChange={e => setNewRetro({ ...newRetro, action_items: e.target.value })}
                                        placeholder="Tasks for next sprint..."
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#00875A] text-white font-bold rounded hover:bg-[#1F6B4A] transition-colors">
                                        Save Retrospective
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
        }
    </>
);

export default RetroModal;
