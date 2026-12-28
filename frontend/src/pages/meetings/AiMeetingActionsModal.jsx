import { Check, ListTodo, Loader2, Sparkles, X } from 'lucide-react';

const AiMeetingActionsModal = ({
    show,
    onClose,
    loading,
    items,
    selected,
    setSelected,
    saving,
    onSave,
    meetingTitle,
}) => {
    if (!show) return null;

    const allSelected = items.length > 0 && selected.length === items.length;
    const toggle = (index) => {
        setSelected(prev =>
            prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]
        );
    };

    return (
        <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
            <div
                role="dialog"
                aria-modal="true"
                aria-label="AI meeting action item extractor"
                className="bg-white rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden border border-purple-100"
            >
                <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-gradient-to-r from-purple-50 to-indigo-50">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
                            <Sparkles size={18} />
                        </div>
                        <div>
                            <h3 className="font-bold text-[#1B1F27] text-base">AI Action Item Extractor</h3>
                            <p className="text-xs text-[#697180] truncate">
                                {meetingTitle ? `From: ${meetingTitle}` : 'Extract action items from meeting notes'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close action item extractor"
                        className="p-1 hover:bg-black/5 rounded"
                    >
                        <X size={18} className="text-[#697180]" />
                    </button>
                </div>

                <div className="p-5 max-h-[60vh] overflow-y-auto">
                    {loading ? (
                        <div className="py-8 flex items-center justify-center gap-2 text-sm text-[#697180]">
                            <Loader2 size={16} className="animate-spin" /> Reading meeting notes...
                        </div>
                    ) : items.length === 0 ? (
                        <div className="py-8 text-center text-sm text-[#697180]">
                            <ListTodo size={22} className="mx-auto text-[#C5CFF5] mb-2" />
                            No clear action items were found in these notes.
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between text-xs text-[#697180] px-1">
                                <span>Select action items to add to this meeting:</span>
                                <button
                                    type="button"
                                    onClick={() => setSelected(allSelected ? [] : items.map((_, i) => i))}
                                    className="text-purple-600 hover:underline font-semibold"
                                >
                                    {allSelected ? 'Deselect All' : 'Select All'}
                                </button>
                            </div>
                            {items.map((item, index) => {
                                const isSelected = selected.includes(index);
                                return (
                                    <label
                                        key={index}
                                        className={`p-3 rounded-lg border text-left cursor-pointer transition-all flex items-start gap-3 ${
                                            isSelected
                                                ? 'bg-purple-50/60 border-purple-300 ring-1 ring-purple-400'
                                                : 'bg-white border-[#E3E6EB] hover:bg-slate-50'
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggle(index)}
                                            className="mt-1 w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                                <h4 className="font-bold text-[#1B1F27] text-sm">{item.title}</h4>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {item.owner && (
                                                        <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-blue-50 text-blue-700">
                                                            {item.owner}
                                                        </span>
                                                    )}
                                                    {item.due_date && (
                                                        <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-amber-50 text-amber-800">
                                                            Due {item.due_date}
                                                        </span>
                                                    )}
                                                    <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-slate-100 text-slate-700">
                                                        {item.priority || 'MEDIUM'}
                                                    </span>
                                                </div>
                                            </div>
                                            {item.description && item.description !== item.title && (
                                                <p className="text-xs text-[#697180] leading-relaxed">{item.description}</p>
                                            )}
                                        </div>
                                    </label>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="p-4 border-t border-[#E3E6EB] flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between bg-[#FBFBFC]">
                    <p className="text-[11px] text-[#697180] flex items-center gap-1.5">
                        <Check size={13} /> Selected items are added to the meeting's action items field.
                    </p>
                    <div className="flex gap-2 justify-end">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={onSave}
                            disabled={saving || loading || selected.length === 0}
                            className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                        >
                            {saving ? (
                                <><Loader2 size={14} className="animate-spin" /> Saving...</>
                            ) : (
                                <>Add {selected.length} to Action Items</>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AiMeetingActionsModal;
