import { useEffect, useState } from 'react';
import GanttChart from '../../components/GanttChart';
import api from '../../services/api';

export function TimelineTab({ projectId, tasks, setSelectedTask, handleUpdateTask }) {
    const [criticalPath, setCriticalPath] = useState(null);

    useEffect(() => {
        if (!projectId) return;
        let active = true;
        api.get(`/projects/projects/${projectId}/critical-path/`)
            .then(res => { if (active) setCriticalPath(res.data); })
            .catch(() => { if (active) setCriticalPath(null); });
        return () => { active = false; };
    }, [projectId, tasks]);

    return (
        <>
<div className="flex-1 overflow-auto p-6 bg-white">
                            <GanttChart
                                tasks={tasks}
                                criticalPath={criticalPath}
                                onTaskClick={setSelectedTask}
                                onUpdateTask={handleUpdateTask}
                            />
                        </div>
        </>
    );
}

