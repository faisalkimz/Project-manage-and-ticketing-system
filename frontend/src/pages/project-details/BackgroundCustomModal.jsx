const BackgroundCustomModal = ({ X, handleUpdateBackground, project, setShowBackgroundModal, showBackgroundModal }) => (
    <>
        {showBackgroundModal && (
                    <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4 backdrop-blur-[2px] animate-in fade-in duration-200">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between">
                                <h3 className="font-bold text-[#1B1F27]">Board Background</h3>
                                <button onClick={() => setShowBackgroundModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <div className="p-6">
                                <p className="text-xs text-[#697180] mb-4 font-medium">Choose a color for your board header and atmosphere.</p>
                                <div className="grid grid-cols-4 gap-3">
                                    {[
                                        '#F6F7F9', '#3B54D6', '#00875A', '#C24734',
                                        '#D08A2C', '#00A3BF', '#6B5285', '#253858',
                                        '#2E42B4', '#1F6B4A', '#9E3523', '#FFAB00',
                                        '#FFFFFF', '#344563', '#EAEDFB', '#E6F4EC'
                                    ].map(color => (
                                        <button
                                            key={color}
                                            onClick={() => handleUpdateBackground(color)}
                                            className={`w-full aspect-square rounded-sm border-2 transition-all hover:scale-110 active:scale-95 ${project.background_color === color ? 'border-[#3B54D6] ring-2 ring-[#3B54D6]/20' : 'border-transparent'}`}
                                            style={{ backgroundColor: color }}
                                        />
                                    ))}
                                </div>
                                <div className="mt-6 pt-4 border-t border-[#E3E6EB]">
                                    <button
                                        onClick={() => handleUpdateBackground('#FBFBFC')}
                                        className="w-full py-2 text-sm font-bold text-[#4B5563] hover:bg-[#EEF0F4] rounded transition-colors"
                                    >
                                        Reset to default
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )
        }
    </>
);

export default BackgroundCustomModal;
