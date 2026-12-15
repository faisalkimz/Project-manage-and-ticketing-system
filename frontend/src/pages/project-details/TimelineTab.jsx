import GanttChart from '../../components/GanttChart';

export function TimelineTab({ tasks, setSelectedTask, handleUpdateTask }) {
    return (
        <>
<div className="flex-1 overflow-auto p-6 bg-white">
                            <GanttChart
                                tasks={tasks}
                                onTaskClick={setSelectedTask}
                                onUpdateTask={handleUpdateTask}
                            />
                        </div>
        </>
    );
}

