import { Archive, ArrowRight, RotateCcw, Sliders } from 'lucide-react';
const TaskDetailModal = ({ BookmarkPlus, Check, CheckSquare, Clock, Copy, Flag, GitMerge, Loader2, PRESET_TAG_COLORS, Paperclip, Plus, Repeat, RichTextEditor, richTextFiles = [], Sparkles, Star, Tag, Trash2, TrendingUp, Users, X, activeTimer, aiSummary, allUsers, api, assigneeSearchQuery, auditLogs, availableTags, checklistItems, columns, comments, customFieldDefs, dependencyResults = [], dependencySearch, elapsedTime, fetchProjectDetails, formatTime, getPriorityColor, handleAddChecklistItem, handleAddDependency, handleAddSubtask, handleAiBreakdownSubtasks, handleCreateInlineTag, handleDeleteCard, handleDeleteChecklistItem, handleDependencySearchChange, handleDuplicateTask, handleGenerateTaskSummary, handleMoveCard, handleOpenDependencyLinker, handlePostComment, handleRemoveDependency, handleToggleAssignee, handleToggleChecklistItem, handleToggleSubtaskStatus, handleToggleTaskArchive, handleToggleTaskTag, handleUpdateTask, isAiBreakingDown, isCreatingTag, isDuplicatingTask, isSearchingDependencies, isSummarizingTask, navigate, newChecklistText, newComment, newSubtaskTitle, newTagColor, newTagName, phases = [], project, replyText, replyingTo, selectedTask, setAiSummary, setAssigneeSearchQuery, setNewChecklistText, setNewComment, setNewSubtaskTitle, setNewTagColor, setNewTagName, setReplyText, setReplyingTo, setSelectedTask, setShowAssigneeDropdown, setShowAttachmentModal, setShowDatesModal, setShowDependencyInput, setShowInlineTagCreate, setShowLabelsModal, setShowMembersModal, setShowSubtaskInput, setTaskTemplates, showAssigneeDropdown, showDependencyInput, showInlineTagCreate, showSubtaskInput, showToast, startTimer, stopTimer, tasks, user }) => (
    <>
        {selectedTask && (
                    <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-12 overflow-y-auto" onClick={() => setSelectedTask(null)}>
                        <div className="bg-[#F6F7F9] rounded-lg w-full max-w-3xl mb-12 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                            {/* Modal Header */}
                            <div className="p-6">
                                <div className="flex items-start gap-3">
                                    <span className="mt-2 text-xs font-bold text-[#3B54D6] tabular whitespace-nowrap">
                                        {selectedTask.key || `${project?.key || 'TASK'}-${selectedTask.id}`}
                                    </span>
                                    <div className="mt-1">
                                        <select
                                            className="bg-transparent border-none outline-none cursor-pointer hover:bg-white rounded p-1 transition-colors"
                                            value={selectedTask.issue_type}
                                            onChange={(e) => handleUpdateTask(selectedTask.id, { issue_type: e.target.value })}
                                        >
                                            <option value="TASK">Task</option>
                                            <option value="STORY">User Story</option>
                                            <option value="BUG">Bug</option>
                                            <option value="EPIC">Epic</option>
                                            <option value="FEATURE">Feature Request</option>
                                        </select>
                                    </div>
                                    <div className="flex-1">
                                        <input
                                            type="text"
                                            className="w-full text-xl font-semibold text-[#1B1F27] bg-transparent border-none outline-none px-2 -ml-2 py-1 rounded hover:bg-white focus:bg-white"
                                            value={selectedTask.title}
                                            onChange={(e) => handleUpdateTask(selectedTask.id, { title: e.target.value })}
                                        />
                                        <div className="flex items-center gap-2 mt-1 px-2">
                                            <span className="text-sm text-[#697180]">in list</span>
                                            <select
                                                className="text-sm font-medium text-[#1B1F27] bg-transparent underline cursor-pointer outline-none hover:bg-[#EEF0F4] rounded px-1"
                                                value={selectedTask.status}
                                                onChange={(e) => handleMoveCard(selectedTask.id, e.target.value)}
                                            >
                                                {columns.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                                            </select>
                                            {selectedTask.is_blocked && (
                                                <span
                                                    className="px-1.5 py-0.5 bg-[#FBEAE7] text-[#9E3523] border border-[#FFBDAD] rounded text-[10px] font-bold uppercase"
                                                    title="This task waits for another task"
                                                >
                                                    Blocked
                                                </span>
                                            )}
                                            {selectedTask.dependents_details?.length > 0 && (
                                                <span
                                                    className="px-1.5 py-0.5 bg-[#FFF4E5] text-[#8A6218] border border-[#F0D8A8] rounded text-[10px] font-bold uppercase"
                                                    title="Other tasks wait for this task"
                                                >
                                                    Blocks {selectedTask.dependents_details.length}
                                                </span>
                                            )}
                                            <div className="h-4 w-px bg-[#E3E6EB] mx-1" />
                                            <div className="flex items-center gap-1 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded px-2 py-0.5 cursor-pointer transition-colors group" title="Story Points">
                                                <TrendingUp size={12} className="text-[#697180]" />
                                                <input
                                                    type="number"
                                                    className="w-8 bg-transparent text-xs font-bold text-[#1B1F27] outline-none"
                                                    value={selectedTask.story_points || 0}
                                                    onChange={(e) => handleUpdateTask(selectedTask.id, { story_points: parseInt(e.target.value) || 0 })}
                                                />
                                                <span className="text-[10px] font-bold text-[#697180] group-hover:block hidden">Points</span>
                                            </div>
                                            <div className="flex items-center gap-1 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded px-2 py-0.5 cursor-pointer transition-colors group" title="Estimated Hours">
                                                <Clock size={12} className="text-[#697180]" />
                                                <input
                                                    type="number"
                                                    step="0.5"
                                                    className="w-10 bg-transparent text-xs font-bold text-[#1B1F27] outline-none"
                                                    value={selectedTask.estimated_hours || 0}
                                                    onChange={(e) => handleUpdateTask(selectedTask.id, { estimated_hours: parseFloat(e.target.value) || 0 })}
                                                />
                                                <span className="text-[10px] font-bold text-[#697180]">hrs</span>
                                            </div>
                                        </div>
                                    </div>
                                    <button onClick={() => setSelectedTask(null)} className="p-2 hover:bg-[#E3E6EB] rounded transition-colors">
                                        <X size={20} className="text-[#697180]" />
                                    </button>
                                </div>
                            </div>

                            {selectedTask.is_archived && (
                                <div className="mx-6 mb-4 p-3 bg-[#FFF8E6] border border-[#F0D8A8] rounded-lg text-xs text-[#7A5B16] flex items-center justify-between gap-3">
                                    <span>This task is archived. It is hidden from the board until you unarchive it.</span>
                                    <button
                                        type="button"
                                        onClick={() => handleToggleTaskArchive(selectedTask.id, false)}
                                        className="px-2.5 py-1 bg-[#7A5B16] hover:opacity-90 text-white rounded font-bold flex items-center gap-1 shrink-0"
                                    >
                                        <RotateCcw size={12} /> Unarchive
                                    </button>
                                </div>
                            )}

                            {/* Linked Support Ticket Origin (US-015 / US-016) */}
                            {selectedTask.source_ticket_number && (
                                <div className="mx-6 mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between shadow-sm">
                                    <span className="flex items-center gap-2 font-bold">
                                        <span className="px-1.5 py-0.5 bg-amber-200/80 text-amber-900 rounded text-[10px] font-bold">🎫 Ticket Origin</span>
                                        <span>Source: #{selectedTask.source_ticket_number} {selectedTask.source_ticket_title ? `— ${selectedTask.source_ticket_title}` : ''}</span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => navigate(`/tickets/${selectedTask.source_ticket_id}`)}
                                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold transition flex items-center gap-1 shadow-sm"
                                    >
                                        Open Ticket <ArrowRight size={12} />
                                    </button>
                                </div>
                            )}

                            <div className="flex gap-4 px-6 pb-6">
                                {/* Main Content */}
                                <div className="flex-1 space-y-6">
                                    {/* Assignees & Priority Info Row */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-white rounded-lg border border-[#E3E6EB] shadow-xs">
                                        {/* Multi-Assignee Section */}
                                        <div>
                                            <div className="flex items-center justify-between mb-2">
                                                <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider flex items-center gap-1.5">
                                                    <Users size={14} className="text-[#697180]" /> Assignees
                                                </h4>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowAssigneeDropdown(!showAssigneeDropdown)}
                                                    className="text-xs text-[#3B54D6] hover:text-[#2E42B4] font-bold flex items-center gap-1 transition-colors"
                                                >
                                                    <Plus size={13} /> {showAssigneeDropdown ? 'Close' : 'Manage'}
                                                </button>
                                            </div>

                                            {/* Stacked Avatar Circles of Selected Assignees */}
                                            {(() => {
                                                const currentAssignees = (selectedTask.assignees_details && selectedTask.assignees_details.length > 0)
                                                    ? selectedTask.assignees_details
                                                    : (selectedTask.assigned_to_details ? [selectedTask.assigned_to_details] : []);

                                                return (
                                                    <div className="flex items-center gap-2">
                                                        {currentAssignees.length > 0 ? (
                                                            <div className="flex -space-x-2 items-center">
                                                                {currentAssignees.map((assignee, idx) => (
                                                                    <div
                                                                        key={assignee.id || idx}
                                                                        title={assignee.username}
                                                                        className="w-8 h-8 rounded-full border-2 border-white bg-[#3B54D6] text-white flex items-center justify-center text-xs font-bold ring-1 ring-[#E3E6EB] shadow-xs"
                                                                    >
                                                                        {assignee.username?.[0]?.toUpperCase() || '?'}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-[#697180] italic">Unassigned</span>
                                                        )}

                                                        <button
                                                            type="button"
                                                            onClick={() => setShowAssigneeDropdown(!showAssigneeDropdown)}
                                                            className="w-7 h-7 rounded-full border border-dashed border-[#E3E6EB] hover:border-[#3B54D6] flex items-center justify-center text-[#697180] hover:text-[#3B54D6] transition-colors"
                                                            title="Add or remove assignees"
                                                        >
                                                            <Plus size={14} />
                                                        </button>
                                                    </div>
                                                );
                                            })()}

                                            {/* Dropdown Multi-Select for Assignees */}
                                            {showAssigneeDropdown && (
                                                <div className="mt-3 p-3 bg-[#FBFBFC] border border-[#E3E6EB] rounded-md shadow-sm animate-in fade-in slide-in-from-top-1">
                                                    <input
                                                        type="text"
                                                        placeholder="Search project members..."
                                                        value={assigneeSearchQuery}
                                                        onChange={(e) => setAssigneeSearchQuery(e.target.value)}
                                                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E3E6EB] rounded outline-none focus:border-[#3B54D6] mb-2"
                                                    />
                                                    <div className="max-h-44 overflow-y-auto space-y-1 custom-scrollbar">
                                                        {allUsers
                                                            .filter(u => u.username.toLowerCase().includes(assigneeSearchQuery.toLowerCase()))
                                                            .map(member => {
                                                                const isAssigned = (selectedTask.assignees_details && selectedTask.assignees_details.some(a => a.id === member.id)) ||
                                                                    (selectedTask.assignees && selectedTask.assignees.some(a => (typeof a === 'object' ? a.id : a) === member.id)) ||
                                                                    selectedTask.assigned_to === member.id;

                                                                return (
                                                                    <button
                                                                        key={member.id}
                                                                        type="button"
                                                                        onClick={() => handleToggleAssignee(member.id)}
                                                                        className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors ${
                                                                            isAssigned ? 'bg-[#EAEDFB] text-[#3B54D6] font-bold' : 'hover:bg-white text-[#1B1F27]'
                                                                        }`}
                                                                    >
                                                                        <div className="flex items-center gap-2">
                                                                            <div className="w-6 h-6 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold">
                                                                                {member.username?.[0]?.toUpperCase() || '?'}
                                                                            </div>
                                                                            <span>{member.username}</span>
                                                                        </div>
                                                                        <div className={`w-4 h-4 rounded border flex items-center justify-center ${
                                                                            isAssigned ? 'bg-[#3B54D6] border-[#3B54D6] text-white' : 'border-[#E3E6EB] bg-white'
                                                                        }`}>
                                                                            {isAssigned && <Check size={11} />}
                                                                        </div>
                                                                    </button>
                                                                );
                                                            })}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {/* Priority Section */}
                                        <div>
                                            <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                                <Flag size={14} className="text-[#697180]" /> Priority
                                            </h4>
                                            <div className="flex items-center gap-2">
                                                <select
                                                    className="px-2.5 py-1 rounded text-xs font-bold text-white outline-none cursor-pointer shadow-xs"
                                                    style={{ backgroundColor: getPriorityColor(selectedTask.priority) }}
                                                    value={selectedTask.priority || 'MEDIUM'}
                                                    onChange={(e) => handleUpdateTask(selectedTask.id, { priority: e.target.value })}
                                                >
                                                    <option value="LOW" className="text-black bg-white">Low</option>
                                                    <option value="MEDIUM" className="text-black bg-white">Medium</option>
                                                    <option value="HIGH" className="text-black bg-white">High</option>
                                                    <option value="CRITICAL" className="text-black bg-white">Critical</option>
                                                </select>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Phase Section */}
                                    <div className="p-4 bg-white rounded-lg border border-[#E3E6EB] shadow-xs">
                                        <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                            <Flag size={14} className="text-[#697180]" /> Phase
                                        </h4>
                                        <div className="flex items-center gap-2">
                                            <select
                                                className="px-2.5 py-1 rounded text-xs font-bold border border-[#E3E6EB] bg-white text-[#1B1F27] outline-none cursor-pointer"
                                                value={selectedTask.phase && typeof selectedTask.phase === 'object' ? selectedTask.phase.id : (selectedTask.phase || '')}
                                                onChange={(e) => handleUpdateTask(selectedTask.id, { phase: e.target.value ? Number(e.target.value) : null })}
                                            >
                                                <option value="">No phase</option>
                                                {phases.map(phase => (
                                                    <option key={phase.id} value={phase.id}>{phase.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    {/* Tags Section */}
                                    <div className="p-4 bg-white rounded-lg border border-[#E3E6EB] shadow-xs space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider flex items-center gap-1.5">
                                                <Tag size={14} className="text-[#697180]" /> Tags
                                            </h4>
                                            <button
                                                type="button"
                                                onClick={() => setShowInlineTagCreate(!showInlineTagCreate)}
                                                className="text-xs text-[#3B54D6] hover:text-[#2E42B4] font-bold flex items-center gap-1 transition-colors"
                                            >
                                                <Plus size={13} /> {showInlineTagCreate ? 'Cancel' : 'New Tag'}
                                            </button>
                                        </div>

                                        {/* Current Task Tags Badges */}
                                        <div className="flex flex-wrap items-center gap-1.5 min-h-[26px]">
                                            {(() => {
                                                const taskTags = (selectedTask.tags_details && selectedTask.tags_details.length > 0)
                                                    ? selectedTask.tags_details
                                                    : (selectedTask.tags || []).map(t => typeof t === 'object' ? t : availableTags.find(at => at.id === t)).filter(Boolean);

                                                if (taskTags.length === 0) {
                                                    return <span className="text-xs text-[#697180] italic">No tags attached to this task.</span>;
                                                }

                                                return taskTags.map(tag => (
                                                    <span
                                                        key={tag.id}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold text-white shadow-xs"
                                                        style={{ backgroundColor: tag.color || '#3B54D6' }}
                                                    >
                                                        <span>{tag.name}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleTaskTag(selectedTask.id, tag.id)}
                                                            className="hover:bg-black/20 rounded-full p-0.5 transition"
                                                            title="Remove tag"
                                                        >
                                                            <X size={11} />
                                                        </button>
                                                    </span>
                                                ));
                                            })()}
                                        </div>

                                        {/* Available Tags Toggle Chips */}
                                        {availableTags.length > 0 && (
                                            <div className="pt-2 border-t border-[#E3E6EB]">
                                                <p className="text-[11px] font-bold text-[#697180] uppercase mb-1.5">Select tags to apply:</p>
                                                <div className="flex flex-wrap gap-1.5">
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
                                            </div>
                                        )}

                                        {/* Inline Create New Tag Form */}
                                        {showInlineTagCreate && (
                                            <div className="p-3 bg-[#FBFBFC] border border-[#E3E6EB] rounded-md space-y-3 animate-in fade-in slide-in-from-top-1">
                                                <h5 className="text-xs font-bold text-[#1B1F27]">Create New Tag</h5>
                                                <div className="flex gap-2">
                                                    <input
                                                        type="text"
                                                        placeholder="Tag name (e.g. Bug, Frontend, Urgent)..."
                                                        value={newTagName}
                                                        onChange={(e) => setNewTagName(e.target.value)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                handleCreateInlineTag();
                                                            }
                                                        }}
                                                        className="flex-1 px-3 py-1.5 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                        autoFocus
                                                    />
                                                </div>

                                                {/* 8 Preset Colors Swatches */}
                                                <div>
                                                    <label className="block text-[11px] font-bold text-[#697180] uppercase mb-1.5">Choose Color</label>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        {PRESET_TAG_COLORS.map(color => (
                                                            <button
                                                                key={color}
                                                                type="button"
                                                                onClick={() => setNewTagColor(color)}
                                                                className={`w-6 h-6 rounded-full transition-transform flex items-center justify-center text-white ${
                                                                    newTagColor === color ? 'scale-110 ring-2 ring-offset-2 ring-[#3B54D6]' : 'hover:scale-105'
                                                                }`}
                                                                style={{ backgroundColor: color }}
                                                                title={color}
                                                            >
                                                                {newTagColor === color && <Check size={12} />}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>

                                                {/* Preview & Action Buttons */}
                                                <div className="flex items-center justify-between pt-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[11px] text-[#697180]">Preview:</span>
                                                        <span
                                                            className="px-2.5 py-0.5 rounded-full text-xs font-bold text-white shadow-xs"
                                                            style={{ backgroundColor: newTagColor }}
                                                        >
                                                            {newTagName.trim() || 'Preview'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowInlineTagCreate(false)}
                                                            className="px-3 py-1 text-xs text-[#697180] hover:bg-[#EEF0F4] rounded font-bold"
                                                        >
                                                            Cancel
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={isCreatingTag || !newTagName.trim()}
                                                            onClick={handleCreateInlineTag}
                                                            className="px-3 py-1 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-xs font-bold rounded disabled:opacity-50 transition"
                                                        >
                                                            {isCreatingTag ? 'Creating...' : 'Create Tag'}
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Recurring Task Schedule */}
                                    <div className="bg-[#FBFBFC] border border-[#E3E6EB] rounded-md p-3 flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5">
                                            <Repeat size={15} className={selectedTask.is_recurring ? 'text-[#3B54D6]' : 'text-[#697180]'} />
                                            <div>
                                                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#1B1F27]">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(selectedTask.is_recurring)}
                                                        onChange={async (e) => {
                                                            const checked = e.target.checked;
                                                            const rule = selectedTask.recurrence_rule || 'WEEKLY';
                                                            await handleUpdateTask(selectedTask.id, {
                                                                is_recurring: checked,
                                                                recurrence_rule: checked ? rule : null
                                                            });
                                                        }}
                                                        className="rounded border-[#E3E6EB] text-[#3B54D6] focus:ring-0"
                                                    />
                                                    Recurring Task
                                                </label>
                                                <p className="text-[11px] text-[#697180]">
                                                    {selectedTask.is_recurring
                                                        ? 'Creates the next occurrence automatically when marked Done.'
                                                        : 'Enable to repeat this task on a schedule.'}
                                                </p>
                                            </div>
                                        </div>
                                        {selectedTask.is_recurring && (
                                            <select
                                                value={selectedTask.recurrence_rule || 'WEEKLY'}
                                                onChange={async (e) => {
                                                    await handleUpdateTask(selectedTask.id, {
                                                        is_recurring: true,
                                                        recurrence_rule: e.target.value
                                                    });
                                                }}
                                                className="text-xs font-semibold border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            >
                                                <option value="DAILY">Daily</option>
                                                <option value="WEEKLY">Weekly</option>
                                                <option value="MONTHLY">Monthly</option>
                                            </select>
                                        )}
                                    </div>

                                    {/* Custom Fields Section */}
                                    {customFieldDefs && customFieldDefs.length > 0 && (
                                        <div className="bg-[#FBFBFC] border border-[#E3E6EB] rounded-md p-3.5 space-y-3">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider flex items-center gap-1.5">
                                                    <Sliders size={13} className="text-[#3B54D6]" /> Custom Fields
                                                </h4>
                                                <span className="text-[11px] text-[#697180]">{customFieldDefs.length} field{customFieldDefs.length !== 1 ? 's' : ''} defined</span>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                {customFieldDefs.map(def => {
                                                    const currentVal = selectedTask.custom_fields?.[def.name] ?? '';
                                                    return (
                                                        <div key={def.id} className="space-y-1">
                                                            <label className="block text-xs font-semibold text-[#1B1F27]">
                                                                {def.name} {def.is_required && <span className="text-red-500">*</span>}
                                                            </label>
                                                            {def.field_type === 'SELECT' ? (
                                                                <select
                                                                    value={currentVal}
                                                                    onChange={async (e) => {
                                                                        const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.value };
                                                                        await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                    }}
                                                                    className="w-full text-xs border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                                                >
                                                                    <option value="">-- Select option --</option>
                                                                    {(def.options || []).map((opt, i) => (
                                                                        <option key={i} value={opt}>{opt}</option>
                                                                    ))}
                                                                </select>
                                                            ) : def.field_type === 'BOOLEAN' ? (
                                                                <label className="flex items-center gap-2 cursor-pointer pt-1">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={Boolean(currentVal)}
                                                                        onChange={async (e) => {
                                                                            const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.checked };
                                                                            await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                        }}
                                                                        className="rounded border-[#E3E6EB] text-[#3B54D6] focus:ring-0"
                                                                    />
                                                                    <span className="text-xs text-[#1B1F27]">{def.name}</span>
                                                                </label>
                                                            ) : def.field_type === 'NUMBER' ? (
                                                                <input
                                                                    type="number"
                                                                    value={currentVal}
                                                                    placeholder={`Enter ${def.name}...`}
                                                                    onBlur={async (e) => {
                                                                        const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.value ? Number(e.target.value) : null };
                                                                        await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                    }}
                                                                    onChange={(e) => {
                                                                        setSelectedTask(prev => ({
                                                                            ...prev,
                                                                            custom_fields: { ...(prev.custom_fields || {}), [def.name]: e.target.value }
                                                                        }));
                                                                    }}
                                                                    className="w-full text-xs border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                                                />
                                                            ) : def.field_type === 'DATE' ? (
                                                                <input
                                                                    type="date"
                                                                    value={currentVal}
                                                                    onChange={async (e) => {
                                                                        const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.value };
                                                                        await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                    }}
                                                                    className="w-full text-xs border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                                                />
                                                            ) : (
                                                                <input
                                                                    type="text"
                                                                    value={currentVal}
                                                                    placeholder={`Enter ${def.name}...`}
                                                                    onBlur={async (e) => {
                                                                        const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.value };
                                                                        await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                    }}
                                                                    onChange={(e) => {
                                                                        setSelectedTask(prev => ({
                                                                            ...prev,
                                                                            custom_fields: { ...(prev.custom_fields || {}), [def.name]: e.target.value }
                                                                        }));
                                                                    }}
                                                                    className="w-full text-xs border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                                                />
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Description */}
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 className="text-xs font-semibold text-[#697180] uppercase">Description</h4>
                                            <button
                                                type="button"
                                                onClick={handleGenerateTaskSummary}
                                                disabled={isSummarizingTask}
                                                className="text-xs text-purple-700 hover:text-purple-900 font-semibold flex items-center gap-1 transition-colors"
                                            >
                                                {isSummarizingTask ? (
                                                    <><Loader2 size={12} className="animate-spin" /> Summarizing...</>
                                                ) : (
                                                    <><Sparkles size={12} /> AI Summarize</>
                                                )}
                                            </button>
                                        </div>
                                        {aiSummary && (
                                            <div className="mb-3 p-3 bg-purple-50 border border-purple-200 rounded-lg text-xs text-purple-900 flex items-start gap-2 shadow-sm animate-in fade-in">
                                                <Sparkles size={16} className="text-purple-600 shrink-0 mt-0.5" />
                                                <div className="flex-1">
                                                    <span className="font-bold block mb-0.5">AI Executive Summary</span>
                                                    <p className="leading-relaxed">{aiSummary}</p>
                                                </div>
                                                <button onClick={() => setAiSummary(null)} className="text-purple-400 hover:text-purple-700">
                                                    <X size={14} />
                                                </button>
                                            </div>
                                        )}
                                        <RichTextEditor
                                            value={selectedTask.description || ''}
                                            onChange={(val) => handleUpdateTask(selectedTask.id, { description: val })}
                                            members={project?.members_details || []}
                                            files={richTextFiles}
                                            placeholder="Add a detailed description with headings, lists, tables or files..."
                                            emptyText="No description yet."
                                        />
                                    </div>

                                    {/* Subtasks / Checklist */}
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 className="text-xs font-semibold text-[#697180] uppercase">Subtasks</h4>
                                            {selectedTask.subtasks?.length > 0 && (
                                                <span className="text-xs text-[#697180]">
                                                    {Math.round((selectedTask.subtasks.filter(t => t.status === 'DONE' || (project?.custom_statuses || []).some(s => s.category === 'DONE' && s.name === t.status)).length / selectedTask.subtasks.length) * 100)}% Done
                                                </span>
                                            )}
                                        </div>

                                        {/* Progress Bar */}
                                        {selectedTask.subtasks?.length > 0 && (
                                            <div className="h-2 bg-[#EEF0F4] rounded-full mb-3 overflow-hidden">
                                                <div
                                                    className="h-full bg-[#3B54D6] transition-all duration-300"
                                                    style={{ width: `${(selectedTask.subtasks.filter(t => t.status === 'DONE' || (project?.custom_statuses || []).some(s => s.category === 'DONE' && s.name === t.status)).length / selectedTask.subtasks.length) * 100}%` }}
                                                />
                                            </div>
                                        )}

                                        <div className="space-y-2 mb-3">
                                            {selectedTask.subtasks?.map(sub => (
                                                <div key={sub.id} className="flex items-center gap-3 p-2 hover:bg-[#F6F7F9] rounded group transition-colors">
                                                    <input
                                                        type="checkbox"
                                                        checked={sub.status === 'DONE'}
                                                        onChange={() => handleToggleSubtaskStatus(sub.id, sub.status)}
                                                        className="w-4 h-4 rounded border-gray-300 text-[#3B54D6] focus:ring-[#3B54D6]"
                                                    />
                                                    <span className={`flex-1 text-sm ${sub.status === 'DONE' ? 'line-through text-[#697180]' : 'text-[#1B1F27]'}`}>
                                                        {sub.title}
                                                    </span>
                                                    <button onClick={() => handleDeleteCard(sub.id)} className="opacity-0 group-hover:opacity-100 text-[#697180] hover:text-red-600 transition-opacity">
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>

                                        {showSubtaskInput ? (
                                            <div className="mb-2">
                                                <input
                                                    autoFocus
                                                    type="text"
                                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                                    placeholder="Enter subtask title..."
                                                    value={newSubtaskTitle}
                                                    onChange={e => setNewSubtaskTitle(e.target.value)}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter') handleAddSubtask();
                                                        if (e.key === 'Escape') setShowSubtaskInput(false);
                                                    }}
                                                />
                                                <div className="flex gap-2 mt-2">
                                                    <button onClick={handleAddSubtask} className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-bold hover:bg-[#026AA7]">Add</button>
                                                    <button onClick={() => setShowSubtaskInput(false)} className="px-3 py-1.5 text-[#1B1F27] hover:bg-[#EEF0F4] rounded text-xs font-bold">Cancel</button>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-2">
                                                <button
                                                    onClick={() => setShowSubtaskInput(true)}
                                                    className="px-3 py-1.5 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded text-sm font-medium transition-colors"
                                                >
                                                    Add an item
                                                </button>
                                                <button
                                                    onClick={handleAiBreakdownSubtasks}
                                                    disabled={isAiBreakingDown}
                                                    className="px-3 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded text-sm font-medium transition-all shadow-sm flex items-center gap-1.5"
                                                    title="Automatically generate subtasks with AI"
                                                >
                                                    {isAiBreakingDown ? (
                                                        <>
                                                            <Loader2 size={14} className="animate-spin" />
                                                            <span>Generating Subtasks...</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Sparkles size={14} />
                                                            <span>AI Breakdown</span>
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* In-Task Checklist Items */}
                                    <div className="pt-2">
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 className="text-xs font-semibold text-[#697180] uppercase flex items-center gap-1.5">
                                                <CheckSquare size={13} /> Checklist
                                            </h4>
                                            {checklistItems.length > 0 && (
                                                <span className="text-xs text-[#697180]">
                                                    {checklistItems.filter(i => i.is_completed).length}/{checklistItems.length} ({Math.round((checklistItems.filter(i => i.is_completed).length / checklistItems.length) * 100)}%)
                                                </span>
                                            )}
                                        </div>

                                        {checklistItems.length > 0 && (
                                            <div className="h-1.5 bg-[#EEF0F4] rounded-full mb-3 overflow-hidden">
                                                <div
                                                    className="h-full bg-emerald-500 transition-all duration-300"
                                                    style={{ width: `${(checklistItems.filter(i => i.is_completed).length / checklistItems.length) * 100}%` }}
                                                />
                                            </div>
                                        )}

                                        <div className="space-y-1.5 mb-2">
                                            {checklistItems.map(item => (
                                                <div key={item.id} className="flex items-center gap-3 p-1.5 hover:bg-[#F6F7F9] rounded group transition-colors">
                                                    <input
                                                        type="checkbox"
                                                        checked={item.is_completed}
                                                        onChange={() => handleToggleChecklistItem(item.id)}
                                                        className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                                    />
                                                    <span className={`flex-1 text-sm ${item.is_completed ? 'line-through text-[#697180]' : 'text-[#1B1F27]'}`}>
                                                        {item.text}
                                                    </span>
                                                    <button
                                                        onClick={() => handleDeleteChecklistItem(item.id)}
                                                        className="opacity-0 group-hover:opacity-100 text-[#697180] hover:text-red-600 transition-opacity p-1"
                                                        title="Delete item"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                className="flex-1 px-3 py-1.5 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] bg-white"
                                                placeholder="Add a checklist item..."
                                                value={newChecklistText}
                                                onChange={e => setNewChecklistText(e.target.value)}
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') handleAddChecklistItem();
                                                }}
                                            />
                                            <button
                                                onClick={handleAddChecklistItem}
                                                disabled={!newChecklistText.trim()}
                                                className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-bold hover:bg-[#026AA7] disabled:opacity-50 transition"
                                            >
                                                Add
                                            </button>
                                        </div>
                                    </div>

                                    {/* Dependencies and cross-project links */}
                                    <div>
                                        <h4 className="text-xs font-semibold text-[#697180] uppercase mb-1">Dependencies &amp; linked tasks</h4>
                                        <p className="text-[10px] text-[#697180] mb-2">Link tasks in this board or in another project you can access.</p>
                                        <div className="space-y-2 mb-3">
                                            {selectedTask.dependencies_details?.map(dep => (
                                                <div key={dep.id} className="flex items-center gap-3 p-2 bg-white border border-[#E3E6EB] rounded text-sm group hover:border-[#CF4E42] transition-colors">
                                                    <GitMerge size={14} className="text-[#B43E34] shrink-0" />
                                                    <div className="flex-1 min-w-0">
                                                        <p className="font-medium text-[#1B1F27] truncate">{dep.title}</p>
                                                        <p className="text-[10px] text-[#697180] uppercase truncate">
                                                            {dep.key || `TASK-${dep.id}`}
                                                            {dep.project_name ? ` · ${dep.project_name}` : ''}
                                                            {` · ${dep.status.replace('_', ' ')}`}
                                                        </p>
                                                    </div>
                                                    {dep.project && project?.id && String(dep.project) !== String(project.id) && (
                                                        <button
                                                            onClick={() => navigate(`/projects/${dep.project}/tasks/${dep.id}`)}
                                                            className="p-1 text-[#3B54D6] hover:bg-[#F0F3FE] rounded shrink-0"
                                                            title="Open task in its project"
                                                        >
                                                            <ArrowRight size={14} />
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={() => handleRemoveDependency(dep.id)}
                                                        className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-50 text-[#697180] hover:text-[#B43E34] rounded transition-all shrink-0"
                                                        title="Remove link"
                                                    >
                                                        <X size={14} />
                                                    </button>
                                                </div>
                                            ))}

                                            {selectedTask.dependents_details?.length > 0 && (
                                                <div className="pt-2">
                                                    <p className="text-[10px] font-bold text-[#697180] uppercase mb-2 italic">Blocking these tasks:</p>
                                                    {selectedTask.dependents_details.map(dep => (
                                                        <div key={dep.id} className="flex items-center gap-2 p-1.5 opacity-80">
                                                            <GitMerge size={12} className="text-[#2F9E63] rotate-180 shrink-0" />
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-xs text-[#1B1F27] truncate">{dep.title}</p>
                                                                <p className="text-[10px] text-[#697180] truncate">
                                                                    {dep.key || `TASK-${dep.id}`}
                                                                    {dep.project_name ? ` · ${dep.project_name}` : ''}
                                                                </p>
                                                            </div>
                                                            {dep.project && project?.id && String(dep.project) !== String(project.id) && (
                                                                <button
                                                                    onClick={() => navigate(`/projects/${dep.project}/tasks/${dep.id}`)}
                                                                    className="p-1 text-[#3B54D6] hover:bg-[#F0F3FE] rounded shrink-0"
                                                                    title="Open task in its project"
                                                                >
                                                                    <ArrowRight size={12} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        {showDependencyInput ? (
                                            <div className="bg-white border border-[#E3E6EB] rounded p-2 animate-in fade-in slide-in-from-top-1">
                                                <input
                                                    autoFocus
                                                    type="text"
                                                    className="w-full px-3 py-1.5 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] mb-2"
                                                    placeholder="Search tasks in all projects..."
                                                    value={dependencySearch}
                                                    onChange={e => handleDependencySearchChange(e.target.value)}
                                                />
                                                <div className="max-h-44 overflow-y-auto mb-2 custom-scrollbar">
                                                    {isSearchingDependencies ? (
                                                        <p className="px-2 py-2 text-xs text-[#697180]">Searching projects...</p>
                                                    ) : dependencyResults.length > 0 ? (
                                                        dependencyResults.map(t => {
                                                            const isCrossProject = t.project && project?.id && String(t.project) !== String(project.id);
                                                            return (
                                                                <button
                                                                    key={t.id}
                                                                    onClick={() => handleAddDependency(t.id)}
                                                                    className="w-full text-left px-2 py-1.5 text-xs text-[#1B1F27] hover:bg-[#F6F7F9] rounded flex items-center justify-between gap-2"
                                                                >
                                                                    <div className="min-w-0">
                                                                        <p className="truncate">
                                                                            {t.key && <span className="text-[#697180] mr-1">{t.key}</span>}
                                                                            {t.title}
                                                                        </p>
                                                                        <p className="text-[10px] text-[#697180] truncate flex items-center gap-1">
                                                                            {t.project_name || 'Project'}
                                                                            {isCrossProject && (
                                                                                <span className="px-1 py-0.5 rounded bg-[#F0F3FE] text-[#3B54D6] font-bold uppercase text-[9px]">
                                                                                    Other project
                                                                                </span>
                                                                            )}
                                                                        </p>
                                                                    </div>
                                                                    <span className="text-[10px] text-[#697180] uppercase shrink-0">{t.status}</span>
                                                                </button>
                                                            );
                                                        })
                                                    ) : (
                                                        <p className="px-2 py-2 text-xs text-[#697180]">No tasks found in your projects.</p>
                                                    )}
                                                </div>
                                                <button onClick={() => setShowDependencyInput(false)} className="text-xs text-[#697180] hover:underline">Cancel</button>
                                            </div>
                                        ) : (
                                            <button
                                                onClick={handleOpenDependencyLinker}
                                                className="px-3 py-1.5 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded text-sm font-medium transition-colors flex items-center gap-2"
                                            >
                                                <Plus size={14} /> Link a task
                                            </button>
                                        )}
                                    </div>

                                    {/* Task comments and activity */}
                                    <div>
                                        <h4 className="text-xs font-semibold text-[#697180] uppercase mb-1">Task comments &amp; activity</h4>
                                        <p className="text-[10px] text-[#697180] mb-3">Comments stay with this task. Use project chat for team talk.</p>
                                        <div className="flex gap-2 mb-3">
                                            <div className="w-8 h-8 rounded-full bg-[#E3E6EB] flex items-center justify-center text-xs font-semibold shrink-0">
                                                {user.username[0].toUpperCase()}
                                            </div>
                                            <input
                                                type="text"
                                                placeholder="Write a task comment... (Type @username to mention a teammate)"
                                                className="flex-1 px-3 py-2 bg-white border border-[#E3E6EB] rounded text-sm outline-none hover:border-[#3B54D6] focus:border-[#3B54D6]"
                                                value={newComment}
                                                onChange={(e) => setNewComment(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && handlePostComment()}
                                            />
                                        </div>
                                        <div className="space-y-4">
                                            {[...comments.filter(c => !c.parent).map(c => ({ ...c, type: 'comment' })), ...auditLogs.map(a => ({ ...a, type: 'audit', created_at: a.timestamp }))]
                                                .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
                                                .map((item, i) => {
                                                    const replies = item.type === 'comment'
                                                        ? comments.filter(r => r.parent === item.id).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
                                                        : [];
                                                    return (
                                                    <div key={item.type === 'comment' ? `c-${item.id}` : `a-${i}`} className="flex gap-2">
                                                        <div className="w-8 h-8 rounded-full bg-[#E3E6EB] flex items-center justify-center text-xs font-semibold shrink-0">
                                                            {item.user_details?.username[0].toUpperCase() || 'S'}
                                                        </div>
                                                        <div className="flex-1">
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <span className="text-sm font-semibold text-[#1B1F27]">{item.user_details?.username || 'System'}</span>
                                                                <span className="text-xs text-[#697180]">
                                                                    {new Date(item.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                                                </span>
                                                            </div>
                                                            {item.type === 'comment' ? (
                                                                <div>
                                                                    <div className="bg-white p-2 rounded text-sm text-[#1B1F27] border border-[#E3E6EB]">{item.text}</div>
                                                                    <div className="mt-1 flex items-center gap-3">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setReplyingTo(replyingTo === item.id ? null : item.id);
                                                                                setReplyText('');
                                                                            }}
                                                                            className="text-[11px] font-semibold text-[#697180] hover:text-[#3B54D6]"
                                                                        >
                                                                            {replyingTo === item.id ? 'Cancel' : `Reply${replies.length > 0 ? ` (${replies.length})` : ''}`}
                                                                        </button>
                                                                    </div>

                                                                    {replies.length > 0 && (
                                                                        <div className="mt-2 pl-3 border-l-2 border-[#E3E6EB] space-y-2">
                                                                            {replies.map(reply => (
                                                                                <div key={reply.id} className="flex gap-2">
                                                                                    <div className="w-6 h-6 rounded-full bg-[#E3E6EB] flex items-center justify-center text-[10px] font-semibold shrink-0">
                                                                                        {reply.user_details?.username?.[0]?.toUpperCase() || 'U'}
                                                                                    </div>
                                                                                    <div className="flex-1">
                                                                                        <div className="flex items-center gap-2 mb-0.5">
                                                                                            <span className="text-xs font-semibold text-[#1B1F27]">{reply.user_details?.username}</span>
                                                                                            <span className="text-[10px] text-[#697180]">
                                                                                                {new Date(reply.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                                                                            </span>
                                                                                        </div>
                                                                                        <div className="bg-[#F6F7F9] p-2 rounded text-xs text-[#1B1F27] border border-[#E3E6EB]">{reply.text}</div>
                                                                                    </div>
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    )}

                                                                    {replyingTo === item.id && (
                                                                        <div className="mt-2 pl-3 border-l-2 border-[#3B54D6] flex gap-2">
                                                                            <input
                                                                                type="text"
                                                                                placeholder={`Reply to ${item.user_details?.username}...`}
                                                                                className="flex-1 px-2.5 py-1.5 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                                                value={replyText}
                                                                                onChange={(e) => setReplyText(e.target.value)}
                                                                                onKeyDown={(e) => e.key === 'Enter' && handlePostComment(item.id)}
                                                                                autoFocus
                                                                            />
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handlePostComment(item.id)}
                                                                                disabled={!replyText.trim()}
                                                                                className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-semibold hover:bg-[#4A62E0] disabled:opacity-50"
                                                                            >
                                                                                Reply
                                                                            </button>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <div className="text-xs text-[#697180]">
                                                                    <span className="font-bold">{item.action.replace('_', ' ')}:</span>
                                                                    <ul className="mt-1 space-y-1">
                                                                        {Object.entries(item.details || {}).map(([field, delta]) => (
                                                                            <li key={field}>
                                                                                Changed <span className="font-medium text-[#1B1F27]">{field}</span> from <span className="italic">"{delta.old}"</span> to <span className="italic">"{delta.new}"</span>
                                                                            </li>
                                                                        ))}
                                                                    </ul>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                    );
                                                })}
                                        </div>
                                    </div>
                                </div>

                                {/* Sidebar */}
                                <div className="w-44 space-y-2 shrink-0">
                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2">Actions</p>
                                    <button
                                        onClick={async () => {
                                            try {
                                                await api.post(`/projects/tasks/${selectedTask.id}/toggle_watch/`);
                                                fetchProjectDetails();
                                            } catch (e) { }
                                        }}
                                        className={`w-full text-left px-3 py-2 ${selectedTask.is_watching ? 'bg-[#F0EDFB] text-[#443B8E]' : 'bg-[#EEF0F4] text-[#1B1F27]'} hover:opacity-80 rounded text-sm font-medium flex items-center gap-2 transition-all`}
                                    >
                                        <Star size={14} className={selectedTask.is_watching ? 'fill-[#443B8E]' : ''} />
                                        {selectedTask.is_watching ? 'Watching' : 'Watch'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleToggleTaskArchive(selectedTask.id, !selectedTask.is_archived)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2 transition-colors"
                                    >
                                        {selectedTask.is_archived ? <RotateCcw size={14} /> : <Archive size={14} />}
                                        {selectedTask.is_archived ? 'Unarchive Card' : 'Archive Card'}
                                    </button>
                                    <div className="h-4" />
                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2">Add to card</p>
                                    <button
                                        onClick={() => setShowMembersModal(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <Users size={14} /> Members
                                    </button>
                                    <button
                                        onClick={() => setShowLabelsModal(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <Tag size={14} /> Labels
                                    </button>
                                    <button
                                        onClick={() => setShowDatesModal(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <Clock size={14} /> Dates
                                    </button>
                                    <button
                                        onClick={() => handleDeleteCard(selectedTask.id)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#CF4E42] hover:text-white rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2 transition-colors mt-4"
                                    >
                                        <X size={14} /> Delete Card
                                    </button>
                                    <button
                                        onClick={() => handleDuplicateTask(selectedTask.id)}
                                        disabled={isDuplicatingTask}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2 transition-colors"
                                    >
                                        <Copy size={14} /> {isDuplicatingTask ? 'Duplicating...' : 'Duplicate Card'}
                                    </button>
                                    <button
                                        onClick={() => setShowAttachmentModal(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <Paperclip size={14} /> Attachment
                                    </button>
                                    <button
                                        onClick={() => setShowSubtaskInput(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <CheckSquare size={14} /> Checklist
                                    </button>

                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2 pt-4">Milestone</p>
                                    <select
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] outline-none appearance-none cursor-pointer"
                                        value={selectedTask.milestone || ''}
                                        onChange={(e) => handleUpdateTask(selectedTask.id, { milestone: e.target.value || null })}
                                    >
                                        <option value="">No Milestone</option>
                                        {project.milestones?.map(m => (
                                            <option key={m.id} value={m.id}>{m.name}</option>
                                        ))}
                                    </select>

                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2 pt-4">Recurrence</p>
                                    <div className="flex flex-col gap-1">
                                        <div className="flex items-center gap-2 px-3 py-1 bg-[#EEF0F4] rounded text-sm mb-1">
                                            <input
                                                type="checkbox"
                                                checked={selectedTask.is_recurring}
                                                onChange={(e) => handleUpdateTask(selectedTask.id, { is_recurring: e.target.checked })}
                                                className="w-3 h-3 rounded border-gray-300 text-[#3B54D6]"
                                            />
                                            <span className="text-[#1B1F27] text-xs font-medium">Auto-repeat</span>
                                        </div>
                                        {selectedTask.is_recurring && (
                                            <select
                                                className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] outline-none appearance-none cursor-pointer"
                                                value={selectedTask.recurrence_rule || ''}
                                                onChange={(e) => handleUpdateTask(selectedTask.id, { recurrence_rule: e.target.value })}
                                            >
                                                <option value="">Select frequency...</option>
                                                <option value="DAILY">Daily</option>
                                                <option value="WEEKLY">Weekly</option>
                                                <option value="MONTHLY">Monthly</option>
                                            </select>
                                        )}
                                    </div>

                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2 pt-2">Actions</p>
                                    <button
                                        onClick={async () => {
                                            try {
                                                const res = await api.post('/projects/task-templates/', {
                                                    name: selectedTask.title,
                                                    description: selectedTask.description || '',
                                                    priority: selectedTask.priority || 'MEDIUM',
                                                    issue_type: selectedTask.issue_type || 'TASK',
                                                });
                                                setTaskTemplates(prev => [res.data, ...prev]);
                                                showToast('Saved as Task Template!', 'success');
                                            } catch (e) { showToast('Failed to save template', 'error'); }
                                        }}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2 mb-2"
                                    >
                                        <BookmarkPlus size={14} /> Save as Template
                                    </button>
                                    {activeTimer?.task === selectedTask.id && (
                                        <div className="bg-blue-50 p-3 rounded border border-blue-100 flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-2">
                                                <div className="w-2 h-2 rounded-full bg-[#3B54D6] animate-pulse" />
                                                <span className="text-xs font-bold text-[#3B54D6] uppercase">Timer Running</span>
                                            </div>
                                            <span className="text-lg font-mono font-bold text-[#3B54D6]">{formatTime(elapsedTime)}</span>
                                        </div>
                                    )}
                                    {activeTimer?.task === selectedTask.id ? (
                                        <button
                                            onClick={stopTimer}
                                            className="w-full text-left px-3 py-2 bg-[#CF4E42] hover:bg-[#CF513D] text-white rounded text-sm font-medium flex items-center gap-2"
                                        >
                                            <Clock size={14} /> Stop Timer
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => startTimer(selectedTask.id)}
                                            className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                        >
                                            <Clock size={14} /> Start Timer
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

export default TaskDetailModal;
