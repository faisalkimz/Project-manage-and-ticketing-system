import { Plus, Package, Calendar } from 'lucide-react';

export function ReleasesView({ releases, setShowReleaseModal, handleToggleRelease }) {
    return (
        <>
<div className="flex-1 p-8 overflow-y-auto">
                            <div className="max-w-4xl mx-auto space-y-6">
                                <div className="flex items-center justify-between">
                                    <h2 className="text-[20px] font-semibold text-[#1B1F27]">Releases</h2>
                                    <button
                                        onClick={() => setShowReleaseModal(true)}
                                        className="px-4 py-2 bg-[#3B54D6] text-white rounded font-bold text-sm flex items-center gap-2"
                                    >
                                        <Plus size={16} /> Create Release
                                    </button>
                                </div>

                                <div className="space-y-4">
                                    {releases.map(release => (
                                        <div key={release.id} className="bg-white border border-[#E3E6EB] rounded-lg p-6 shadow-sm flex items-center justify-between">
                                            <div className="flex items-center gap-4">
                                                <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${release.is_released ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EAEDFB] text-[#3B54D6]'}`}>
                                                    <Package size={24} />
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-3">
                                                        <h3 className="font-bold text-[#1B1F27] text-lg">{release.name}</h3>
                                                        <span className="bg-[#EEF0F4] text-[#4B5563] text-[11px] font-bold px-2 py-0.5 rounded uppercase">{release.version}</span>
                                                    </div>
                                                    <p className="text-sm text-[#697180] mt-1">{release.description}</p>
                                                    <div className="flex items-center gap-4 mt-2">
                                                        <span className="text-xs text-[#697180] flex items-center gap-1.5 font-medium">
                                                            <CalendarIcon size={12} /> {new Date(release.release_date).toLocaleDateString()}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex flex-col items-end gap-3">
                                                <span className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase ${release.is_released ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#D08A2C]/10 text-[#D08A2C]'}`}>
                                                    {release.is_released ? 'Released' : 'Unreleased'}
                                                </span>
                                                <button
                                                    onClick={() => handleToggleRelease(release.id, release.is_released)}
                                                    className={`px-4 py-1.5 rounded text-xs font-bold transition-colors ${release.is_released ? 'bg-[#EEF0F4] text-[#1B1F27] hover:bg-[#E3E6EB]' : 'bg-[#3B54D6] text-white hover:bg-[#2E42B4]'}`}
                                                >
                                                    {release.is_released ? 'Roll back' : 'Release now'}
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                    {releases.length === 0 && (
                                        <div className="text-center py-20 bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                            <Package size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                            <p className="text-[#697180]">No releases planned yet.</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
        </>
    );
}

