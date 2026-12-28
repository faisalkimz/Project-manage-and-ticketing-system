import { Check, ListTodo, Target } from 'lucide-react';

const AiProjectPlanModal = ({
    Loader2,
    SkeletonList,
    Sparkles,
    X,
    aiPlanDescription,
    aiProjectPlan,
    generateProjectPlan,
    handleAddPlanTasks,
    isAddingPlanTasks,
    isGeneratingPlan,
    selectedPlanTasks,
    setAiPlanDescription,
    setSelectedPlanTasks,
    setShowAiPlanModal,
    showAiPlanModal,
}) => {
    if (!showAiPlanModal) return null;

    const phases = aiProjectPlan?.phases || [];
    const allKeys = phases.flatMap((phase, pi) =>
        (phase.tasks || []).map((_, ti) => `${pi}-${ti}`)
    );
    const allSelected = allKeys.length > 0 && selectedPlanTasks.length === allKeys.length;

    const toggleTask = (key) => {
        setSelectedPlanTasks(prev =>
            prev.includes(key) ? prev.filter(item => item !== key) : [...prev, key]
        );
    };

    return (
        <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
            <div
                role="dialog"
                aria-modal="true"
                aria-label="AI project plan generator"
                className="bg-white rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden animate-scale-in border border-purple-100"
            >
                <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-gradient-to-r from-purple-50 to-indigo-50">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
                            <Sparkles size={18} />
                        </div>
                        <div>
                            <h3 className="font-bold text-[#1B1F27] text-base">AI Project Plan Generator</h3>
                            <p className="text-xs text-[#697180]">Turn a project description into a phased plan you can add to the board</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowAiPlanModal(false)}
                        aria-label="Close project plan"
                        className="p-1 hover:bg-black/5 rounded"
                    >
                        <X size={18} className="text-[#697180]" />
                    </button>
                </div>

                <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
                    <div>
                        <label htmlFor="ai-plan-description" className="block text-xs font-semibold text-[#1B1F27] mb-1.5">
                            Project description
                        </label>
                        <textarea
                            id="ai-plan-description"
                            rows={3}
                            value={aiPlanDescription}
                            onChange={e => setAiPlanDescription(e.target.value)}
                            placeholder="Describe the goal, users, main features and delivery needs..."
                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] resize-y"
                        />
                        <div className="mt-2 flex justify-end">
                            <button
                                type="button"
                                onClick={generateProjectPlan}
                                disabled={isGeneratingPlan || !aiPlanDescription.trim()}
                                className="px-3 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                            >
                                {isGeneratingPlan ? (
                                    <><Loader2 size={14} className="animate-spin" /> Generating plan...</>
                                ) : (
                                    <><Sparkles size={14} /> Generate plan</>
                                )}
                            </button>
                        </div>
                    </div>

                    {isGeneratingPlan && (
                        <div className="py-4"><SkeletonList items={3} /></div>
                    )}

                    {!isGeneratingPlan && aiProjectPlan && (
                        <div className="space-y-4">
                            <div className="p-3 rounded-lg bg-purple-50/60 border border-purple-100">
                                <p className="text-xs font-bold uppercase tracking-wide text-purple-800 mb-1">Plan summary</p>
                                <p className="text-sm text-[#1B1F27] leading-relaxed">{aiProjectPlan.summary}</p>
                                <p className="text-[11px] text-[#697180] mt-2">
                                    {aiProjectPlan.total_tasks} tasks · {aiProjectPlan.total_hours} estimated hours
                                    {aiProjectPlan.used_ai ? ' · Live AI' : ' · Built-in rules'}
                                </p>
                            </div>

                            {aiProjectPlan.milestones?.length > 0 && (
                                <div>
                                    <p className="text-xs font-bold text-[#1B1F27] mb-2 flex items-center gap-1.5">
                                        <Target size={14} /> Milestones
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {aiProjectPlan.milestones.map((milestone, idx) => (
                                            <div key={idx} className="p-2.5 rounded-lg border border-[#E3E6EB] bg-[#FBFBFC]">
                                                <p className="text-xs font-semibold text-[#1B1F27]">{milestone.title}</p>
                                                {milestone.description && (
                                                    <p className="text-[11px] text-[#697180] mt-0.5">{milestone.description}</p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center justify-between text-xs text-[#697180] px-1">
                                <span>Select plan tasks to add to this board:</span>
                                <button
                                    type="button"
                                    onClick={() => setSelectedPlanTasks(allSelected ? [] : allKeys)}
                                    className="text-purple-600 hover:underline font-semibold"
                                >
                                    {allSelected ? 'Deselect All' : 'Select All'}
                                </button>
                            </div>

                            <div className="space-y-4">
                                {phases.map((phase, pi) => (
                                    <div key={pi}>
                                        <div className="mb-2">
                                            <h4 className="text-sm font-bold text-[#1B1F27]">{phase.name}</h4>
                                            {phase.description && (
                                                <p className="text-[11px] text-[#697180]">{phase.description}</p>
                                            )}
                                        </div>
                                        <div className="space-y-2">
                                            {(phase.tasks || []).map((task, ti) => {
                                                const key = `${pi}-${ti}`;
                                                const isSelected = selectedPlanTasks.includes(key);
                                                return (
                                                    <label
                                                        key={key}
                                                        className={`p-3 rounded-lg border text-left cursor-pointer transition-all flex items-start gap-3 ${
                                                            isSelected
                                                                ? 'bg-purple-50/60 border-purple-300 ring-1 ring-purple-400'
                                                                : 'bg-white border-[#E3E6EB] hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={isSelected}
                                                            onChange={() => toggleTask(key)}
                                                            className="mt-1 w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
                                                        />
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex items-center justify-between gap-2 mb-1">
                                                                <h5 className="font-bold text-[#1B1F27] text-sm">{task.title}</h5>
                                                                <div className="flex items-center gap-1.5 shrink-0">
                                                                    <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-slate-100 text-slate-700">
                                                                        {task.priority || 'MEDIUM'}
                                                                    </span>
                                                                    {task.estimated_hours && (
                                                                        <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-purple-100 text-purple-800">
                                                                            {task.estimated_hours}h
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            {task.description && (
                                                                <p className="text-xs text-[#697180] leading-relaxed">{task.description}</p>
                                                            )}
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {!isGeneratingPlan && !aiProjectPlan && (
                        <div className="py-6 text-center text-sm text-[#697180]">
                            <ListTodo size={22} className="mx-auto text-[#C5CFF5] mb-2" />
                            Add a description and generate a plan with phases, milestones and tasks.
                        </div>
                    )}
                </div>

                <div className="p-4 border-t border-[#E3E6EB] flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between bg-[#FBFBFC]">
                    <p className="text-[11px] text-[#697180] flex items-center gap-1.5">
                        <Check size={13} /> New phases are created only for the tasks you add.
                    </p>
                    <div className="flex gap-2 justify-end">
                        <button
                            type="button"
                            onClick={() => setShowAiPlanModal(false)}
                            className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleAddPlanTasks}
                            disabled={isAddingPlanTasks || selectedPlanTasks.length === 0}
                            className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                        >
                            {isAddingPlanTasks ? (
                                <><Loader2 size={14} className="animate-spin" /> Adding to Board...</>
                            ) : (
                                <>Add {selectedPlanTasks.length} Tasks to Board</>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AiProjectPlanModal;
