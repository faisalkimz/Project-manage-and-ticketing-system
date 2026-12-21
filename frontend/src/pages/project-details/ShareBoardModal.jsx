const ShareBoardModal = ({ Share2, Trash2, X, canManageProjectMembers, copyShareLink, handleRemoveProjectMember, handleSetMemberRole, handleShareBoard, memberRoleValue, project, setShareEmail, setShowShareModal, shareEmail, showShareModal }) => (
    <>
        {showShareModal && (
                    <div className="fixed inset-0 z-50 bg-[#14181D]/50 backdrop-blur-sm flex items-center justify-center p-6" onClick={() => setShowShareModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-lg shadow-2xl overflow-hidden animate-scale-in" onClick={(e) => e.stopPropagation()}>
                            <div className="bg-gradient-to-r from-[#3B54D6] to-[#026AA7] p-6 text-white">
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="text-[16px] font-semibold flex items-center gap-2"><Share2 size={20} /> Share Board</h3>
                                    <button onClick={() => setShowShareModal(false)} className="p-1 hover:bg-white/20 rounded-full transition-colors"><X size={20} /></button>
                                </div>
                                <p className="text-blue-100 text-sm">Collaborate with your team on <strong>{project.name}</strong></p>
                            </div>

                            <div className="p-6">
                                <form onSubmit={handleShareBoard} className="flex gap-2 mb-6">
                                    <input
                                        type="email"
                                        placeholder="Enter email address"
                                        className="flex-1 px-4 py-2 border-2 border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] transition-colors"
                                        value={shareEmail}
                                        onChange={(e) => setShareEmail(e.target.value)}
                                        required
                                    />
                                    <button
                                        type="submit"
                                        className="px-6 py-2 bg-[#3B54D6] text-white rounded-lg hover:bg-[#026AA7] transition-colors text-sm font-bold shadow-md hover:shadow-lg"
                                    >
                                        Invite
                                    </button>
                                </form>

                                <div className="flex items-center justify-between p-4 bg-[#F6F7F9] rounded-lg mb-6 border border-[#E3E6EB]">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 bg-white rounded-full shadow-sm">
                                            <Share2 size={16} className="text-[#3B54D6]" />
                                        </div>
                                        <div>
                                            <p className="text-xs font-bold text-[#697180] uppercase">Public Link</p>
                                            <p className="text-sm text-[#1B1F27] font-medium truncate max-w-[200px]">{window.location.href}</p>
                                        </div>
                                    </div>
                                    <button onClick={copyShareLink} className="text-[#3B54D6] text-sm font-bold hover:underline">
                                        Copy Link
                                    </button>
                                </div>

                                <div>
                                    <h4 className="text-xs font-bold text-[#697180] uppercase mb-4">Board Members</h4>
                                    <div className="space-y-3 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                                        {project.members_details?.map((member, i) => (
                                            <div key={i} className="flex items-center gap-3 p-2 hover:bg-[#F6F7F9] rounded-lg transition-colors group">
                                                <div className="w-10 h-10 rounded-full bg-[#E3E6EB] flex items-center justify-center text-sm font-bold text-[#1B1F27] group-hover:bg-white group-hover:shadow-sm transition-all border-2 border-white">
                                                    {member.username?.[0]?.toUpperCase()}
                                                </div>
                                                <div className="flex-1">
                                                    <p className="text-sm font-bold text-[#1B1F27]">{member.username}</p>
                                                    <p className="text-xs text-[#697180]">{member.email}</p>
                                                </div>
                                                {canManageProjectMembers && String(member.id) !== String(project?.created_by) ? (
                                                    <div className="flex items-center gap-2">
                                                        <select
                                                            value={memberRoleValue(member.id)}
                                                            onChange={e => handleSetMemberRole(member.id, e.target.value)}
                                                            className="px-2 py-1 border border-[#E3E6EB] rounded text-xs font-bold text-[#697180] bg-white"
                                                        >
                                                            <option value="VIEWER">Viewer</option>
                                                            <option value="MEMBER">Member</option>
                                                            <option value="MANAGER">Manager</option>
                                                            <option value="ADMIN">Admin</option>
                                                        </select>
                                                        <button
                                                            onClick={() => handleRemoveProjectMember(member)}
                                                            className="p-1 text-[#697180] hover:text-[#C24734]"
                                                            title="Remove member"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="px-2 py-1 bg-[#EEF0F4] text-xs font-bold text-[#697180] rounded">
                                                        {memberRoleValue(member.id).charAt(0) + memberRoleValue(member.id).slice(1).toLowerCase()}
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )
        }
    </>
);

export default ShareBoardModal;
