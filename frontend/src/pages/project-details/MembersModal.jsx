const MembersModal = ({ Trash2, X, allUsers, canManageProjectMembers, handleAssignMember, handleRemoveProjectMember, handleSetMemberRole, handleToggleAssignee, memberRoleValue, memberSearchQuery, newMemberRole, pendingMemberId, project, selectedTask, setMemberSearchQuery, setNewMemberRole, setPendingMemberId, setShowMembersModal, showMembersModal }) => (
    <>
        {showMembersModal && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6 bg-black/40 backdrop-blur-xs" onClick={() => setShowMembersModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-sm p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-[#697180] uppercase">
                                    {selectedTask ? 'Assign Members' : 'Project Members'}
                                </h3>
                                <button onClick={() => setShowMembersModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded">
                                    <X size={16} className="text-[#697180]" />
                                </button>
                            </div>
                            <input
                                type="text"
                                placeholder="Search members..."
                                value={memberSearchQuery}
                                onChange={(e) => setMemberSearchQuery(e.target.value)}
                                className="w-full px-3 py-2 mb-3 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                            />
                            <div className="space-y-1 max-h-64 overflow-y-auto custom-scrollbar">
                                {allUsers
                                    .filter(u => u.username.toLowerCase().includes(memberSearchQuery.toLowerCase()))
                                    .map((member) => {
                                        const isProjectMember = project.members?.includes(member.id);
                                        const isCreator = String(member.id) === String(project.created_by);
                                        const isAssigned = selectedTask ? (
                                            (selectedTask.assignees_details && selectedTask.assignees_details.some(a => a.id === member.id)) ||
                                            (selectedTask.assignees && selectedTask.assignees.some(a => (typeof a === 'object' ? a.id : a) === member.id)) ||
                                            selectedTask.assigned_to === member.id
                                        ) : false;

                                        return (
                                            <div
                                                key={member.id}
                                                className={`flex items-center gap-2 p-2 rounded transition-colors ${isAssigned ? 'bg-[#EAEDFB]' : 'hover:bg-[#F6F7F9]'
                                                    }`}
                                            >
                                                <div className="w-8 h-8 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-xs font-semibold">
                                                    {member.username?.[0]?.toUpperCase()}
                                                </div>
                                                <div className="flex-1 min-w-0 text-left">
                                                    <p className="text-sm text-[#1B1F27] truncate">{member.username}</p>
                                                    {isProjectMember && !selectedTask && <p className="text-[10px] text-[#00875A] font-bold uppercase">Member</p>}
                                                </div>
                                                {selectedTask ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleAssignee(member.id)}
                                                        className={`px-2 py-1 rounded text-xs font-bold ${isAssigned ? 'text-[#3B54D6]' : 'text-[#697180] hover:bg-[#EEF0F4]'}`}
                                                    >
                                                        {isAssigned ? '✓' : 'Add'}
                                                    </button>
                                                ) : isProjectMember ? (
                                                    canManageProjectMembers && !isCreator ? (
                                                        <div className="flex items-center gap-1">
                                                            <select
                                                                value={memberRoleValue(member.id)}
                                                                onChange={(e) => handleSetMemberRole(member.id, e.target.value)}
                                                                className="px-1.5 py-1 bg-white border border-[#E3E6EB] rounded text-[11px] font-bold text-[#1B1F27] outline-none focus:border-[#3B54D6] cursor-pointer"
                                                                title={`Role for ${member.username}`}
                                                            >
                                                                <option value="VIEWER">Viewer</option>
                                                                <option value="MEMBER">Member</option>
                                                                <option value="MANAGER">Manager</option>
                                                                <option value="ADMIN">Admin</option>
                                                            </select>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRemoveProjectMember(member)}
                                                                className="p-1 text-[#697180] hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                                                title={`Remove ${member.username}`}
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span className="px-2 py-1 bg-[#EEF0F4] text-[10px] font-bold text-[#697180] uppercase rounded">
                                                            {memberRoleValue(member.id)}
                                                        </span>
                                                    )
                                                ) : pendingMemberId === member.id ? (
                                                    <div className="flex items-center gap-1">
                                                        <select
                                                            value={newMemberRole}
                                                            onChange={(e) => setNewMemberRole(e.target.value)}
                                                            className="px-1.5 py-1 bg-white border border-[#E3E6EB] rounded text-[11px] font-bold text-[#1B1F27] outline-none focus:border-[#3B54D6] cursor-pointer"
                                                            title={`Role for ${member.username}`}
                                                        >
                                                            <option value="VIEWER">Viewer</option>
                                                            <option value="MEMBER">Member</option>
                                                            <option value="MANAGER">Manager</option>
                                                            <option value="ADMIN">Admin</option>
                                                        </select>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleAssignMember(member.id, newMemberRole)}
                                                            className="px-2 py-1 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-[11px] font-bold rounded"
                                                        >
                                                            Add
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => { setPendingMemberId(null); setNewMemberRole('MEMBER'); }}
                                                            className="p-1 text-[#697180] hover:bg-[#EEF0F4] rounded"
                                                            title="Cancel"
                                                        >
                                                            <X size={12} />
                                                        </button>
                                                    </div>
                                                ) : canManageProjectMembers ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => { setPendingMemberId(member.id); setNewMemberRole('MEMBER'); }}
                                                        className="px-2 py-1 text-[11px] font-bold text-[#3B54D6] hover:bg-[#EAEDFB] rounded"
                                                    >
                                                        Add
                                                    </button>
                                                ) : null}
                                            </div>
                                        );
                                    })}
                            </div>
                            {selectedTask && (
                                <div className="mt-4 pt-3 border-t border-[#E3E6EB] flex justify-end">
                                    <button
                                        type="button"
                                        onClick={() => setShowMembersModal(false)}
                                        className="px-4 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-xs font-bold rounded transition"
                                    >
                                        Done
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                )
        }
    </>
);

export default MembersModal;
