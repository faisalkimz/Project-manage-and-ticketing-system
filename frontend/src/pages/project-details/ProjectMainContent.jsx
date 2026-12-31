import { useProjectView } from './ProjectViewContext';
import SavedViewsBar from './SavedViewsBar';

function BoardPanel() {
    const {
        BoardFilters, BoardView,
        allUsers, archivedTasks, availableTags, columns, filterAssignee, filterPriority, filterType,
        filteredProjectTasks, getIssueTypeIcon, groupBy, handleQuickAddCard,
        handleToggleTaskArchive, isAddingCard, isBulkMode, navigate, onDragOver,
        onDragStart, onDrop, openSettings, project, projectSearchQuery,
        selectedTaskIds, setFilterAssignee, setFilterPriority, setFilterType,
        setIsAddingCard, setIsBulkMode, setGroupBy, setProjectSearchQuery,
        setSelectedTask, setSelectedTaskIds, setShowArchivedTasks, showArchivedTasks,
        swimlanes, tasks,
    } = useProjectView();

    return (
        <>
            <BoardFilters
                tasks={tasks}
                allUsers={allUsers}
                groupBy={groupBy}
                setGroupBy={setGroupBy}
                projectSearchQuery={projectSearchQuery}
                setProjectSearchQuery={setProjectSearchQuery}
                filterPriority={filterPriority}
                setFilterPriority={setFilterPriority}
                filterAssignee={filterAssignee}
                setFilterAssignee={setFilterAssignee}
                filterType={filterType}
                setFilterType={setFilterType}
                openSettings={openSettings}
                filteredProjectTasks={filteredProjectTasks}
            />
            {archivedTasks?.length > 0 && (
                <div className="px-4 md:px-6 py-2 bg-[#FBFBFC] border-b border-[#E3E6EB] text-xs">
                    <button
                        type="button"
                        onClick={() => setShowArchivedTasks(v => !v)}
                        className="font-semibold text-[#697180] hover:text-[#3B54D6]"
                        aria-expanded={showArchivedTasks}
                    >
                        {showArchivedTasks ? 'Hide archived' : `Archived tasks (${archivedTasks.length})`}
                    </button>
                    {showArchivedTasks && (
                        <div className="mt-2 flex flex-wrap gap-2">
                            {archivedTasks.map(task => (
                                <div key={task.id} className="flex items-center gap-2 bg-white border border-[#E3E6EB] rounded px-2 py-1">
                                    <button
                                        type="button"
                                        onClick={() => setSelectedTask(task)}
                                        className="font-medium text-[#1B1F27] hover:text-[#3B54D6] max-w-[220px] truncate"
                                        title={task.title}
                                    >
                                        {task.title}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleToggleTaskArchive(task.id, false)}
                                        className="px-2 py-0.5 rounded bg-[#EEF0F4] hover:bg-[#E3E6EB] font-bold text-[#1B1F27]"
                                    >
                                        Unarchive
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
            <BoardView
                navigate={navigate}
                project={project}
                setSelectedTask={setSelectedTask}
                isAddingCard={isAddingCard}
                setIsAddingCard={setIsAddingCard}
                selectedTaskIds={selectedTaskIds}
                setSelectedTaskIds={setSelectedTaskIds}
                isBulkMode={isBulkMode}
                setIsBulkMode={setIsBulkMode}
                groupBy={groupBy}
                availableTags={availableTags}
                handleQuickAddCard={handleQuickAddCard}
                onDragStart={onDragStart}
                onDragOver={onDragOver}
                onDrop={onDrop}
                columns={columns}
                swimlanes={swimlanes}
                getIssueTypeIcon={getIssueTypeIcon}
            />
        </>
    );
}

function ListPanel() {
    const {
        ListView, confirm, fetchProjectDetails, filteredProjectTasks, getIssueTypeIcon, handleUpdateTask,
        setSelectedTask, setShowSprintModal, showToast, sprints,
    } = useProjectView();

    return (
        <ListView
            showToast={showToast}
            confirm={confirm}
            tasks={filteredProjectTasks}
            setSelectedTask={setSelectedTask}
            sprints={sprints}
            setShowSprintModal={setShowSprintModal}
            fetchProjectDetails={fetchProjectDetails}
            handleUpdateTask={handleUpdateTask}
            getIssueTypeIcon={getIssueTypeIcon}
        />
    );
}

function CalendarPanel() {
    const { CalendarTab, setSelectedTask, tasks } = useProjectView();
    return <CalendarTab tasks={tasks} setSelectedTask={setSelectedTask} />;
}

function TimelinePanel() {
    const { TimelineTab, handleUpdateTask, id, setSelectedTask, tasks } = useProjectView();
    return (
        <TimelineTab
            projectId={id}
            tasks={tasks}
            setSelectedTask={setSelectedTask}
            handleUpdateTask={handleUpdateTask}
        />
    );
}

function MindMapPanel() {
    const { MindMapView, project, setSelectedTask, tasks } = useProjectView();
    return <MindMapView project={project} tasks={tasks} setSelectedTask={setSelectedTask} />;
}

function WhiteboardPanel() {
    const { WhiteboardView, project } = useProjectView();
    return <WhiteboardView project={project} />;
}

function WorkloadPanel() {
    const {
        WorkloadAIBalance, WorkloadResources, fetchProjectDetails, fetchReportData,
        id, isBalancingWorkload, isLoadingReports, reportData, setGroupBy,
        setShowCapacityModal, setIsBalancingWorkload, setViewMode, setWorkloadRecs,
        showToast, tasks, timeEntries, project, workloadRecs,
    } = useProjectView();

    return (
        <>
            <WorkloadAIBalance
                id={id}
                showToast={showToast}
                setViewMode={setViewMode}
                reportData={reportData}
                isLoadingReports={isLoadingReports}
                setGroupBy={setGroupBy}
                workloadRecs={workloadRecs}
                setWorkloadRecs={setWorkloadRecs}
                isBalancingWorkload={isBalancingWorkload}
                setIsBalancingWorkload={setIsBalancingWorkload}
                fetchProjectDetails={fetchProjectDetails}
                fetchReportData={fetchReportData}
            />
            <WorkloadResources
                project={project}
                tasks={tasks}
                setShowCapacityModal={setShowCapacityModal}
                timeEntries={timeEntries}
                workloadRows={reportData.workload || []}
            />
        </>
    );
}

function GridPanel() {
    const {
        GridView, availableTags, getIssueTypeIcon, project, rootTasks,
        setIsTaskModalOpen, setSelectedTask, tasks,
    } = useProjectView();

    return (
        <GridView
            project={project}
            tasks={tasks}
            setSelectedTask={setSelectedTask}
            setIsTaskModalOpen={setIsTaskModalOpen}
            availableTags={availableTags}
            rootTasks={rootTasks}
            getIssueTypeIcon={getIssueTypeIcon}
        />
    );
}

function TablePanel() {
    const {
        TableView, allUsers, columns, handleDeleteCard, handleDuplicateTask,
        handleUpdateTask, project, setIsTaskModalOpen, setSelectedTask,
        setTableFilters, showToast, tableFilters, tasks,
    } = useProjectView();

    return (
        <TableView
            showToast={showToast}
            project={project}
            tasks={tasks}
            tableFilters={tableFilters}
            setTableFilters={setTableFilters}
            setSelectedTask={setSelectedTask}
            setIsTaskModalOpen={setIsTaskModalOpen}
            allUsers={allUsers}
            handleUpdateTask={handleUpdateTask}
            handleDeleteCard={handleDeleteCard}
            handleDuplicateTask={handleDuplicateTask}
            columns={columns}
        />
    );
}

function RoadmapPanel() {
    const {
        RoadmapView, handleToggleDeliverable, project, setIsRoadmapModalOpen,
        setShowDeliverableModal, setViewMode, tasks,
    } = useProjectView();

    return (
        <RoadmapView
            project={project}
            tasks={tasks}
            setViewMode={setViewMode}
            setShowDeliverableModal={setShowDeliverableModal}
            setIsRoadmapModalOpen={setIsRoadmapModalOpen}
            handleToggleDeliverable={handleToggleDeliverable}
        />
    );
}

function ReleasesPanel() {
    const { ReleasesView, handleToggleRelease, releases, setShowReleaseModal } = useProjectView();
    return (
        <ReleasesView
            releases={releases}
            setShowReleaseModal={setShowReleaseModal}
            handleToggleRelease={handleToggleRelease}
        />
    );
}

function ReportsPanel() {
    const {
        ReportsView, capacities, isLoadingReports, project, reportData, reportType,
        retrospectives, selectedReportSprint, setActiveSprintForRetro,
        setReportType, setSelectedReportSprint, setShowCapacityModal,
        setShowRetroModal, sprints, timeEntries,
    } = useProjectView();

    return (
        <ReportsView
            project={project}
            sprints={sprints}
            retrospectives={retrospectives}
            capacities={capacities}
            setShowRetroModal={setShowRetroModal}
            setActiveSprintForRetro={setActiveSprintForRetro}
            selectedReportSprint={selectedReportSprint}
            setSelectedReportSprint={setSelectedReportSprint}
            reportType={reportType}
            setReportType={setReportType}
            setShowCapacityModal={setShowCapacityModal}
            reportData={reportData}
            isLoadingReports={isLoadingReports}
            timeEntries={timeEntries}
        />
    );
}

function CollaborationPanel() {
    const {
        CollaborationView, announcements, chatFile, chatMessages, collaborateMode,
        fetchProjectDetails, handleSendChat, handleToggleReaction, id, navigate,
        newChatText, notifications, project, setChatFile, setCollaborateMode,
        setNewChatText, setShowAnnounceModal, user,
    } = useProjectView();

    return (
        <CollaborationView
            id={id}
            navigate={navigate}
            user={user}
            project={project}
            announcements={announcements}
            chatMessages={chatMessages}
            notifications={notifications}
            collaborateMode={collaborateMode}
            setCollaborateMode={setCollaborateMode}
            newChatText={newChatText}
            setNewChatText={setNewChatText}
            chatFile={chatFile}
            setChatFile={setChatFile}
            setShowAnnounceModal={setShowAnnounceModal}
            fetchProjectDetails={fetchProjectDetails}
            handleSendChat={handleSendChat}
            handleToggleReaction={handleToggleReaction}
        />
    );
}

function TimesheetsPanel() {
    const {
        TimesheetsView, editingTimeEntry, fetchProjectDetails, id, navigate,
        setEditingTimeEntry, setShowTimeModal, timeEntries, timeStats,
    } = useProjectView();

    return (
        <TimesheetsView
            id={id}
            navigate={navigate}
            timeEntries={timeEntries}
            setShowTimeModal={setShowTimeModal}
            editingTimeEntry={editingTimeEntry}
            setEditingTimeEntry={setEditingTimeEntry}
            timeStats={timeStats}
            fetchProjectDetails={fetchProjectDetails}
        />
    );
}

function RisksPanel() {
    const { RisksView, openSettings, project, showToast } = useProjectView();
    return <RisksView project={project} openSettings={openSettings} showToast={showToast} />;
}

function OverviewPanel() {
    const {
        OverviewView, allProjectsList, auditLogs, fetchProjectDetails, handleToggleGoal,
        id, navigate, newSubName, openSettings, project, selectedDepId, setNewSubName,
        setProject, setSelectedDepId, setShowGoalModal, setShowManageDeps,
        setShowNewSubForm, showManageDeps, showNewSubForm, showToast,
    } = useProjectView();

    return (
        <OverviewView
            id={id}
            navigate={navigate}
            showToast={showToast}
            project={project}
            setProject={setProject}
            setShowGoalModal={setShowGoalModal}
            auditLogs={auditLogs}
            allProjectsList={allProjectsList}
            showManageDeps={showManageDeps}
            setShowManageDeps={setShowManageDeps}
            selectedDepId={selectedDepId}
            setSelectedDepId={setSelectedDepId}
            showNewSubForm={showNewSubForm}
            setShowNewSubForm={setShowNewSubForm}
            newSubName={newSubName}
            setNewSubName={setNewSubName}
            fetchProjectDetails={fetchProjectDetails}
            openSettings={openSettings}
            handleToggleGoal={handleToggleGoal}
        />
    );
}

function PhasesPanel() {
    const { PhasesView, onPhasesChange, project, setSelectedTask, showToast, tasks } = useProjectView();
    return (
        <PhasesView
            project={project}
            tasks={tasks}
            setSelectedTask={setSelectedTask}
            showToast={showToast}
            onPhasesChange={onPhasesChange}
        />
    );
}

function BaselinesPanel() {
    const { BaselinesView, project } = useProjectView();
    return <BaselinesView project={project} />;
}

export default function ProjectMainContent() {
    const { viewMode } = useProjectView();

    return (
        <main className="flex-1 overflow-auto bg-[#F6F7F9] flex flex-col">
            {['board', 'list', 'table'].includes(viewMode) && <SavedViewsBar />}
            {viewMode === 'board' && <BoardPanel />}
            {viewMode === 'list' && <ListPanel />}
            {viewMode === 'calendar' && <CalendarPanel />}
            {viewMode === 'timeline' && <TimelinePanel />}
            {viewMode === 'mindmap' && <MindMapPanel />}
            {viewMode === 'whiteboard' && <WhiteboardPanel />}
            {viewMode === 'workload' && <WorkloadPanel />}
            {viewMode === 'grid' && <GridPanel />}
            {viewMode === 'table' && <TablePanel />}
            {viewMode === 'roadmap' && <RoadmapPanel />}
            {viewMode === 'releases' && <ReleasesPanel />}
            {viewMode === 'reports' && <ReportsPanel />}
            {viewMode === 'collaboration' && <CollaborationPanel />}
            {viewMode === 'timesheets' && <TimesheetsPanel />}
            {viewMode === 'risks' && <RisksPanel />}
            {viewMode === 'overview' && <OverviewPanel />}
            {viewMode === 'phases' && <PhasesPanel />}
            {viewMode === 'baselines' && <BaselinesPanel />}
        </main>
    );
}
