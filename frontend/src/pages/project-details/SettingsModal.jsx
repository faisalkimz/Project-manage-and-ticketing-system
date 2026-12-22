const SettingsModal = ({ Archive, Copy, Trash2, X, handleCreateStatus, handleDeleteStatus, handleDuplicateProject, handleMoveStatus, handleRenameStatus, handleSaveAsTemplate, handleSeedDefaultStatuses, handleToggleArchiveProject, handleUpdateProjectSettings, handleUpdateStatusField, isDuplicatingProject, isSavingTemplate, newStatusCategory, newStatusColor, newStatusName, portfolios = [], programs = [], project, setNewStatusCategory, setNewStatusColor, setNewStatusName, setSettingsForm, setShowSettingsModal, settingsForm, showSettingsModal }) => (
    <>
        {showSettingsModal && (
                    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowSettingsModal(false)}>
                        <div className="bg-white rounded w-full max-w-lg" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center justify-between p-4 border-b border-[#E3E6EB]">
                                <h3 className="font-semibold text-[#1B1F27]">Board Settings</h3>
                                <button onClick={() => setShowSettingsModal(false)} className="text-[#697180] hover:text-[#1B1F27]">
                                    <X size={20} />
                                </button>
                            </div>
                            <form onSubmit={handleUpdateProjectSettings} className="p-6 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Board Name</label>
                                    <input
                                        type="text"
                                        className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                        value={settingsForm.name}
                                        onChange={e => setSettingsForm({ ...settingsForm, name: e.target.value })}
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none h-24 resize-none"
                                        value={settingsForm.description}
                                        onChange={e => setSettingsForm({ ...settingsForm, description: e.target.value })}
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Portfolio</label>
                                        <select
                                            className="w-full p-2 border border-[#E3E6EB] rounded bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            value={settingsForm.portfolio ?? ''}
                                            onChange={e => setSettingsForm({ ...settingsForm, portfolio: e.target.value })}
                                        >
                                            <option value="">No portfolio</option>
                                            {portfolios.map(item => (
                                                <option key={item.id} value={item.id}>{item.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Program</label>
                                        <select
                                            className="w-full p-2 border border-[#E3E6EB] rounded bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            value={settingsForm.program ?? ''}
                                            onChange={e => setSettingsForm({ ...settingsForm, program: e.target.value })}
                                        >
                                            <option value="">No program</option>
                                            {programs.map(item => (
                                                <option key={item.id} value={item.id}>{item.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Budget</label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder="0.00"
                                            className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            value={settingsForm.budget}
                                            onChange={e => setSettingsForm({ ...settingsForm, budget: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Currency</label>
                                        <input
                                            type="text"
                                            maxLength={3}
                                            className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none uppercase"
                                            value={settingsForm.budget_currency}
                                            onChange={e => setSettingsForm({ ...settingsForm, budget_currency: e.target.value.toUpperCase() })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Hourly rate</label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder="0.00"
                                            className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            value={settingsForm.hourly_rate}
                                            onChange={e => setSettingsForm({ ...settingsForm, hourly_rate: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Other costs</label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder="0.00"
                                            className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            value={settingsForm.actual_cost}
                                            onChange={e => setSettingsForm({ ...settingsForm, actual_cost: e.target.value })}
                                        />
                                        <p className="text-[10px] text-[#697180] mt-1">Costs not from time entries, such as tools or travel.</p>
                                    </div>
                                </div>

                                <div className="border-t border-[#E3E6EB] pt-4">
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-3">Board Columns</label>
                                    {project.custom_statuses?.length > 0 ? (
                                        <div className="space-y-2 mb-4">
                                            {project.custom_statuses.map((s, index) => (
                                                <div key={s.id} className="flex items-center gap-2 p-2 bg-[#F6F7F9] rounded">
                                                    <input
                                                        type="color"
                                                        value={s.color}
                                                        onChange={(e) => handleUpdateStatusField(s, { color: e.target.value })}
                                                        className="w-6 h-6 p-0.5 border border-[#E3E6EB] rounded bg-white cursor-pointer shrink-0"
                                                        title="Column colour"
                                                    />
                                                    <input
                                                        type="text"
                                                        key={`${s.id}-${s.name}`}
                                                        defaultValue={s.name}
                                                        onBlur={(e) => handleRenameStatus(s, e.target.value)}
                                                        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                                                        className="flex-1 min-w-0 px-1.5 py-1 border border-transparent hover:border-[#E3E6EB] focus:border-[#3B54D6] bg-transparent focus:bg-white rounded text-sm font-medium text-[#1B1F27] outline-none"
                                                        title="Rename this column"
                                                    />
                                                    <select
                                                        value={s.category}
                                                        onChange={(e) => handleUpdateStatusField(s, { category: e.target.value })}
                                                        className="px-1 py-1 text-[11px] border border-[#E3E6EB] rounded bg-white text-[#4B5563] outline-none focus:border-[#3B54D6]"
                                                        title="What reports count this column as"
                                                    >
                                                        <option value="TODO">To Do</option>
                                                        <option value="IN_PROGRESS">In Progress</option>
                                                        <option value="REVIEW">Review</option>
                                                        <option value="DONE">Done</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleMoveStatus(s, -1)}
                                                        disabled={index === 0}
                                                        className="px-1 text-[#697180] hover:text-[#1B1F27] disabled:opacity-30"
                                                        title="Move left"
                                                    >
                                                        ←
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleMoveStatus(s, 1)}
                                                        disabled={index === project.custom_statuses.length - 1}
                                                        className="px-1 text-[#697180] hover:text-[#1B1F27] disabled:opacity-30"
                                                        title="Move right"
                                                    >
                                                        →
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteStatus(s.id)}
                                                        className="p-1 text-[#697180] hover:text-red-500"
                                                        title="Delete this column"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="p-3 mb-4 bg-[#F6F7F9] border border-[#E3E6EB] rounded">
                                            <p className="text-xs text-[#4B5563] mb-2">
                                                This board uses the four built-in columns: To Do, In Progress, Ready for Review and Done.
                                                Make them editable to rename, recolor or reorder them, and to add your own.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={handleSeedDefaultStatuses}
                                                className="px-3 py-1.5 bg-white border border-[#E3E6EB] rounded text-xs font-bold text-[#3B54D6] hover:border-[#3B54D6]"
                                            >
                                                Make columns editable
                                            </button>
                                        </div>
                                    )}
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            placeholder="Status name..."
                                            className="flex-1 p-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newStatusName}
                                            onChange={e => setNewStatusName(e.target.value)}
                                        />
                                        <input
                                            type="color"
                                            className="w-10 h-10 p-1 border border-[#E3E6EB] rounded cursor-pointer"
                                            value={newStatusColor}
                                            onChange={e => setNewStatusColor(e.target.value)}
                                        />
                                        <select
                                            className="p-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] bg-white"
                                            value={newStatusCategory}
                                            onChange={e => setNewStatusCategory(e.target.value)}
                                            title="What this column means to reports"
                                        >
                                            <option value="TODO">To Do</option>
                                            <option value="IN_PROGRESS">In Progress</option>
                                            <option value="REVIEW">Review</option>
                                            <option value="DONE">Done</option>
                                        </select>
                                        <button
                                            type="button"
                                            onClick={handleCreateStatus}
                                            className="px-3 py-1 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-bold text-[#4B5563]"
                                        >
                                            Add
                                        </button>
                                    </div>
                                    <p className="text-[10px] text-[#697180] mt-2 italic">
                                        Renaming a column moves its cards with it. A column that still holds cards cannot be deleted.
                                    </p>
                                </div>

                                {/* Duplicate, Save as Template & Archive Actions */}
                                <div className="pt-4 border-t border-[#E3E6EB] flex flex-wrap items-center justify-between gap-2">
                                    <button
                                        type="button"
                                        onClick={handleDuplicateProject}
                                        disabled={isDuplicatingProject}
                                        className="px-3 py-1.5 bg-[#EAEDFB] hover:bg-[#DCE2FA] text-[#3B54D6] border border-[#CBD5F2] rounded text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                                    >
                                        <Copy size={13} />
                                        <span>{isDuplicatingProject ? 'Duplicating...' : 'Duplicate Project'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSaveAsTemplate}
                                        disabled={isSavingTemplate}
                                        className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded text-xs font-semibold flex items-center gap-1.5 transition"
                                    >
                                        <Copy size={13} />
                                        <span>{isSavingTemplate ? 'Saving...' : 'Save as Template'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleToggleArchiveProject}
                                        className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition ${project?.is_archived ? 'bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'}`}
                                    >
                                        <Archive size={13} />
                                        <span>{project?.is_archived ? 'Unarchive Project' : 'Archive Project'}</span>
                                    </button>
                                </div>

                                <div className="flex justify-end gap-2 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowSettingsModal(false)}
                                        className="px-4 py-2 text-[#1B1F27] hover:bg-[#F6F7F9] rounded font-medium transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-4 py-2 bg-[#3B54D6] text-white rounded font-medium hover:bg-[#026AA7] transition-colors"
                                    >
                                        Save Changes
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
        }
    </>
);

export default SettingsModal;
