import React from 'react';
import { X, Target, Loader2, AlertTriangle, ShieldCheck, CheckCircle2, TrendingUp, AlertCircle } from 'lucide-react';
import { SkeletonList } from './Skeleton';

const AiRiskModal = ({
    isOpen,
    onClose,
    isLoading,
    riskData,
    onRerun,
    onSave,
    isSaving = false,
    saved = false,
}) => {
    if (!isOpen) return null;

    const riskLevel = riskData?.risk_level || 'LOW';
    const trend = riskData?.trend;
    const trendLabel = {
        IMPROVING: 'Improving',
        WORSENING: 'Worsening',
        STABLE: 'Stable',
        UNKNOWN: 'Not enough history',
    }[trend?.direction] || 'Not enough history';

    const getRiskBadge = (level) => {
        switch (level) {
            case 'CRITICAL':
                return {
                    bg: 'bg-red-50 border-red-200 text-red-700',
                    icon: <AlertTriangle size={24} className="text-red-600" />,
                    label: 'Critical Risk',
                    sub: 'High probability of milestone delivery delay'
                };
            case 'HIGH':
                return {
                    bg: 'bg-orange-50 border-orange-200 text-orange-700',
                    icon: <AlertCircle size={24} className="text-orange-600" />,
                    label: 'High Risk',
                    sub: 'Bottlenecks detected in active sprint'
                };
            case 'MEDIUM':
                return {
                    bg: 'bg-amber-50 border-amber-200 text-amber-700',
                    icon: <TrendingUp size={24} className="text-amber-600" />,
                    label: 'Moderate Risk',
                    sub: 'Minor backlog impediments observed'
                };
            default:
                return {
                    bg: 'bg-emerald-50 border-emerald-200 text-emerald-700',
                    icon: <ShieldCheck size={24} className="text-emerald-600" />,
                    label: 'Healthy / Low Risk',
                    sub: 'Project velocity aligns with milestone targets'
                };
        }
    };

    const badge = getRiskBadge(riskLevel);

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <div className="bg-white rounded-lg max-w-2xl w-full p-6 shadow-2xl border border-[#E3E6EB] animate-in zoom-in-95 duration-150">
                {/* Header */}
                <div className="flex items-center justify-between pb-4 border-b border-[#E3E6EB]">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-[#EEF0F4] flex items-center justify-center text-[#3B54D6]">
                            <AlertTriangle size={20} />
                        </div>
                        <div>
                            <h3 className="text-[16px] font-semibold text-[#1B1F27]">Delivery risk review</h3>
                            <p className="text-xs text-[#697180]">Checks project velocity, overdue tasks and bottleneck milestones</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-1 hover:bg-[#EEF0F4] rounded-full text-[#697180]">
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                {isLoading ? (
                    <div className="py-6"><SkeletonList items={4} /></div>
                ) : riskData ? (
                    <div className="py-5 space-y-5 max-h-[60vh] overflow-y-auto custom-scrollbar pr-1">
                        {/* Risk Score Card */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className={`p-4 rounded-lg border flex flex-col items-center justify-center text-center ${badge.bg}`}>
                                <div className="mb-1">{badge.icon}</div>
                                <div className="text-2xl font-black">{badge.label}</div>
                                <span className="text-[11px] font-semibold mt-1 opacity-80">{badge.sub}</span>
                            </div>

                            <div className="md:col-span-2 p-4 bg-[#F6F7F9] rounded-lg border border-[#E3E6EB] flex flex-col justify-center">
                                <span className="text-[10px] font-bold text-[#697180] uppercase tracking-wider mb-1">Summary</span>
                                <p className="text-xs text-[#1B1F27] leading-relaxed">
                                    {riskData.summary || 'Project backlog velocity is stable. Continue monitoring scheduled release milestones.'}
                                </p>
                            </div>
                        </div>

                        {/* Weekly history trend from real project data */}
                        {trend && (
                            <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                                <h4 className="text-xs font-bold text-[#1B1F27] uppercase tracking-wider mb-2.5">
                                    History trend · {trendLabel}
                                </h4>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                                    {(trend.weeks || []).map(week => (
                                        <div key={week.week_start} className="rounded-lg border border-[#EEF0F4] bg-[#FBFBFC] p-2">
                                            <div className="text-[10px] font-semibold text-[#697180]">{week.week_start}</div>
                                            <div className="text-xs text-[#1B1F27] mt-0.5">
                                                {week.completed} done · {week.created} new
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                {trend.reasons?.length > 0 && (
                                    <ul className="space-y-1">
                                        {trend.reasons.map((reason, index) => (
                                            <li key={index} className="text-xs text-[#4B5563] flex items-start gap-2">
                                                <span className="text-[#697180] mt-0.5">-</span>
                                                <span>{reason}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                <p className="text-[11px] text-[#697180] mt-2">
                                    Built from task creation dates, status history and open risks in this project.
                                </p>
                            </div>
                        )}

                        {/* Recommendations */}
                        {riskData.recommendations && riskData.recommendations.length > 0 && (
                            <div className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                                <h4 className="text-xs font-bold text-[#1B1F27] uppercase tracking-wider mb-2.5 flex items-center gap-2">
                                    <Target size={14} className="text-[#3B54D6]" /> Recommendations
                                </h4>
                                <ul className="space-y-2">
                                    {riskData.recommendations.map((rec, i) => (
                                        <li key={i} className="text-xs text-[#1B1F27] flex items-start gap-2.5 bg-[#FBFBFC] p-2.5 rounded-lg border border-[#E3E6EB]">
                                            <span className="w-4 h-4 rounded-full bg-[#EEF0F4] text-[#4B5563] font-bold flex items-center justify-center shrink-0 text-[10px] mt-0.5">{i + 1}</span>
                                            <span className="leading-snug font-medium">{rec}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="py-12 text-center text-sm text-[#697180]">
                        <p>No risk assessment generated yet.</p>
                        <button onClick={onRerun} className="mt-3 px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-xs font-bold">
                            Run risk review
                        </button>
                    </div>
                )}

                {/* Footer */}
                <div className="pt-4 border-t border-[#E3E6EB] flex items-center justify-between">
                    <span className="text-[11px] text-[#697180]">Uses live AI when a key is set, otherwise built-in rules.</span>
                    <div className="flex gap-2">
                        {onSave && (
                            <button
                                onClick={onSave}
                                disabled={isLoading || isSaving || saved}
                                className="px-3 py-1.5 border border-[#E3E6EB] hover:bg-[#F6F7F9] text-xs font-bold text-[#4B5563] rounded-lg transition-colors disabled:opacity-50"
                            >
                                {saved ? 'Report saved' : isSaving ? 'Saving...' : 'Save report'}
                            </button>
                        )}
                        <button
                            onClick={onRerun}
                            disabled={isLoading}
                            className="px-3 py-1.5 border border-[#E3E6EB] hover:bg-[#F6F7F9] text-xs font-bold text-[#4B5563] rounded-lg transition-colors"
                        >
                            Re-analyze
                        </button>
                        <button
                            onClick={onClose}
                            className="px-4 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold transition-colors"
                        >
                            Done
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AiRiskModal;

