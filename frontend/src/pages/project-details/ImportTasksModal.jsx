const ImportTasksModal = ({ Upload, X, handleImportCsv, importFile, importResult, isImporting, project, setImportFile, setImportResult, setShowImportModal, showImportModal }) => (
    <>
        {showImportModal && (
                <div className="fixed inset-0 z-50 bg-[#14181D]/50 backdrop-blur-sm flex items-center justify-center p-6" onClick={() => setShowImportModal(false)}>
                    <div className="bg-white rounded-lg w-full max-w-lg shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
                        <form onSubmit={handleImportCsv}>
                            <div className="px-5 h-12 border-b border-[#E3E6EB] flex items-center justify-between">
                                <h3 className="text-[14px] font-semibold flex items-center gap-2"><Upload size={15} /> Import tasks from CSV</h3>
                                <button type="button" onClick={() => setShowImportModal(false)} className="p-1 rounded hover:bg-[#F6F7F9] text-[#697180]">
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="p-5 space-y-4">
                                <p className="text-[12.5px] text-[#4B5563]">
                                    Add tasks to <strong>{project.name}</strong>. The file needs a title column.
                                    Columns named Summary, Card or Name also work, so Jira and Trello exports import as they are.
                                    A row is skipped only when its title, description and due date all match a task already in this project, so the same file is safe to import twice.
                                </p>
                                <p className="text-[11.5px] text-[#697180]">
                                    Optional columns: description, status, priority, issue type, due date, start date, assignee (email or username), story points.
                                </p>

                                <input
                                    type="file"
                                    accept=".csv,text/csv"
                                    onChange={(e) => { setImportFile(e.target.files?.[0] || null); setImportResult(null); }}
                                    className="block w-full text-[12.5px] text-[#4B5563] file:mr-3 file:px-3 file:py-1.5 file:rounded file:border-0 file:bg-[#EEF0F4] file:text-[#1B1F27] file:text-[12px] file:font-medium hover:file:bg-[#E3E6EB]"
                                />

                                {importResult && (
                                    <div className="rounded border border-[#E3E6EB] bg-[#F6F7F9] p-3 text-[12px] text-[#4B5563]">
                                        <p><strong>{importResult.imported}</strong> imported, <strong>{importResult.skipped}</strong> skipped.</p>
                                        {importResult.duplicates?.length > 0 && (
                                            <div className="mt-2">
                                                <p className="font-medium">Already in the project:</p>
                                                <ul className="mt-1 space-y-1 max-h-32 overflow-y-auto text-[11.5px]">
                                                    {importResult.duplicates.map((item) => (
                                                        <li key={item.row}>row {item.row}: {item.title}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                        {importResult.errors?.length > 0 && (
                                            <ul className="mt-2 space-y-1 max-h-32 overflow-y-auto text-[11.5px] text-[#8A3B32]">
                                                {importResult.errors.map((error, index) => <li key={index}>{error}</li>)}
                                            </ul>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="px-5 h-14 border-t border-[#E3E6EB] flex items-center justify-end gap-2">
                                <button type="button" onClick={() => setShowImportModal(false)} className="btn btn-ghost">Close</button>
                                <button type="submit" disabled={!importFile || isImporting} className="btn btn-primary disabled:opacity-50">
                                    {isImporting ? 'Importing…' : 'Import'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )
        }
    </>
);

export default ImportTasksModal;
