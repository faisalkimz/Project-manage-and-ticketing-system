import TaskTableView from '../../components/TaskTableView';

export function TableView({ showToast, project, tasks, setSelectedTask, setIsTaskModalOpen, allUsers, handleUpdateTask, handleDeleteCard, handleDuplicateTask, columns }) {
    return (
        <>
<TaskTableView
                            tasks={tasks}
                            project={project}
                            statuses={columns}
                            allUsers={allUsers}
                            onSelectTask={setSelectedTask}
                            onUpdateTask={handleUpdateTask}
                            onDuplicateTask={handleDuplicateTask}
                            onDeleteTask={handleDeleteCard}
                            onOpenCreateModal={() => setIsTaskModalOpen(true)}
                            showToast={showToast}
                        />
        </>
    );
}

