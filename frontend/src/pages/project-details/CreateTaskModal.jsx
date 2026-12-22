const CreateTaskModal = ({ Check, PRESET_TAG_COLORS, Plus, RichTextEditor, richTextFiles = [], Sparkles, X, allUsers, availableTags, getIssueTypeIcon, handleCreateInlineTag, handleCreateTask, handleSaveAsTemplate, handleSuggestPriority, isCreatingTag, isSavingTemplate, isSuggestingPriority, isTaskModalOpen, newTagColor, newTagName, newTask, phases = [], project, selectedAssigneeIds, selectedTagIds, setIsTaskModalOpen, setNewTagColor, setNewTagName, setNewTask, setSelectedAssigneeIds, setSelectedTagIds, setShowInlineTagCreate, showInlineTagCreate, taskTemplates, tasks }) => (
    <>
        {isTaskModalOpen && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">Create Issue</h3>
                                <button onClick={() => setIsTaskModalOpen(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateTask} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto custom-scrollbar">
                                {taskTemplates.length > 0 && (
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Apply Task Template</label>
                                        <select
                                            defaultValue=""
                                            onChange={(e) => {
                                                const tpl = taskTemplates.find(t => String(t.id) === e.target.value);
                                                if (tpl) {
                                                    setNewTask(prev => ({
                                                        ...prev,
                                                        title: tpl.name,
                                                        description: tpl.description || '',
                                                        priority: tpl.priority || 'MEDIUM',
                                                        issue_type: tpl.issue_type || 'TASK',
                                                    }));
                                                }
                                            }}
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm bg-[#FBFBFC]"
                                        >
                                            <option value="" disabled>Select a template...</option>
                                            {taskTemplates.map(tpl => (
                                                <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Issue Type</label>
                                    <div className="flex gap-2">
                                        {['TASK', 'STORY', 'BUG', 'EPIC'].map(type => (
                                            <button
                                                key={type}
                                                type="button"
                                                onClick={() => setNewTask({ ...newTask, issue_type: type })}
                                                className={`flex-1 flex items-center justify-center gap-2 py-2 border rounded-sm transition-all ${newTask.issue_type === type ? 'border-[#3B54D6] bg-[#EAEDFB] text-[#3B54D6]' : 'border-[#E3E6EB] bg-white text-[#4B5563] hover:bg-[#F6F7F9]'}`}
                                            >
                                                {getIssueTypeIcon(type)}
                                                <span className="text-[11px] font-bold">{type}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Summary <span className="text-red-500">*</span></label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8]"
                                        value={newTask.title}
                                        onChange={e => setNewTask({ ...newTask, title: e.target.value })}
                                        placeholder="What needs to be done?"
                                        autoFocus
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="block text-xs font-bold text-[#697180] uppercase">Priority</label>
                                            <button
                                                type="button"
                                                onClick={handleSuggestPriority}
                                                disabled={isSuggestingPriority}
                                                className="text-[10px] text-purple-600 hover:text-purple-800 font-bold flex items-center gap-1 hover:underline"
                                            >
                                                <Sparkles size={11} className={isSuggestingPriority ? 'animate-spin' : ''} />
                                                {isSuggestingPriority ? 'Analyzing...' : 'AI Suggest'}
                                            </button>
                                        </div>
                                        <select
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8] bg-white"
                                            value={newTask.priority}
                                            onChange={e => setNewTask({ ...newTask, priority: e.target.value })}
                                        >
                                            <option value="LOW">Low</option>
                                            <option value="MEDIUM">Medium</option>
                                            <option value="HIGH">High</option>
                                            <option value="CRITICAL">Critical</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Story Points</label>
                                        <input
                                            type="number"
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8]"
                                            value={newTask.story_points}
                                            onChange={e => setNewTask({ ...newTask, story_points: parseInt(e.target.value) || 0 })}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Parent Task (Optional)</label>
                                    <select
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8] bg-white"
                                        value={newTask.parent_task || ''}
                                        onChange={e => setNewTask({ ...newTask, parent_task: e.target.value || null })}
                                    >
                                        <option value="">None</option>
                                        {tasks.filter(t => t.issue_type === 'EPIC' || !t.parent_task).map(t => (
                                            <option key={t.id} value={t.id}>{t.title}</option>
                                        ))}
                                    </select>
                                    <p className="text-[10px] text-[#697180] mt-1">Select an Epic or Parent task to link this issue.</p>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Phase (Optional)</label>
                                    <select
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8] bg-white"
                                        value={newTask.phase || ''}
                                        onChange={e => setNewTask({ ...newTask, phase: e.target.value ? Number(e.target.value) : null })}
                                    >
                                        <option value="">No phase</option>
                                        {phases.map(phase => (
                                            <option key={phase.id} value={phase.id}>{phase.name}</option>
                                        ))}
                                    </select>
                                    <p className="text-[10px] text-[#697180] mt-1">Optional. Assign this task to a project phase.</p>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description (Rich Text)</label>
                                    <RichTextEditor
                                        value={newTask.description || ''}
                                        onChange={val => setNewTask({ ...newTask, description: val })}
                                        members={project?.members_details || []}
                                        files={richTextFiles}
                                        placeholder="Add more details about this issue..."
                                        minHeight="90px"
                                        emptyText="No description yet."
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Assignees</label>
                                    <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto custom-scrollbar p-1">
                                        {allUsers.map(member => {
                                            const isSelected = selectedAssigneeIds.includes(member.id);
                                            return (
                                                <button
                                                    key={member.id}
                                                    type="button"
                                                    onClick={() => setSelectedAssigneeIds(prev =>
                                                        prev.includes(member.id) ? prev.filter(id => id !== member.id) : [...prev, member.id]
                                                    )}
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${
                                                        isSelected
                                                            ? 'bg-[#3B54D6] text-white border-[#3B54D6] shadow-xs'
                                                            : 'bg-white text-[#4B5563] border-[#E3E6EB] hover:border-[#3B54D6]'
                                                    }`}
                                                >
                                                    <div className="w-4 h-4 rounded-full bg-white/20 text-current flex items-center justify-center text-[9px]">
                                                        {member.username?.[0]?.toUpperCase()}
                                                    </div>
                                                    <span>{member.username}</span>
                                                    {isSelected && <Check size={11} />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <label className="block text-xs font-bold text-[#697180] uppercase">Labels / Tags</label>
                                        <button
                                            type="button"
                                            onClick={() => setShowInlineTagCreate(!showInlineTagCreate)}
                                            className="text-[11px] text-[#3B54D6] font-bold hover:underline flex items-center gap-1"
                                        >
                                            <Plus size={12} /> {showInlineTagCreate ? 'Cancel' : 'New Tag'}
                                        </button>
                                    </div>
                                    {availableTags.length > 0 && (
                                        <div className="flex flex-wrap gap-2 mb-2">
                                            {availableTags.map(tag => (
                                                <button
                                                    key={tag.id}
                                                    type="button"
                                                    onClick={() => setSelectedTagIds(prev =>
                                                        prev.includes(tag.id) ? prev.filter(t => t !== tag.id) : [...prev, tag.id]
                                                    )}
                                                    className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${selectedTagIds.includes(tag.id) ? 'text-white border-transparent' : 'bg-white text-[#4B5563] border-[#E3E6EB] hover:border-[#3B54D6]'}`}
                                                    style={selectedTagIds.includes(tag.id) ? { backgroundColor: tag.color || '#3B54D6', borderColor: tag.color || '#3B54D6' } : {}}
                                                >
                                                    {tag.name}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {showInlineTagCreate && (
                                        <div className="p-2.5 bg-[#FBFBFC] border border-[#E3E6EB] rounded-md space-y-2">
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
                                    )}
                                </div>

                                <div className="border-t border-[#E3E6EB] pt-4">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h4 className="text-xs font-bold text-[#1B1F27] uppercase">Project Template</h4>
                                            <p className="text-[11px] text-[#697180]">Save this board's structure and tasks as a reusable organization template.</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleSaveAsTemplate}
                                            disabled={isSavingTemplate}
                                            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-xs font-bold transition flex items-center gap-1.5"
                                        >
                                            <Sparkles size={13} className={isSavingTemplate ? 'animate-spin' : ''} />
                                            {isSavingTemplate ? 'Saving...' : 'Save as Template'}
                                        </button>
                                    </div>
                                </div>

                                <div className="pt-4 flex justify-end gap-2 border-t border-[#E3E6EB]">
                                    <button
                                        type="button"
                                        onClick={() => setIsTaskModalOpen(false)}
                                        className="px-4 py-2 text-sm font-bold text-[#4B5563] hover:bg-[#EEF0F4] rounded transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-4 py-2 bg-[#3B54D6] text-white rounded text-sm font-bold hover:bg-[#2E42B4] transition-colors"
                                    >
                                        Create
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
        }
    </>
);

export default CreateTaskModal;
