import { Search, Plus, ChevronDown, X, Check, Clock, CheckSquare, MessageSquare, Users } from 'lucide-react';

export function BoardFilters({ tasks, allUsers, groupBy, setGroupBy, projectSearchQuery, setProjectSearchQuery, filterPriority, setFilterPriority, filterAssignee, setFilterAssignee, filterType, setFilterType, openSettings, filteredProjectTasks }) {
    return (
        <>
<div className="px-4 md:px-6 h-11 bg-white border-b border-[#E3E6EB] flex flex-wrap items-center justify-between gap-3 shrink-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-[#697180] mr-1">Group</span>
                            {['none', 'assignee', 'priority', 'sprint'].map(mode => (
                                <button
                                    key={mode}
                                    onClick={() => setGroupBy(mode)}
                                    className="chip capitalize"
                                    data-active={groupBy === mode}
                                >
                                    {mode === 'none' ? 'Status' : mode}
                                </button>
                            ))}
                            <div className="relative ml-1">
                                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#697180]" />
                                <input
                                    type="text"
                                    value={projectSearchQuery}
                                    onChange={(e) => setProjectSearchQuery(e.target.value)}
                                    placeholder="Search tasks"
                                    className="h-6 pl-7 pr-2 w-40 text-[12px] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6] placeholder:text-[#697180]"
                                />
                            </div>
                            <select
                                value={filterPriority}
                                onChange={(e) => setFilterPriority(e.target.value)}
                                className="h-6 pl-1.5 pr-5 text-[12px] text-[#4B5563] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6]"
                            >
                                <option value="ALL">All Priorities</option>
                                <option value="CRITICAL">Critical</option>
                                <option value="HIGH">High</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="LOW">Low</option>
                            </select>
                            <select
                                value={filterType}
                                onChange={(e) => setFilterType(e.target.value)}
                                className="h-6 pl-1.5 pr-5 text-[12px] text-[#4B5563] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6]"
                            >
                                <option value="ALL">All Types</option>
                                <option value="EPIC">Epic</option>
                                <option value="STORY">Story</option>
                                <option value="TASK">Task</option>
                                <option value="BUG">Bug</option>
                            </select>
                            <select
                                value={filterAssignee}
                                onChange={(e) => setFilterAssignee(e.target.value)}
                                className="h-6 pl-1.5 pr-5 text-[12px] text-[#4B5563] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6]"
                            >
                                <option value="ALL">All Assignees</option>
                                <option value="UNASSIGNED">Unassigned</option>
                                {allUsers.map(u => (
                                    <option key={u.id} value={u.id}>{u.username}</option>
                                ))}
                            </select>
                            <button
                                onClick={openSettings}
                                className="h-6 px-2 ml-1 text-[12px] font-semibold text-[#4B5563] border border-[#E3E6EB] rounded bg-white hover:border-[#3B54D6] hover:text-[#3B54D6] flex items-center gap-1"
                                title="Add, rename or reorder board columns"
                            >
                                <Plus size={12} />
                                <span>Columns</span>
                            </button>
                        </div>
                        <div className="flex items-center gap-4">
                            <span className="text-[11.5px] text-[#697180] tabular">{filteredProjectTasks.length} of {tasks.length} shown</span>
                        </div>
                    </div>
        </>
    );
}

export function BoardView({ navigate, project, setSelectedTask, isAddingCard, setIsAddingCard, selectedTaskIds, setSelectedTaskIds, isBulkMode, setIsBulkMode, groupBy, availableTags, handleQuickAddCard, onDragStart, onDragOver, onDrop, columns, swimlanes, getIssueTypeIcon }) {
    return (
        <>
<div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-6 custom-scrollbar">
                        {swimlanes().map(([groupName, groupTasks]) => (
                            <div key={groupName} className="space-y-4">
                                {groupBy !== 'none' && (
                                    <div className="flex items-center gap-2 pb-2 border-b border-[#E3E6EB]">
                                        <ChevronDown size={13} className="text-[#697180]" />
                                        <h2 className="text-[12px] font-semibold text-[#4B5563]">{groupName}</h2>
                                        <span className="text-[11px] text-[#697180] tabular">{groupTasks.length}</span>
                                    </div>
                                )}
                                <div className="flex gap-3 overflow-x-auto pb-2 custom-scrollbar">
                                    {columns.map((col) => (
                                        <div
                                            key={col.id}
                                            onDragOver={onDragOver}
                                            onDrop={(e) => onDrop(e, col.id)}
                                            className="flex flex-col w-[276px] md:w-[296px] shrink-0 min-h-[180px] group/col rounded-lg bg-[#F2F3F6] border border-[#E3E6EB]"
                                        >
                                            {/* List Header (Only if no swimlanes or top row) */}
                                            <div className="px-3 h-10 flex items-center justify-between group shrink-0">
                                                <div className="flex items-center gap-2">
                                                    <h3 className="text-[11.5px] font-semibold text-[#4B5563] uppercase tracking-[0.04em]">
                                                        {col.title}
                                                    </h3>
                                                    <span className="bg-white border border-[#E3E6EB] text-[#697180] text-[10px] font-semibold px-1.5 h-[17px] rounded tabular flex items-center">
                                                        {groupTasks.filter(t => t.status === col.id).length}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Cards Container */}
                                            <div className="flex-1 px-2 pb-2 space-y-1.5 min-h-[100px]">
                                                {/* Inline Quick Add */}
                                                <div className="mb-2">
                                                    {isAddingCard.columnId === col.id ? (
                                                        <div className="bg-white p-2 rounded shadow-sm border border-[#3B54D6] animate-in fade-in slide-in-from-top-1">
                                                            <textarea
                                                                autoFocus
                                                                className="w-full p-2 text-sm border-none outline-none resize-none min-h-[60px]"
                                                                placeholder="Enter a title for this card..."
                                                                value={isAddingCard.title}
                                                                onChange={(e) => setIsAddingCard({ ...isAddingCard, title: e.target.value })}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter' && !e.shiftKey) {
                                                                        e.preventDefault();
                                                                        handleQuickAddCard(col.id);
                                                                    }
                                                                    if (e.key === 'Escape') setIsAddingCard({ columnId: null, title: '' });
                                                                }}
                                                            />
                                                            <div className="flex items-center gap-2 mt-2">
                                                                <button
                                                                    onClick={() => handleQuickAddCard(col.id)}
                                                                    className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-bold hover:bg-[#2E42B4]"
                                                                >
                                                                    Add card
                                                                </button>
                                                                <button
                                                                    onClick={() => setIsAddingCard({ columnId: null, title: '' })}
                                                                    className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#697180]"
                                                                >
                                                                    <X size={16} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            onClick={() => setIsAddingCard({ columnId: col.id, title: '' })}
                                                            className="w-full flex items-center gap-1.5 h-7 px-2 rounded text-[12px] text-[#697180] hover:bg-white hover:text-[#1B1F27] transition-colors"
                                                        >
                                                            <Plus size={13} />
                                                            <span>Add a card</span>
                                                        </button>
                                                    )}
                                                </div>

                                                {groupTasks.filter(t => t.status === col.id).map((task) => (
                                                    <div
                                                        key={task.id}
                                                        draggable
                                                        onDragStart={(e) => onDragStart(e, task.id)}
                                                        onClick={(e) => {
                                                            if (isBulkMode) {
                                                                e.stopPropagation();
                                                                const newSelected = selectedTaskIds.includes(task.id)
                                                                    ? selectedTaskIds.filter(id => id !== task.id)
                                                                    : [...selectedTaskIds, task.id];
                                                                setSelectedTaskIds(newSelected);
                                                                if (newSelected.length === 0) setIsBulkMode(false);
                                                            } else {
                                                                setSelectedTask(task);
                                                            }
                                                        }}
                                                        className={`bg-white rounded-md border shadow-[0_1px_2px_rgba(20,24,29,0.04)] ${selectedTaskIds.includes(task.id) ? 'border-[#3B54D6]' : 'border-[#E3E6EB]'} hover:border-[#C9CFD9] transition-colors cursor-grab active:cursor-grabbing p-2.5 group relative`}
                                                    >
                                                        {/* Bulk Selection Checkbox */}
                                                        <div
                                                            className={`absolute top-2 right-2 z-10 ${selectedTaskIds.includes(task.id) || isBulkMode ? 'block' : 'hidden group-hover:block'}`}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setIsBulkMode(true);
                                                                const newSelected = selectedTaskIds.includes(task.id)
                                                                    ? selectedTaskIds.filter(id => id !== task.id)
                                                                    : [...selectedTaskIds, task.id];
                                                                setSelectedTaskIds(newSelected);
                                                                if (newSelected.length === 0) setIsBulkMode(false);
                                                            }}
                                                        >
                                                            <div className={`w-4 h-4 rounded border ${selectedTaskIds.includes(task.id) ? 'bg-[#3B54D6] border-[#3B54D6]' : 'bg-white border-[#E3E6EB]'} flex items-center justify-center text-white transition-colors`}>
                                                                {selectedTaskIds.includes(task.id) && <Check size={10} />}
                                                            </div>
                                                        </div>

                                                        <div className="flex flex-col gap-2">
                                                            {/* Tag chips (up to 3, then +N more) */}
                                                            {(() => {
                                                                const cardTags = (task.tags_details && task.tags_details.length > 0)
                                                                    ? task.tags_details
                                                                    : (task.tags || []).map(t => typeof t === 'object' ? t : availableTags.find(at => at.id === t)).filter(Boolean);

                                                                if (!cardTags || cardTags.length === 0) return null;

                                                                return (
                                                                    <div className="flex flex-wrap gap-1 items-center">
                                                                        {cardTags.slice(0, 3).map(tag => (
                                                                            <span
                                                                                key={tag.id}
                                                                                className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white tracking-tight shadow-xs"
                                                                                style={{ backgroundColor: tag.color || '#3B54D6' }}
                                                                            >
                                                                                {tag.name}
                                                                            </span>
                                                                        ))}
                                                                        {cardTags.length > 3 && (
                                                                            <span className="text-[10px] font-bold text-[#697180] bg-[#EEF0F4] px-1.5 py-0.5 rounded-full">
                                                                                +{cardTags.length - 3} more
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()}

                                                            <p className="text-sm text-[#1B1F27] leading-snug">{task.title}</p>

                                                            {(task.is_blocked || task.dependents_details?.length > 0) && (
                                                                <div className="flex flex-wrap items-center gap-1">
                                                                    {task.is_blocked && (
                                                                        <span
                                                                            className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FBEAE7] text-[#9E3523] border border-[#FFBDAD]"
                                                                            title="This task waits for another task"
                                                                        >
                                                                            Blocked
                                                                        </span>
                                                                    )}
                                                                    {task.dependents_details?.length > 0 && (
                                                                        <span
                                                                            className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FFF4E5] text-[#8A6218] border border-[#F0D8A8]"
                                                                            title="Other tasks wait for this task"
                                                                        >
                                                                            Blocks {task.dependents_details.length}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            )}

                                                            <div className="flex items-center justify-between mt-1">
                                                                <div className="flex items-center gap-2">
                                                                    {getIssueTypeIcon(task.issue_type)}
                                                                    <span className="text-[10px] font-bold text-[#697180]">
                                                                        {task.key || `${project.key || 'TASK'}-${task.id}`}
                                                                    </span>
                                                                    {task.source_ticket_number && (
                                                                        <span
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                navigate(`/tickets/${task.source_ticket_id}`);
                                                                            }}
                                                                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300 transition cursor-pointer"
                                                                            title={`Originated from Support Ticket #${task.source_ticket_number}`}
                                                                        >
                                                                            🎫 {task.source_ticket_number}
                                                                        </span>
                                                                    )}
                                                                    {task.story_points > 0 && (
                                                                        <span className="ml-1 bg-[#E3E6EB] text-[#4B5563] text-[10px] font-bold px-1.5 py-0.5 rounded-full" title="Story Points">
                                                                            {task.story_points}
                                                                        </span>
                                                                    )}
                                                                    {task.estimated_hours > 0 && (
                                                                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200" title="Estimated Hours">
                                                                            <Clock size={10} /> {task.estimated_hours}h
                                                                        </span>
                                                                    )}
                                                                    {task.checklist_items?.length > 0 && (
                                                                        <span
                                                                            className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                                                                task.checklist_items.every(i => i.is_completed)
                                                                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                                                                    : 'bg-[#E3E6EB] text-[#4B5563]'
                                                                            }`}
                                                                            title="Checklist items completed"
                                                                        >
                                                                            <CheckSquare size={10} />
                                                                            {task.checklist_items.filter(i => i.is_completed).length}/{task.checklist_items.length}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    {task.comment_count > 0 && (
                                                                        <div className="flex items-center gap-1 text-[10px] text-[#697180]">
                                                                            <MessageSquare size={12} />
                                                                            {task.comment_count}
                                                                        </div>
                                                                    )}
                                                                    {/* Stacked avatar circles for all assignees (up to 3, then +N) */}
                                                                    {(() => {
                                                                        const cardAssignees = (task.assignees_details && task.assignees_details.length > 0)
                                                                            ? task.assignees_details
                                                                            : (task.assigned_to_details ? [task.assigned_to_details] : []);

                                                                        if (cardAssignees.length === 0) {
                                                                            return (
                                                                                <div className="w-6 h-6 rounded-full bg-[#EEF0F4] text-[#697180] flex items-center justify-center" title="Unassigned">
                                                                                    <Users size={12} />
                                                                                </div>
                                                                            );
                                                                        }

                                                                        return (
                                                                            <div className="flex -space-x-1.5 items-center">
                                                                                {cardAssignees.slice(0, 3).map((assignee, idx) => (
                                                                                    <div
                                                                                        key={assignee.id || idx}
                                                                                        className="w-6 h-6 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[9px] font-bold ring-2 ring-white shadow-xs"
                                                                                        title={assignee.username}
                                                                                    >
                                                                                        {assignee.username?.[0]?.toUpperCase() || '?'}
                                                                                    </div>
                                                                                ))}
                                                                                {cardAssignees.length > 3 && (
                                                                                    <div
                                                                                        className="w-6 h-6 rounded-full bg-[#EEF0F4] text-[#4B5563] flex items-center justify-center text-[9px] font-bold ring-2 ring-white shadow-xs"
                                                                                        title={`${cardAssignees.length - 3} more assignees`}
                                                                                    >
                                                                                        +{cardAssignees.length - 3}
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        );
                                                                    })()}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}

                                                {groupTasks.filter(t => t.status === col.id).length === 0 && (
                                                    <p className="text-[11px] text-[#697180] text-center py-4">No cards yet</p>
                                                )}

                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
        </>
    );
}

