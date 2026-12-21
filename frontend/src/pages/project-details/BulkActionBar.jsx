const BulkActionBar = ({ Layers, Trash2, X, columns, confirm, handleBulkOperation, selectedTaskIds, setIsBulkMode, setSelectedTaskIds }) => (
    <>
        {selectedTaskIds.length > 0 && (
                    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#1B1F27] text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-6 animate-in slide-in-from-bottom-4">
                        <div className="flex items-center gap-2 border-r border-[#4B5563] pr-6">
                            <span className="text-sm font-bold">{selectedTaskIds.length} tasks selected</span>
                            <button
                                onClick={() => { setSelectedTaskIds([]); setIsBulkMode(false); }}
                                className="p-1 hover:bg-[#4B5563] rounded text-[#B0B7C3]"
                            >
                                <X size={14} />
                            </button>
                        </div>

                        <div className="flex items-center gap-4">
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-[#B0B7C3] font-bold uppercase tracking-wider">Move to:</span>
                                <div className="flex gap-1">
                                    {columns.map(col => (
                                        <button
                                            key={col.id}
                                            onClick={() => handleBulkOperation('update_status', col.id)}
                                            className="px-2 py-1 bg-[#4B5563] hover:bg-[#697180] rounded text-[10px] font-bold uppercase transition-colors"
                                        >
                                            {col.title}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="w-px h-6 bg-[#4B5563]" />

                            <button
                                onClick={() => handleBulkOperation('archive')}
                                className="flex items-center gap-2 px-3 py-1.5 bg-[#4B5563] hover:bg-amber-600 transition-colors rounded text-xs font-bold"
                            >
                                <Layers size={14} /> Archive Selected
                            </button>

                            <button
                                onClick={async () => {
                                    const ok = await confirm({
                                        title: 'Bulk Delete Tasks',
                                        message: `Are you sure you want to permanently delete ${selectedTaskIds.length} tasks?`,
                                        confirmText: 'Delete Tasks',
                                        isDanger: true,
                                    });
                                    if (ok) {
                                        handleBulkOperation('delete');
                                    }
                                }}
                                className="flex items-center gap-2 px-3 py-1.5 bg-[#4B5563] hover:bg-red-600 transition-colors rounded text-xs font-bold"
                            >
                                <Trash2 size={14} /> Delete
                            </button>
                        </div>
                    </div>
                )
        }
    </>
);

export default BulkActionBar;
