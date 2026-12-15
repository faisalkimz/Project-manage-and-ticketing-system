import CalendarView from '../../components/CalendarView';

export function CalendarTab({ tasks, setSelectedTask }) {
    return (
        <>
<div className="flex-1 overflow-auto p-6 bg-white">
                            <CalendarView tasks={tasks} onTaskClick={setSelectedTask} />
                        </div>
        </>
    );
}

