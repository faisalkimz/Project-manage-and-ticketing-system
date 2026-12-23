import { useState } from 'react';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const BulkActionBar = ({
    Layers, Trash2, X, columns, confirm, handleBulkOperation,
    selectedTaskIds, setIsBulkMode, setSelectedTaskIds,
    allUsers = [], availableTags = [],
}) => {
    const [showFields, setShowFields] = useState(false);
    const [dueDate, setDueDate] = useState('');

    if (selectedTaskIds.length === 0) return null;

    const clearSelection = () => {
        setSelectedTaskIds([]);
        setIsBulkMode(false);
        setShowFields(false);
        setDueDate('');
    };

    const runFields = (fields) => handleBulkOperation('update_fields', null, fields);

    return (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#1B1F27] text-white px-6 py-3 rounded-2xl shadow-2xl flex flex-col gap-3 animate-in slide-in-from-bottom-4 max-w-[95vw]">
            <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2 border-r border-[#4B5563] pr-4">
                    <span className="text-sm font-bold">{selectedTaskIds.length} tasks selected</span>
                    <button
                        onClick={clearSelection}
                        className="p-1 hover:bg-[#4B5563] rounded text-[#B0B7C3]"
                        aria-label="Clear selection"
                    >
                        <X size={14} />
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2">
                        <span className="text-xs text-[#B0B7C3] font-bold uppercase tracking-wider">Move to:</span>
                        <div className="flex flex-wrap gap-1">
                            {columns.map(col => (
                                <button
                                    key={col.id}
                                    onClick={() => handleBulkOperation('update_status', col.id)}
                                    className="px-2 py-1 bg-[#4B5563] hover:bg-[#697180] rounded text-[10px] font-bold uppercase transition-colors"
                                >
                                    {col.title}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="w-px h-6 bg-[#4B5563]" />

                    <button
                        type="button"
                        onClick={() => setShowFields(v => !v)}
                        className={`px-3 py-1.5 rounded text-xs font-bold transition-colors ${
                            showFields ? 'bg-[#3B54D6] hover:bg-[#2E42B4]' : 'bg-[#4B5563] hover:bg-[#697180]'
                        }`}
                        aria-expanded={showFields}
                    >
                        {showFields ? 'Hide fields' : 'Edit fields'}
                    </button>

                    <button
                        onClick={() => handleBulkOperation('archive')}
                        className="flex items-center gap-2 px-3 py-1.5 bg-[#4B5563] hover:bg-amber-600 transition-colors rounded text-xs font-bold"
                    >
                        <Layers size={14} /> Archive Selected
                    </button>

                    <button
                        onClick={async () => {
                            const ok = await confirm({
                                title: 'Bulk Delete Tasks',
                                message: `Are you sure you want to permanently delete ${selectedTaskIds.length} tasks?`,
                                confirmText: 'Delete Tasks',
                                isDanger: true,
                            });
                            if (ok) {
                                handleBulkOperation('delete');
                            }
                        }}
                        className="flex items-center gap-2 px-3 py-1.5 bg-[#4B5563] hover:bg-red-600 transition-colors rounded text-xs font-bold"
                    >
                        <Trash2 size={14} /> Delete
                    </button>
                </div>
            </div>

            {showFields && (
                <div className="flex flex-wrap items-center gap-3 border-t border-[#4B5563] pt-3">
                    <label className="flex items-center gap-1.5 text-xs text-[#B0B7C3] font-bold uppercase">
                        Priority
                        <select
                            value=""
                            onChange={(e) => {
                                if (e.target.value) runFields({ priority: e.target.value });
                            }}
                            className="h-7 px-2 rounded bg-[#374151] text-white text-xs font-semibold normal-case"
                            aria-label="Set priority for selected tasks"
                        >
                            <option value="">Choose…</option>
                            {PRIORITIES.map(p => (
                                <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>
                            ))}
                        </select>
                    </label>

                    <label className="flex items-center gap-1.5 text-xs text-[#B0B7C3] font-bold uppercase">
                        Assignee
                        <select
                            value=""
                            onChange={(e) => {
                                const value = e.target.value;
                                if (value === '__clear') runFields({ assignees: [] });
                                else if (value) runFields({ assignees: [Number(value)] });
                            }}
                            className="h-7 px-2 rounded bg-[#374151] text-white text-xs font-semibold normal-case max-w-[150px]"
                            aria-label="Set assignee for selected tasks"
                        >
                            <option value="">Choose…</option>
                            <option value="__clear">Unassigned</option>
                            {allUsers.map(u => (
                                <option key={u.id} value={u.id}>{u.username}</option>
                            ))}
                        </select>
                    </label>

                    <div className="flex items-center gap-1.5">
                        <span className="text-xs text-[#B0B7C3] font-bold uppercase">Due date</span>
                        <input
                            type="date"
                            value={dueDate}
                            onChange={(e) => setDueDate(e.target.value)}
                            className="h-7 px-2 rounded bg-[#374151] text-white text-xs"
                            aria-label="Due date for selected tasks"
                        />
                        <button
                            type="button"
                            disabled={!dueDate}
                            onClick={() => runFields({ due_date: dueDate })}
                            className="px-2 py-1 bg-[#3B54D6] hover:bg-[#2E42B4] rounded text-[10px] font-bold uppercase disabled:opacity-40"
                        >
                            Set
                        </button>
                        <button
                            type="button"
                            onClick={() => { setDueDate(''); runFields({ due_date: null }); }}
                            className="px-2 py-1 bg-[#4B5563] hover:bg-[#697180] rounded text-[10px] font-bold uppercase"
                        >
                            Clear
                        </button>
                    </div>

                    <label className="flex items-center gap-1.5 text-xs text-[#B0B7C3] font-bold uppercase">
                        Add label
                        <select
                            value=""
                            onChange={(e) => {
                                if (e.target.value) runFields({ add_tags: [Number(e.target.value)] });
                            }}
                            className="h-7 px-2 rounded bg-[#374151] text-white text-xs font-semibold normal-case max-w-[150px]"
                            aria-label="Add label to selected tasks"
                        >
                            <option value="">Choose…</option>
                            {availableTags.map(tag => (
                                <option key={tag.id} value={tag.id}>{tag.name}</option>
                            ))}
                        </select>
                    </label>
                </div>
            )}
        </div>
    );
};

export default BulkActionBar;
