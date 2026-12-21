const BackgroundModal = ({ Check, X, handleUpdateBackground, project, setShowBackgroundModal, showBackgroundModal }) => (
    <>
        {showBackgroundModal && (
                    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowBackgroundModal(false)}>
                        <div className="bg-white rounded w-full max-w-sm" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center justify-between p-4 border-b border-[#E3E6EB]">
                                <h3 className="font-semibold text-[#1B1F27]">Change Background</h3>
                                <button onClick={() => setShowBackgroundModal(false)} className="text-[#697180] hover:text-[#1B1F27]">
                                    <X size={20} />
                                </button>
                            </div>
                            <div className="p-4 grid grid-cols-3 gap-2">
                                {['#3B54D6', '#D29034', '#26794F', '#B04632', '#6B5285', '#CD5A91', '#00AECC', '#838C91', '#1B1F27'].map(color => (
                                    <button
                                        key={color}
                                        onClick={() => handleUpdateBackground(color)}
                                        className="h-16 rounded hover:opacity-90 transition-opacity relative"
                                        style={{ backgroundColor: color }}
                                    >
                                        {project.background_color === color && (
                                            <div className="absolute inset-0 flex items-center justify-center">
                                                <Check size={24} className="text-white" />
                                            </div>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                )
        }
    </>
);

export default BackgroundModal;
