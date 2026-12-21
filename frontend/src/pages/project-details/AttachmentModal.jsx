const AttachmentModal = ({ Paperclip, X, attachments, handleFileUpload, selectedFile, selectedTask, setSelectedFile, setShowAttachmentModal, showAttachmentModal }) => (
    <>
        {showAttachmentModal && selectedTask && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" onClick={() => setShowAttachmentModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-md p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-[#697180] uppercase">Attachments</h3>
                                <button onClick={() => setShowAttachmentModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded">
                                    <X size={16} className="text-[#697180]" />
                                </button>
                            </div>

                            {/* Upload Section */}
                            <div className="mb-4">
                                <label className="block text-xs font-semibold text-[#697180] mb-2">Upload File</label>
                                <div className="border-2 border-dashed border-[#E3E6EB] rounded-lg p-4 text-center hover:border-[#3B54D6] transition-colors">
                                    <input
                                        type="file"
                                        id="fileInput"
                                        className="hidden"
                                        onChange={(e) => setSelectedFile(e.target.files[0])}
                                    />
                                    <label htmlFor="fileInput" className="cursor-pointer">
                                        <Paperclip size={24} className="mx-auto text-[#697180] mb-2" />
                                        {selectedFile ? (
                                            <p className="text-sm text-[#1B1F27] font-medium">{selectedFile.name}</p>
                                        ) : (
                                            <p className="text-sm text-[#697180]">Click to browse or drag and drop</p>
                                        )}
                                    </label>
                                </div>
                                {selectedFile && (
                                    <button
                                        onClick={handleFileUpload}
                                        className="w-full mt-2 px-4 py-2 bg-[#3B54D6] text-white rounded hover:bg-[#026AA7] transition-colors text-sm font-medium"
                                    >
                                        Upload
                                    </button>
                                )}
                            </div>

                            {/* Existing Attachments */}
                            {attachments.length > 0 && (
                                <div>
                                    <label className="block text-xs font-semibold text-[#697180] uppercase mb-2">Current Attachments</label>
                                    <div className="space-y-2 max-h-48 overflow-y-auto">
                                        {attachments.map((att, i) => (
                                            <div key={i} className="flex items-center gap-3 p-2 bg-[#F6F7F9] rounded hover:bg-[#EEF0F4] transition-colors">
                                                <Paperclip size={16} className="text-[#697180]" />
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-sm text-[#1B1F27] truncate">{att.file_name || 'Attachment'}</p>
                                                    <p className="text-xs text-[#697180]">
                                                        {new Date(att.created_at).toLocaleDateString()}
                                                    </p>
                                                </div>
                                                <a
                                                    href={att.file}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[#3B54D6] hover:text-[#026AA7] text-sm"
                                                >
                                                    View
                                                </a>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )
        }
    </>
);

export default AttachmentModal;
