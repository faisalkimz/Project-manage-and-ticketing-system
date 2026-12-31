import { FileText } from 'lucide-react';

const ProjectSummaryBanner = ({ Copy, X, projectExecutiveSummary, setProjectExecutiveSummary, showToast }) => (
    <>
        {projectExecutiveSummary && (
                <div className="mx-4 md:mx-6 my-3 p-4 bg-white rounded border border-[#E3E6EB] flex items-start justify-between gap-4 shrink-0">
                    <div className="flex items-start gap-3">
                        <FileText size={15} className="text-[#697180] shrink-0 mt-0.5" />
                        <div>
                            <h4 className="font-semibold text-[12.5px] text-[#1B1F27] mb-1">Project summary</h4>
                            <p className="text-[12.5px] text-[#4B5563] leading-relaxed whitespace-pre-wrap">{projectExecutiveSummary}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            onClick={() => {
                                navigator.clipboard.writeText(projectExecutiveSummary);
                                showToast('Summary copied to clipboard!', 'success');
                            }}
                            className="px-2.5 py-1 border border-[#E3E6EB] hover:bg-[#F6F7F9] text-[#4B5563] rounded text-xs font-semibold transition flex items-center gap-1"
                            title="Copy to Clipboard"
                        >
                            <Copy size={12} /> Copy
                        </button>
                        <button
                            onClick={() => setProjectExecutiveSummary(null)}
                            className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]"
                        >
                            <X size={16} />
                        </button>
                    </div>
                </div>
            )
        }
    </>
);

export default ProjectSummaryBanner;
