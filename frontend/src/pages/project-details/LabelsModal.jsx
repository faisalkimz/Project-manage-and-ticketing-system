const LabelsModal = ({ Check, PRESET_TAG_COLORS, X, availableTags, getPriorityColor, handleCreateInlineTag, handleToggleTaskTag, handleUpdatePriority, isCreatingTag, newTagColor, newTagName, selectedTask, setNewTagColor, setNewTagName, setShowLabelsModal, showLabelsModal }) => (
    <>
        {showLabelsModal && selectedTask && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6 bg-black/40 backdrop-blur-xs" onClick={() => setShowLabelsModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-sm p-4 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto custom-scrollbar" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-semibold text-[#697180] uppercase">Labels & Tags</h3>
                                <button onClick={() => setShowLabelsModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded">
                                    <X size={16} className="text-[#697180]" />
                                </button>
                            </div>

                            {/* Tags in Labels Modal */}
                            <div>
                                <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-2">Task Tags</h4>
                                {availableTags.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5 mb-3">
                                        {availableTags.map(tag => {
                                            const isSelected = (selectedTask.tags_details && selectedTask.tags_details.some(t => t.id === tag.id)) ||
                                                (selectedTask.tags && selectedTask.tags.some(t => (typeof t === 'object' ? t.id : t) === tag.id));

                                            return (
                                                <button
                                                    key={tag.id}
                                                    type="button"
                                                    onClick={() => handleToggleTaskTag(selectedTask.id, tag.id)}
                                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition-all border ${
                                                        isSelected
                                                            ? 'text-white border-transparent shadow-xs'
                                                            : 'bg-white text-[#4B5563] border-[#E3E6EB] hover:border-[#3B54D6]'
                                                    }`}
                                                    style={isSelected ? { backgroundColor: tag.color || '#3B54D6' } : {}}
                                                >
                                                    {isSelected && <Check size={11} />}
                                                    <span>{tag.name}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p className="text-xs text-[#697180] italic mb-2">No tags available yet.</p>
                                )}

                                {/* Inline Create New Tag in Modal */}
                                <div className="p-2.5 bg-[#FBFBFC] border border-[#E3E6EB] rounded-md space-y-2">
                                    <p className="text-[11px] font-bold text-[#1B1F27]">Create Tag</p>
                                    <input
                                        type="text"
                                        placeholder="New tag name..."
                                        value={newTagName}
                                        onChange={(e) => setNewTagName(e.target.value)}
                                        className="w-full px-2.5 py-1 text-xs bg-white border border-[#E3E6EB] rounded outline-none focus:border-[#3B54D6]"
                                    />
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        {PRESET_TAG_COLORS.map(color => (
                                            <button
                                                key={color}
                                                type="button"
                                                onClick={() => setNewTagColor(color)}
                                                className={`w-5 h-5 rounded-full transition-transform flex items-center justify-center text-white ${
                                                    newTagColor === color ? 'scale-110 ring-2 ring-offset-1 ring-[#3B54D6]' : 'hover:scale-105'
                                                }`}
                                                style={{ backgroundColor: color }}
                                            >
                                                {newTagColor === color && <Check size={10} />}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="flex justify-end pt-1">
                                        <button
                                            type="button"
                                            disabled={isCreatingTag || !newTagName.trim()}
                                            onClick={handleCreateInlineTag}
                                            className="px-2.5 py-1 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-xs font-bold rounded disabled:opacity-50 transition"
                                        >
                                            {isCreatingTag ? 'Creating...' : 'Create'}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Priority in Labels Modal */}
                            <div className="pt-2 border-t border-[#E3E6EB]">
                                <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-2">Priority</h4>
                                <div className="space-y-1.5">
                                    {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((priority) => (
                                        <button
                                            key={priority}
                                            type="button"
                                            onClick={() => handleUpdatePriority(priority)}
                                            className="w-full flex items-center gap-3 p-2 rounded hover:opacity-90 transition-opacity text-white font-medium text-xs shadow-xs"
                                            style={{ backgroundColor: getPriorityColor(priority) }}
                                        >
                                            <span>{priority}</span>
                                            {selectedTask.priority === priority && <span className="ml-auto">✓</span>}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )
        }
    </>
);

export default LabelsModal;
