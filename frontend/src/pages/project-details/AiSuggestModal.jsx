const AiSuggestModal = ({ Loader2, SkeletonList, Sparkles, X, aiSuggestedTasks, handleAddSelectedAiTasks, handleOpenAiSuggest, isAddingAiTasks, isSuggestingTasks, selectedAiTaskIndices, setSelectedAiTaskIndices, setShowAiSuggestModal, showAiSuggestModal }) => (
    <>
        {showAiSuggestModal && (
                <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-xl overflow-hidden animate-scale-in border border-purple-100">
                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-gradient-to-r from-purple-50 to-indigo-50">
                            <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
                                    <Sparkles size={18} />
                                </div>
                                <div>
                                    <h3 className="font-bold text-[#1B1F27] text-base">AI Sprint Planner & Suggester</h3>
                                    <p className="text-xs text-[#697180]">Intelligently recommend tasks based on your project goals</p>
                                </div>
                            </div>
                            <button onClick={() => setShowAiSuggestModal(false)} className="p-1 hover:bg-black/5 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>

                        <div className="p-5">
                            {isSuggestingTasks ? (
                                <div className="py-6"><SkeletonList items={3} /></div>
                            ) : aiSuggestedTasks.length === 0 ? (
                                <div className="py-8 text-center text-sm text-[#697180]">
                                    No suggestions generated. Click retry to generate again.
                                    <div className="mt-3">
                                        <button onClick={handleOpenAiSuggest} className="px-3 py-1.5 bg-purple-600 text-white rounded text-xs font-bold">
                                            Retry
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                                    <div className="flex items-center justify-between text-xs text-[#697180] px-1 pb-1">
                                        <span>Select recommendations to populate into board:</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (selectedAiTaskIndices.length === aiSuggestedTasks.length) {
                                                    setSelectedAiTaskIndices([]);
                                                } else {
                                                    setSelectedAiTaskIndices(aiSuggestedTasks.map((_, i) => i));
                                                }
                                            }}
                                            className="text-purple-600 hover:underline font-semibold"
                                        >
                                            {selectedAiTaskIndices.length === aiSuggestedTasks.length ? 'Deselect All' : 'Select All'}
                                        </button>
                                    </div>

                                    {aiSuggestedTasks.map((task, idx) => {
                                        const isSelected = selectedAiTaskIndices.includes(idx);
                                        return (
                                            <div
                                                key={idx}
                                                onClick={() => {
                                                    setSelectedAiTaskIndices(prev =>
                                                        prev.includes(idx) ? prev.filter(i => i !== idx) : [...prev, idx]
                                                    );
                                                }}
                                                className={`p-3 rounded-lg border text-left cursor-pointer transition-all flex items-start gap-3 ${
                                                    isSelected ? 'bg-purple-50/60 border-purple-300 ring-1 ring-purple-400' : 'bg-white border-[#E3E6EB] hover:bg-slate-50'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={isSelected}
                                                    onChange={() => {}}
                                                    className="mt-1 w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
                                                />
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-2 mb-1">
                                                        <h4 className="font-bold text-[#1B1F27] text-sm truncate">{task.title}</h4>
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-slate-100 text-slate-700">
                                                                {task.priority || 'MEDIUM'}
                                                            </span>
                                                            {task.estimated_hours && (
                                                                <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-purple-100 text-purple-800">
                                                                    {task.estimated_hours} pts
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <p className="text-xs text-[#697180] leading-relaxed">{task.description}</p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            <div className="pt-5 mt-4 border-t border-[#E3E6EB] flex items-center justify-between">
                                <button
                                    onClick={() => handleOpenAiSuggest()}
                                    disabled={isSuggestingTasks}
                                    className="px-3 py-2 text-xs font-semibold text-purple-700 hover:bg-purple-50 rounded flex items-center gap-1.5"
                                >
                                    <Sparkles size={14} /> Re-generate
                                </button>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowAiSuggestModal(false)}
                                        className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleAddSelectedAiTasks}
                                        disabled={isAddingAiTasks || selectedAiTaskIndices.length === 0}
                                        className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                                    >
                                        {isAddingAiTasks ? (
                                            <><Loader2 size={14} className="animate-spin" /> Adding to Board...</>
                                        ) : (
                                            <>Add {selectedAiTaskIndices.length} Tasks to Board</>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )
        }
    </>
);

export default AiSuggestModal;
