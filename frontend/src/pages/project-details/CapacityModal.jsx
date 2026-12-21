const CapacityModal = ({ PieChart, X, api, fetchProjectDetails, memberCapacities, project, setMemberCapacities, setShowCapacityModal, showCapacityModal, showToast }) => (
    <>
        {showCapacityModal && (
                    <div className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <div className="flex items-center gap-2">
                                    <PieChart size={18} className="text-[#3B54D6]" />
                                    <h3 className="font-bold text-[#1B1F27]">Resource Capacity</h3>
                                </div>
                                <button onClick={() => setShowCapacityModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <div className="p-6 space-y-4">
                                <p className="text-xs text-[#697180] mb-4">Set the weekly working hours for team members to calculate utilization correctly.</p>
                                <div className="space-y-3">
                                    {project.members_details?.map(member => (
                                        <div key={member.id} className="flex items-center justify-between p-3 bg-[#FBFBFC] border border-[#E3E6EB] rounded">
                                            <div className="flex items-center gap-2">
                                                <div className="w-8 h-8 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-xs font-bold">
                                                    {member.username?.[0]?.toUpperCase()}
                                                </div>
                                                <span className="text-sm font-bold text-[#1B1F27]">{member.username}</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    className="w-16 px-2 py-1 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                                    value={memberCapacities[member.id] || 40}
                                                    onChange={(e) => setMemberCapacities({ ...memberCapacities, [member.id]: parseInt(e.target.value) })}
                                                />
                                                <span className="text-xs font-bold text-[#697180]">H/WK</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="pt-4 flex gap-3">
                                    <button
                                        onClick={() => setShowCapacityModal(false)}
                                        className="flex-1 py-2 bg-[#EEF0F4] text-[#4B5563] font-bold rounded hover:bg-[#E3E6EB]"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={async () => {
                                            try {
                                                await Promise.all(Object.entries(memberCapacities).map(([userId, hours]) =>
                                                    api.post('/projects/capacities/set_capacity/', { user: userId, capacity_hours: hours })
                                                ));
                                                setShowCapacityModal(false);
                                                fetchProjectDetails();
                                                showToast('Capacities updated', 'success');
                                            } catch (error) { showToast('Update failed', 'error'); }
                                        }}
                                        className="flex-1 py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4]"
                                    >
                                        Save Changes
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )
        }
    </>
);

export default CapacityModal;
