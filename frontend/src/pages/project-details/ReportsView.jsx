import { Edit2, Info, BarChart, TrendingUp, Plus } from 'lucide-react';

export function ReportsView({ project, sprints, retrospectives, capacities, setShowRetroModal, setActiveSprintForRetro, selectedReportSprint, setSelectedReportSprint, reportType, setReportType, setShowCapacityModal, reportData, isLoadingReports, timeEntries }) {
    return (
        <>
<div className="flex-1 p-8 overflow-y-auto">
                            <div className="max-w-5xl mx-auto space-y-8">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-[20px] font-semibold text-[#1B1F27]">Agile Reports</h2>
                                        <p className="text-sm text-[#697180] mt-1">Insights into team performance and project velocity.</p>
                                    </div>
                                    <div className="flex gap-3">
                                        <select
                                            value={selectedReportSprint || ''}
                                            onChange={(e) => setSelectedReportSprint(e.target.value)}
                                            className="px-3 py-2 border border-[#E3E6EB] rounded text-sm font-bold bg-white text-[#1B1F27] outline-none hover:border-[#3B54D6]"
                                        >
                                            <option value="">All Sprints</option>
                                            {sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                        </select>
                                        <select
                                            value={reportType}
                                            onChange={(e) => setReportType(e.target.value)}
                                            className="px-3 py-2 border border-[#E3E6EB] rounded text-sm font-bold bg-[#3B54D6] text-white outline-none"
                                        >
                                            <option value="BURNDOWN">Burndown Chart</option>
                                            <option value="VELOCITY">Velocity Report</option>
                                            <option value="BURNUP">Burnup Chart</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Total Velocity</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">
                                            {sprints.filter(s => s.status === 'COMPLETED').reduce((acc, s) => acc + (s.completed_points || 0), 0)}
                                        </p>
                                        <p className="text-xs text-[#00875A] font-medium mt-2">↑ 12% from last cycle</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Avg Story Points</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">
                                            {sprints.length > 0 ? (sprints.reduce((acc, s) => acc + (s.tasks?.reduce((tAcc, t) => tAcc + (t.story_points || 0), 0) || 0), 0) / sprints.length).toFixed(1) : 0}
                                        </p>
                                        <p className="text-xs text-[#697180] mt-2">Per Sprint</p>
                                    </div>
                                    <div
                                        className="bg-white border border-[#E3E6EB] p-6 rounded-lg hover:border-[#3B54D6] cursor-pointer transition-all active:scale-[0.98] group"
                                        onClick={() => setShowCapacityModal(true)}
                                    >
                                        <div className="flex items-center justify-between mb-1">
                                            <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest group-hover:text-[#3B54D6]">Total Capacity</p>
                                            <Edit2 size={12} className="text-[#EEF0F4] group-hover:text-[#3B54D6]" />
                                        </div>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">
                                            {capacities.reduce((acc, c) => acc + (c.capacity_hours || 0), 0) || (project.members_details?.length * 40)}h
                                        </p>
                                        <p className="text-xs text-[#697180] mt-2">Team Weekly (Manage)</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Team Availability</p>
                                        <p className="text-[22px] font-semibold text-[#3B54D6]">92%</p>
                                        <p className="text-xs text-[#00875A] font-medium mt-2">Stable (Last 30 days)</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Billable Time</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">
                                            {Math.round(timeEntries.filter(e => e.is_billable).reduce((acc, e) => acc + (e.duration_minutes || 0), 0) / 60)}h
                                        </p>
                                        <p className="text-xs text-[#00875A] font-medium mt-2">78% of total tracked</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">SLA Compliance</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">94.2%</p>
                                        <p className="text-xs text-[#00875A] font-medium mt-2">↑ 2.1% from target</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Task Cycle Time</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">4.2d</p>
                                        <p className="text-xs text-[#697180] mt-2">Avg duration in In Progress</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Resource Cost</p>
                                        <p className="text-[22px] font-semibold text-[#C0442E]">$12,450</p>
                                        <p className="text-xs text-[#697180] mt-2">Projected vs $15k Budget</p>
                                    </div>
                                </div>

                                {/* Interactive Charts */}
                                <div className="bg-white border border-[#E3E6EB] rounded-lg p-8 min-h-[500px] flex flex-col items-center shadow-sm">
                                    {reportType === 'BURNDOWN' && (
                                        <div className="w-full space-y-6 animate-in fade-in slide-in-from-bottom-2">
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <h3 className="font-bold text-[#1B1F27] text-lg">Sprint Burndown</h3>
                                                    <p className="text-xs text-[#697180]">{sprints.find(s => s.id == selectedReportSprint)?.name || 'Select a sprint to see data'}</p>
                                                </div>
                                                <div className="flex items-center gap-6 text-[10px] font-bold uppercase tracking-wider">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-3 h-0.5 bg-[#7186E8] rounded-full"></div>
                                                        <span className="text-[#697180]">Ideal Burn</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-3 h-0.5 bg-[#C0442E] rounded-full"></div>
                                                        <span className="text-[#697180]">Actual Burn</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="h-80 w-full relative bg-[#F6F7F9]/30 rounded-lg border border-[#E3E6EB]/50 p-4">
                                                {isLoadingReports ? (
                                                    <div className="absolute inset-0 flex items-center justify-center bg-white/50 z-10">
                                                        <div className="h-8 w-8 rounded-full bg-[#E8EAEE] animate-pulse" />
                                                    </div>
                                                ) : (
                                                    <div className="w-full h-full relative">
                                                        {/* Y-Axis Labels */}
                                                        <div className="absolute -left-10 inset-y-0 flex flex-col justify-between text-[10px] font-bold text-[#697180] py-1">
                                                            <span>{reportData.burndown.ideal?.[0]?.points || 0}</span>
                                                            <span>{Math.round((reportData.burndown.ideal?.[0]?.points || 0) / 2)}</span>
                                                            <span>0</span>
                                                        </div>

                                                        <svg className="w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
                                                            {/* Grid Lines */}
                                                            {[0, 25, 50, 75, 100].map(y => (
                                                                <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#EEF0F4" strokeWidth="0.5" strokeDasharray="2,2" />
                                                            ))}

                                                            {/* Ideal Line */}
                                                            {reportData.burndown.ideal?.length > 1 && (
                                                                <line
                                                                    x1="0" y1="0"
                                                                    x2="100" y2="100"
                                                                    stroke="#7186E8" strokeWidth="1" strokeDasharray="4,4"
                                                                    className="opacity-60"
                                                                />
                                                            )}

                                                            {/* Actual Line (Dynamic Path) */}
                                                            {reportData.burndown.actual?.length > 0 && (
                                                                <>
                                                                    <path
                                                                        d={`M ${reportData.burndown.actual.map((d, i) => {
                                                                            const daysCount = reportData.burndown.ideal?.length || 1;
                                                                            const x = (i / Math.max(daysCount - 1, 1)) * 100;
                                                                            const totalPoints = parseFloat(reportData.burndown.ideal?.[0]?.points) || 1;
                                                                            const points = parseFloat(d.points) || 0;
                                                                            const y = 100 - (points / totalPoints) * 100;
                                                                            return `${x},${y}`;
                                                                        }).join(' L ')}`}
                                                                        fill="none"
                                                                        stroke="#C0442E"
                                                                        strokeWidth="2"
                                                                        strokeLinecap="round"
                                                                        strokeLinejoin="round"
                                                                        vectorEffect="non-scaling-stroke"
                                                                        className="drop-shadow-sm"
                                                                    />
                                                                    {/* Data points */}
                                                                    {reportData.burndown.actual.map((d, i) => {
                                                                        const daysCount = reportData.burndown.ideal?.length || 1;
                                                                        const x = (i / Math.max(daysCount - 1, 1)) * 100;
                                                                        const totalPoints = reportData.burndown.ideal?.[0]?.points || 1;
                                                                        const y = 100 - (d.points / totalPoints) * 100;
                                                                        return (
                                                                            <circle
                                                                                key={i}
                                                                                cx={x} cy={y} r="1.5"
                                                                                fill="#C0442E"
                                                                                className="hover:r-2 transition-all cursor-pointer"
                                                                            />
                                                                        );
                                                                    })}
                                                                </>
                                                            )}
                                                        </svg>
                                                    </div>
                                                )}
                                            </div>
                                            <div className="bg-[#F0EDFB] p-4 rounded-lg border border-[#45328633]">
                                                <div className="flex gap-2">
                                                    <Info size={16} className="text-[#443B8E] shrink-0 mt-0.5" />
                                                    <p className="text-sm text-[#443B8E]">
                                                        <strong>Sprint Burndown:</strong> Shows how much work has been completed and how much work remains.
                                                        The red line represents actual work remaining, while the dashed blue line represents the ideal rate of completion.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {reportType === 'VELOCITY' && (
                                        <div className="w-full space-y-8 animate-in fade-in slide-in-from-bottom-2">
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <h3 className="font-bold text-[#1B1F27] text-lg">Team Velocity</h3>
                                                    <p className="text-xs text-[#697180]">Story points completed per sprint.</p>
                                                </div>
                                                <div className="px-4 py-2 bg-[#F6F7F9] rounded-lg border border-[#E3E6EB]">
                                                    <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest">Average Velocity</p>
                                                    <p className="text-[16px] font-semibold text-[#3B54D6]">
                                                        {reportData.velocity.length > 0 ? (reportData.velocity.reduce((acc, v) => acc + v.points, 0) / reportData.velocity.length).toFixed(1) : 0} pts
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="h-80 w-full flex items-end gap-6 px-10 pb-12 border-b border-[#E3E6EB] relative">
                                                {/* Y Axis Guide */}
                                                <div className="absolute left-0 inset-y-0 flex flex-col justify-between text-[10px] font-bold text-[#E3E6EB] py-12 pointer-events-none">
                                                    <div className="border-t border-[#E3E6EB] w-full" />
                                                    <div className="border-t border-[#E3E6EB] w-full" />
                                                    <div className="border-t border-[#E3E6EB] w-full" />
                                                </div>

                                                {reportData.velocity.map((d, i) => {
                                                    const maxPoints = Math.max(...reportData.velocity.map(v => v.points), 1);
                                                    const height = (d.points / maxPoints) * 100;
                                                    const isLowVelocity = d.points < (reportData.velocity.reduce((acc, v) => acc + v.points, 0) / reportData.velocity.length) * 0.7;

                                                    return (
                                                        <div key={i} className="flex-1 flex flex-col items-center gap-3 group relative h-full justify-end">
                                                            <div className="relative w-full flex flex-col items-center justify-end h-full">
                                                                <div
                                                                    className={`w-12 rounded-t-lg transition-all duration-700 delay-[${i * 100}ms] hover:brightness-110 shadow-sm ${isLowVelocity ? 'bg-amber-400' : 'bg-gradient-to-t from-[#2E42B4] to-[#3B54D6]'}`}
                                                                    style={{ height: `${height}%` }}
                                                                />
                                                                <div className="absolute -top-10 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-all bg-[#1B1F27] text-white text-[10px] px-2 py-1 rounded-md font-bold shadow-xl z-10 whitespace-nowrap scale-95 group-hover:scale-100">
                                                                    {d.points} Points
                                                                </div>
                                                            </div>
                                                            <div className="absolute -bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center">
                                                                <span className="text-[10px] font-bold text-[#1B1F27] whitespace-nowrap">{d.sprint}</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                                {reportData.velocity.length === 0 && (
                                                    <div className="w-full h-full flex flex-col items-center justify-center text-[#697180] gap-4">
                                                        <BarChart size={48} className="text-[#E3E6EB]" />
                                                        <p className="italic text-sm">Complete some sprints to see velocity data.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {reportType === 'BURNUP' && (
                                        <div className="w-full space-y-6 animate-in fade-in slide-in-from-bottom-2">
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <h3 className="font-bold text-[#1B1F27] text-lg">Sprint Burnup</h3>
                                                    <p className="text-xs text-[#697180]">Scope changes vs completion trend.</p>
                                                </div>
                                                <div className="flex items-center gap-6 text-[10px] font-bold uppercase tracking-wider">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-3 h-0.5 bg-[#7186E8] border border-dashed rounded-full"></div>
                                                        <span className="text-[#697180]">Total Scope</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-3 h-0.5 bg-[#00875A] rounded-full"></div>
                                                        <span className="text-[#697180]">Completed</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="h-80 w-full relative bg-[#F6F7F9]/30 rounded-lg border border-[#E3E6EB]/50 p-4">
                                                {reportData.burnup?.length > 0 ? (
                                                    <svg className="w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
                                                        {[0, 25, 50, 75, 100].map(y => (
                                                            <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#EEF0F4" strokeWidth="0.5" strokeDasharray="2,2" />
                                                        ))}

                                                        {/* Scope Line (Dynamic/Flat Goal) */}
                                                        <path
                                                            d={`M ${reportData.burnup.map((d, i) => {
                                                                const x = (i / Math.max(reportData.burnup.length - 1, 1)) * 100;
                                                                const maxScope = Math.max(...reportData.burnup.map(b => parseFloat(b.total_scope) || 0), 1);
                                                                const y = 100 - ((parseFloat(d.total_scope) || 0) / maxScope) * 100;
                                                                return `${x},${y}`;
                                                            }).join(' L ')}`}
                                                            fill="none"
                                                            stroke="#7186E8"
                                                            strokeWidth="1"
                                                            strokeDasharray="4,4"
                                                            className="opacity-50"
                                                        />

                                                        {/* Completed Line */}
                                                        <path
                                                            d={`M ${reportData.burnup.map((d, i) => {
                                                                const x = (i / Math.max(reportData.burnup.length - 1, 1)) * 100;
                                                                const maxScope = Math.max(...reportData.burnup.map(b => b.total_scope), 1);
                                                                const y = 100 - (d.completed / maxScope) * 100;
                                                                return `${x},${y}`;
                                                            }).join(' L ')}`}
                                                            fill="rgba(0, 135, 90, 0.05)"
                                                            stroke="#00875A"
                                                            strokeWidth="2.5"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            vectorEffect="non-scaling-stroke"
                                                            className="drop-shadow-sm"
                                                        />
                                                    </svg>
                                                ) : (
                                                    <div className="w-full h-full flex flex-col items-center justify-center text-[#697180] gap-2">
                                                        <TrendingUp size={48} className="text-[#E3E6EB]" />
                                                        <p className="italic text-sm">Not enough data for burnup trend.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                {/* Sprint Retrospectives */}
                                <div className="space-y-4 pt-8 border-t border-[#E3E6EB]">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-[15px] font-semibold text-[#1B1F27]">Sprint Retrospectives</h3>
                                        {sprints.some(s => s.status === 'COMPLETED') && (
                                            <button
                                                onClick={() => {
                                                    const lastSprint = sprints.filter(s => s.status === 'COMPLETED').sort((a, b) => new Date(b.end_date) - new Date(a.end_date))[0];
                                                    setActiveSprintForRetro(lastSprint);
                                                    setShowRetroModal(true);
                                                }}
                                                className="text-sm font-bold text-[#3B54D6] hover:underline flex items-center gap-1"
                                            >
                                                <Plus size={14} /> New Retrospective
                                            </button>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {retrospectives.map(retro => (
                                            <div key={retro.id} className="bg-white border border-[#E3E6EB] rounded-lg p-6 shadow-sm hover:border-[#3B54D6] transition-colors">
                                                <div className="flex items-center justify-between mb-4">
                                                    <h4 className="font-bold text-[#1B1F27]">{sprints.find(s => s.id === retro.sprint)?.name || 'Completed Sprint'}</h4>
                                                    <span className="text-[10px] font-bold text-[#00875A] bg-[#E6F4EC] px-2 py-0.5 rounded uppercase">ARCHIVED</span>
                                                </div>
                                                <div className="space-y-4">
                                                    <div>
                                                        <p className="text-[10px] font-bold text-[#697180] uppercase mb-1">Successes</p>
                                                        <p className="text-sm text-[#4B5563] italic leading-relaxed">"{retro.what_went_well}"</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-[10px] font-bold text-[#C0442E] uppercase mb-1">Action Items</p>
                                                        <p className="text-sm text-[#1B1F27] font-medium">• {retro.action_items}</p>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                        {retrospectives.length === 0 && (
                                            <div className="md:col-span-2 text-center py-12 bg-[#F6F7F9] rounded-lg border-2 border-dashed border-[#E3E6EB]">
                                                <p className="text-[#697180] text-sm">No retrospectives recorded yet. Complete a sprint to start learning.</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div >
        </>
    );
}

