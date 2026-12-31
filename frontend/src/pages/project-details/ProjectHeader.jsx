import Breadcrumbs from '../../components/Breadcrumbs';

const ProjectHeader = ({ AlertCircle, Kanban, MoreHorizontal, Plus, Share2, Sparkles, Star, changeBackground, columns, copyBoardLink, handleAnalyzeProjectRisk, handleGenerateProjectSummary, handleOpenAiSuggest, handleOpenAiPlan, handleToggleStar, id, isGeneratingProjectSummary, openSettings, printBoard, project, setImportFile, setImportResult, setIsTaskModalOpen, setShowImportModal, setShowMembersModal, setShowMoreMenu, setShowShareModal, setViewMode, showMoreMenu, tasks, user, viewMode }) => (
    <>
<header className="px-4 md:px-6 pt-3 flex flex-col shrink-0 border-b border-[#E3E6EB] bg-white" style={{ borderTop: `3px solid ${project?.background_color || '#3B54D6'}` }}>
                <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Projects', to: '/projects' }, { label: project.name, to: `/projects/${id}` }, { label: viewMode }]} />
                {user?.role === 'GUEST' && (
                    <div className="mb-2 px-3 py-2 rounded border border-[#E3E6EB] bg-[#FBFBFC] text-xs text-[#697180]">
                        Guest view. You see only projects shared with you, and you cannot change them. Cost and budget data are hidden.
                    </div>
                )}

                <div className="flex items-center justify-between pb-4">
                    {/* Left: Project Identity */}
                    <div className="flex items-center gap-4">
                        <div className="w-8 h-8 bg-[#3B54D6] rounded flex items-center justify-center text-white shrink-0">
                            <Kanban size={18} />
                        </div>
                        <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                                <h1 className="text-[19px] font-semibold tracking-[-0.02em] text-[#1B1F27]">{project.name}</h1>
                                <button onClick={handleToggleStar} className="p-1 hover:bg-[#EEF0F4] rounded transition-colors">
                                    <Star size={18} className={project.is_starred ? 'fill-amber-400 text-amber-400' : 'text-[#697180]'} />
                                </button>
                                {user?.role !== 'GUEST' && (
                                    <>
                                        <button
                                            onClick={() => setIsTaskModalOpen(true)}
                                            className="ml-1 btn btn-primary btn-sm"
                                        >
                                            <Plus size={13} /> Create
                                        </button>
                                        <button
                                            onClick={handleOpenAiSuggest}
                                            className="btn btn-secondary btn-sm"
                                            title="Draft next-sprint backlog items from the current tasks"
                                        >
                                            <Sparkles size={13} className="text-[#697180]" /> Plan sprint
                                        </button>
                                        <button
                                            onClick={handleOpenAiPlan}
                                            className="btn btn-secondary btn-sm"
                                            title="Generate a full project plan from the project description"
                                        >
                                            <Sparkles size={13} className="text-[#697180]" /> AI plan
                                        </button>
                                    </>
                                )}
                            </div>
                            <p className="text-[11px] text-[#697180]">Software project</p>
                        </div>
                    </div>

                    {/* Right: Stats & Actions */}
                    <div className="flex items-center gap-8">
                        {/* Status Stats */}
                        <div className="hidden 2xl:flex items-center gap-4 border-r border-[#E3E6EB] pr-5">
                            {columns.map(col => {
                                const count = tasks.filter(t => t.status === col.id).length;
                                return (
                                    <div key={col.id} className="flex flex-col items-start whitespace-nowrap">
                                        <span className="text-[10px] font-medium text-[#697180] leading-none mb-1">{col.title}</span>
                                        <span className={`text-[13px] font-semibold tabular leading-none ${count > 0 ? 'text-[#1B1F27]' : 'text-[#C9CFD9]'}`}>{count}</span>
                                    </div>
                                );
                            })}
                            <div className="flex flex-col items-start pl-4 border-l border-[#E3E6EB] whitespace-nowrap">
                                <span className="text-[10px] font-medium text-[#697180] leading-none mb-1">Total</span>
                                <span className="text-[13px] font-semibold tabular text-[#1B1F27] leading-none">{tasks.length}</span>
                            </div>
                        </div>

                        {/* Team & Actions */}
                        <div className="flex items-center gap-3">
                            <div className="flex -space-x-2">
                                {project.members_details?.slice(0, 5).map((m, i) => (
                                    <div
                                        key={i}
                                        title={m.username}
                                        className="w-7 h-7 rounded-full border-2 border-white bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold ring-1 ring-[#E3E6EB]"
                                    >
                                        {m.username[0].toUpperCase()}
                                    </div>
                                ))}
                                {project.members_details?.length > 5 && (
                                    <div className="w-7 h-7 rounded-full border-2 border-white bg-[#EEF0F4] text-[#4B5563] flex items-center justify-center text-[10px] font-bold ring-1 ring-[#E3E6EB]">
                                        +{project.members_details.length - 5}
                                    </div>
                                )}
                            </div>
                            {user?.role !== 'GUEST' && (
                                <>
                                    <button
                                        onClick={() => setShowMembersModal(true)}
                                        className="w-7 h-7 rounded-full border border-dashed border-[#E3E6EB] flex items-center justify-center text-[#697180] hover:border-[#3B54D6] hover:text-[#3B54D6] transition-colors"
                                    >
                                        <Plus size={14} />
                                    </button>
                                    <div className="h-5 w-px bg-[#E3E6EB] mx-1" />
                                    <button onClick={setShowShareModal} className="btn btn-secondary btn-sm">
                                        <Share2 size={13} /> Share
                                    </button>
                                </>
                            )}
                            <button
                                onClick={handleAnalyzeProjectRisk}
                                className="btn btn-secondary btn-sm"
                                title="Analyse delivery risk for this project"
                            >
                                <AlertCircle size={13} className="text-[#697180]" />
                                <span className="hidden xl:inline">Risk report</span>
                            </button>
                            <button
                                onClick={handleGenerateProjectSummary}
                                disabled={isGeneratingProjectSummary}
                                className="btn btn-secondary btn-sm"
                                title="Generate an executive summary of this project"
                            >
                                <Sparkles size={13} className={isGeneratingProjectSummary ? 'animate-spin text-[#697180]' : 'text-[#697180]'} />
                                <span className="hidden xl:inline">{isGeneratingProjectSummary ? 'Summarising…' : 'Summarise'}</span>
                            </button>
                            <div className="relative">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setShowMoreMenu(!showMoreMenu);
                                    }}
                                    className="p-1 hover:bg-[#EEF0F4] rounded-sm transition-colors text-[#697180]"
                                >
                                    <MoreHorizontal size={20} />
                                </button>
                                {showMoreMenu && (
                                    <div className="absolute right-0 top-full mt-2 w-56 bg-white border border-[#E3E6EB] shadow-xl rounded-sm py-2 z-50">
                                        <button onClick={copyBoardLink} className="w-full text-left px-4 py-2 text-sm text-[#1B1F27] hover:bg-[#F6F7F9]">Board link</button>
                                        {user?.role !== 'GUEST' && (
                                            <button onClick={() => { setShowMoreMenu(false); setImportFile(null); setImportResult(null); setShowImportModal(true); }} className="w-full text-left px-4 py-2 text-sm text-[#1B1F27] hover:bg-[#F6F7F9]">Import tasks (CSV)</button>
                                        )}
                                        <button onClick={printBoard} className="w-full text-left px-4 py-2 text-sm text-[#1B1F27] hover:bg-[#F6F7F9]">Print</button>
                                        <div className="border-t border-[#E3E6EB] my-1" />
                                        {user?.role !== 'GUEST' && (
                                            <>
                                                <button onClick={openSettings} className="w-full text-left px-4 py-2 text-sm text-[#1B1F27] hover:bg-[#F6F7F9]">Board settings</button>
                                                <button onClick={changeBackground} className="w-full text-left px-4 py-2 text-sm text-[#1B1F27] hover:bg-[#F6F7F9]">Customize background</button>
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>{/* Horizontal Navigation Tabs */}
                <nav className="flex items-center gap-0.5 mt-3 overflow-x-auto scrollbar-hide -mb-px">
                    <div className="flex items-center shrink-0">
                        <span className="text-[10px] font-medium text-[#C9CFD9] uppercase tracking-[0.08em] px-2 shrink-0">Plan</span>
                        <button onClick={() => setViewMode('roadmap')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'roadmap' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Roadmap
                        </button>
                        <button onClick={() => setViewMode('phases')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'phases' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Phases
                        </button>
                        <button onClick={() => setViewMode('list')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'list' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Backlog
                        </button>
                        <button onClick={() => setViewMode('board')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'board' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Board
                        </button>
                    </div>
                    <div className="h-4 w-[1px] bg-[#E3E6EB] mx-2 shrink-0" />
                    <div className="flex items-center shrink-0">
                        <span className="text-[10px] font-medium text-[#C9CFD9] uppercase tracking-[0.08em] px-2 shrink-0">Views</span>
                        <button onClick={() => setViewMode('overview')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'overview' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Overview
                        </button>
                        <button onClick={() => setViewMode('risks')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'risks' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Risks
                        </button>
                        <button onClick={() => setViewMode('calendar')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'calendar' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Calendar
                        </button>
                        <button onClick={() => setViewMode('timeline')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'timeline' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Timeline
                        </button>
                        <button onClick={() => setViewMode('baselines')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'baselines' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Baselines
                        </button>
                        <button onClick={() => setViewMode('grid')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'grid' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Grid
                        </button>
                        <button onClick={() => setViewMode('table')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'table' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Table
                        </button>
                        <button onClick={() => setViewMode('mindmap')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'mindmap' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Mind Map
                        </button>
                        <button onClick={() => setViewMode('whiteboard')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'whiteboard' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Whiteboard
                        </button>
                        <button
                            onClick={() => window.open(`https://meet.jit.si/kimz-pms-project-${id}`, '_blank')}
                            className="px-2.5 h-9 flex items-center border-b-2 border-transparent text-[13px] font-medium text-[#697180] hover:text-[#1B1F27]"
                        >
                            Video Call
                        </button>
                    </div>

                    {user?.role !== 'GUEST' && (
                        <button onClick={openSettings} className="px-2.5 h-9 flex items-center border-b-2 border-transparent text-[13px] font-medium text-[#697180] hover:text-[#1B1F27] shrink-0">
                            Settings
                        </button>
                    )}
                </nav>
            </header>
    </>
);

export default ProjectHeader;
