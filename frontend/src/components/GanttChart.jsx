import { useState, useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Info, AlertCircle } from 'lucide-react';
import api from '../services/api';

const GanttChart = ({ tasks, criticalPath = null, onTaskClick, onUpdateTask }) => {
    const [currentDate, setCurrentDate] = useState(new Date());
    const [viewMode, setViewMode] = useState('month'); // 'day', 'week', 'month'
    const [draggedTask, setDraggedTask] = useState(null);
    const [dragOffset, setDragOffset] = useState(0);
    const containerRef = useRef(null);

    // Get date range based on view mode
    const getStartDate = () => {
        const date = new Date(currentDate);
        if (viewMode === 'month') {
            date.setDate(1);
        } else if (viewMode === 'week') {
            const day = date.getDay();
            const diff = date.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
            date.setDate(diff);
        }
        date.setHours(0, 0, 0, 0);
        return date;
    };

    const getEndDate = () => {
        const date = getStartDate();
        const end = new Date(date);
        if (viewMode === 'month') {
            end.setMonth(end.getMonth() + 1);
            end.setDate(0);
        } else if (viewMode === 'week') {
            end.setDate(end.getDate() + 6);
        } else if (viewMode === 'day') {
            end.setDate(end.getDate() + 1);
        }
        end.setHours(23, 59, 59, 999);
        return end;
    };

    const startDate = getStartDate();
    const endDate = getEndDate();
    const totalDuration = endDate.getTime() - startDate.getTime();

    // Calculate visible tasks and their positions
    const getTaskPos = (task) => {
        const taskStart = task.start_date ? new Date(task.start_date) : (task.created_at ? new Date(task.created_at) : new Date());
        const taskEnd = task.due_date ? new Date(task.due_date) : new Date(taskStart.getTime() + 86400000 * 3);

        // Check if task is at least partially in view
        if (taskEnd < startDate || taskStart > endDate) return null;

        const effectiveStart = taskStart < startDate ? startDate : taskStart;
        const effectiveEnd = taskEnd > endDate ? endDate : taskEnd;

        const startOffset = effectiveStart.getTime() - startDate.getTime();
        const duration = effectiveEnd.getTime() - effectiveStart.getTime();

        const left = (startOffset / totalDuration) * 100;
        const width = Math.max((duration / totalDuration) * 100, 1);

        return { left, width, taskStart, taskEnd };
    };

    const visibleTasks = tasks.map(t => ({ ...t, pos: getTaskPos(t) })).filter(t => t.pos !== null);
    const criticalIds = new Set(criticalPath?.critical_task_ids || []);
    const criticalEdges = new Set(
        (criticalPath?.critical_edges || []).map(([fromId, toId]) => `${fromId}-${toId}`)
    );

    const handlePrev = () => {
        const newDate = new Date(currentDate);
        if (viewMode === 'month') newDate.setMonth(newDate.getMonth() - 1);
        else if (viewMode === 'week') newDate.setDate(newDate.getDate() - 7);
        else newDate.setDate(newDate.getDate() - 1);
        setCurrentDate(newDate);
    };

    const handleNext = () => {
        const newDate = new Date(currentDate);
        if (viewMode === 'month') newDate.setMonth(newDate.getMonth() + 1);
        else if (viewMode === 'week') newDate.setDate(newDate.getDate() + 7);
        else newDate.setDate(newDate.getDate() + 1);
        setCurrentDate(newDate);
    };

    // Dependency Lines Logic
    const renderDependencies = () => {
        const lines = [];
        const taskPositions = {};
        const timelineElement = containerRef.current?.querySelector('.timeline-grid');
        const svgWidth = timelineElement?.offsetWidth || 0;
        const ROW_HEIGHT = 48;

        // Prepare percent-based positions (left/width are percent values)
        visibleTasks.forEach((task, index) => {
            taskPositions[task.id] = {
                x: task.pos.left + task.pos.width, // percent
                y: index * ROW_HEIGHT + ROW_HEIGHT / 2, // px
                start_x: task.pos.left // percent
            };
        });

        // If layout isn't measured yet, skip rendering lines
        if (!svgWidth) return null;

        visibleTasks.forEach((task) => {
            if (task.dependencies && task.dependencies.length > 0) {
                task.dependencies.forEach(depId => {
                    const depPos = taskPositions[depId];
                    const currentPos = taskPositions[task.id];

                    if (depPos && currentPos) {
                        // Convert percent-based X coords to pixel positions relative to the measured svg width
                        const startXpx = (depPos.x / 100) * svgWidth;
                        const endXpx = (currentPos.start_x / 100) * svgWidth;
                        const midXpx = startXpx + (endXpx - startXpx) / 2;
                        const startY = depPos.y;
                        const endY = currentPos.y;
                        const isCriticalEdge = criticalEdges.has(`${depId}-${task.id}`);

                        lines.push(
                            <path
                                key={`${depId}-${task.id}`}
                                d={`M ${startXpx.toFixed(2)} ${startY} L ${midXpx.toFixed(2)} ${startY} L ${midXpx.toFixed(2)} ${endY} L ${endXpx.toFixed(2)} ${endY}`}
                                fill="none"
                                stroke={isCriticalEdge ? '#C24734' : '#B0B7C3'}
                                strokeWidth={isCriticalEdge ? '2.5' : '1.5'}
                                markerEnd={isCriticalEdge ? 'url(#arrowhead-critical)' : 'url(#arrowhead)'}
                                className={isCriticalEdge ? 'opacity-100' : 'opacity-40'}
                            />
                        );
                    }
                });
            }
        });

        return (
            <svg className="absolute inset-0 pointer-events-none w-full h-full z-15">
                <defs>
                    <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">
                        <polygon points="0 0, 10 3.5, 0 7" fill="#B0B7C3" />
                    </marker>
                    <marker id="arrowhead-critical" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">
                        <polygon points="0 0, 10 3.5, 0 7" fill="#C24734" />
                    </marker>
                </defs>
                {lines}
            </svg>
        );
    };

    // Drag handlers
    const onBarMouseDown = (e, task) => {
        if (e.button !== 0) return;
        setDraggedTask({
            ...task,
            initialX: e.clientX,
        });
        e.preventDefault();
    };

    useEffect(() => {
        const handleMouseMove = (e) => {
            if (!draggedTask) return;
            const deltaX = e.clientX - draggedTask.initialX;
            const containerWidth = containerRef.current?.querySelector('.timeline-grid')?.offsetWidth || 1000;
            const deltaPercent = (deltaX / containerWidth) * 100;
            setDragOffset(deltaPercent);
        };

        const handleMouseUp = async (e) => {
            if (!draggedTask) return;

            const finalDeltaX = e.clientX - draggedTask.initialX;
            const timelineElement = containerRef.current?.querySelector('.timeline-grid');
            const containerWidth = timelineElement?.offsetWidth || 1000;
            const deltaMs = (finalDeltaX / containerWidth) * totalDuration;

            const newStart = new Date(new Date(draggedTask.start_date || draggedTask.created_at || new Date()).getTime() + deltaMs);
            const newEnd = new Date(new Date(draggedTask.due_date || newStart.getTime() + 86400000 * 3).getTime() + deltaMs);

            try {
                if (onUpdateTask) {
                    await onUpdateTask(draggedTask.id, {
                        start_date: newStart.toISOString(),
                        due_date: newEnd.toISOString()
                    });
                }
            } catch (err) {
                console.error("Failed to update task via Gantt", err);
            }

            setDraggedTask(null);
            setDragOffset(0);
        };

        if (draggedTask) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
        }
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, [draggedTask, totalDuration, onUpdateTask]);

    const getDaysHeader = () => {
        const days = [];
        const curr = new Date(startDate);
        while (curr <= endDate) {
            days.push(new Date(curr));
            curr.setDate(curr.getDate() + 1);
        }
        return days;
    };

    const daysHeader = getDaysHeader();

    return (
        <div className="bg-white border border-[#E3E6EB] flex flex-col h-full rounded-sm overflow-hidden select-none" ref={containerRef}>
            <header className="px-6 py-4 flex items-center justify-between border-b border-[#E3E6EB] bg-white z-40">
                <div className="flex items-center gap-6">
                    <h2 className="text-[15px] font-semibold text-[#1B1F27]">Timeline</h2>
                    {criticalPath && criticalPath.open_task_count > 0 && (
                        <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-[#FBEAE7] text-[10px] font-bold text-[#9E3523]" title="Critical path length from linked task dependencies">
                            <AlertCircle size={12} />
                            Critical path: {criticalPath.critical_task_ids?.length || 0} tasks · {criticalPath.total_duration_days} days
                        </span>
                    )}
                    <div className="flex items-center bg-[#EEF0F4] h-8 rounded-sm p-0.5">
                        <button type="button" onClick={handlePrev} aria-label="Previous period" className="px-2 h-full hover:bg-white rounded-sm text-[#4B5563] transition-colors"><ChevronLeft size={16} /></button>
                        <button
                            onClick={() => setCurrentDate(new Date())}
                            className="px-3 h-full hover:bg-white rounded-sm text-[10px] font-bold text-[#4B5563] transition-colors border-x border-[#E3E6EB]/50"
                        >
                            TODAY
                        </button>
                        <span className="px-4 text-xs font-bold text-[#1B1F27] min-w-[140px] text-center">
                            {viewMode === 'month' ? startDate.toLocaleDateString('default', { month: 'long', year: 'numeric' }) :
                                viewMode === 'week' ? `Week of ${startDate.toLocaleDateString('default', { month: 'short', day: 'numeric' })}` :
                                    startDate.toLocaleDateString('default', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                        <button type="button" onClick={handleNext} aria-label="Next period" className="px-2 h-full hover:bg-white rounded-sm text-[#4B5563] transition-colors"><ChevronRight size={16} /></button>
                    </div>
                    <div className="flex items-center bg-[#EEF0F4] h-8 rounded-sm p-0.5">
                        {['day', 'week', 'month'].map(m => (
                            <button
                                key={m}
                                onClick={() => setViewMode(m)}
                                className={`px-3 h-full rounded-sm text-[10px] font-bold uppercase transition-all ${viewMode === m ? 'bg-white text-[#3B54D6] shadow-sm' : 'text-[#4B5563] hover:bg-white/50'}`}
                            >
                                {m}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="flex items-center gap-4 text-[10px] font-bold text-[#697180] uppercase tracking-wider">
                    <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-[#B0B7C3]" /> Dependencies</div>
                    <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-[#C24734]" /> Critical path</div>
                    <div className="flex items-center gap-1.5"><AlertCircle size={14} className="text-[#3B54D6]" /> Drag bars to reschedule</div>
                </div>
            </header>

            {criticalPath && criticalPath.critical_path?.length > 0 && (
                <div className="px-6 py-2.5 bg-[#FDF3F2] border-b border-[#F0D5D0] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9E3523]">
                    <span className="font-bold flex items-center gap-1.5 shrink-0">
                        <AlertCircle size={14} /> Critical path:
                    </span>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                        {criticalPath.critical_path.map((task, index) => (
                            <span key={task.id} className="inline-flex items-center gap-1.5">
                                {index > 0 && <span className="text-[#C24734] font-bold">→</span>}
                                <span className="font-semibold text-[#1B1F27] bg-white border border-[#F0D5D0] rounded px-1.5 py-0.5">
                                    {task.key ? `${task.key} ` : ''}{task.title}
                                </span>
                            </span>
                        ))}
                    </div>
                    <span className="ml-auto text-[10px] text-[#9E3523]/80 whitespace-nowrap">
                        {criticalPath.total_duration_days} days total · dates, then estimates (8h = 1 day), then 1 day
                    </span>
                </div>
            )}

            <div className="flex-1 overflow-auto relative custom-scrollbar flex flex-col min-h-0 bg-[#FBFBFC]">
                {/* Timeline Header */}
                <div className="flex bg-[#F6F7F9] sticky top-0 z-40 min-w-max border-b border-[#E3E6EB]">
                    <div className="w-[300px] p-3 border-r border-[#E3E6EB] font-bold text-[11px] text-[#697180] uppercase tracking-widest bg-[#F6F7F9] sticky left-0 z-50">Issue</div>
                    <div className="flex-1 flex min-w-[1200px]">
                        {daysHeader.map((date, i) => (
                            <div key={i} className={`flex-1 min-w-[40px] border-r border-[#E3E6EB]/50 text-center py-2 text-[10px] font-bold ${[0, 6].includes(date.getDay()) ? 'bg-[#EEF0F4] text-[#697180]' : 'text-[#697180]'}`}>
                                {viewMode === 'month' ? date.getDate() : date.toLocaleDateString('default', { weekday: 'short', day: 'numeric' })}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Rows & Lines */}
                <div className="min-w-max relative flex-1">
                    <div className="absolute inset-0 pointer-events-none timeline-grid min-w-[1200px] ml-[300px]">
                        {daysHeader.map((date, i) => (
                            <div key={i} className={`absolute top-0 bottom-0 border-r border-[#E3E6EB]/30 ${[0, 6].includes(date.getDay()) ? 'bg-[#EEF0F4]/20' : ''}`} style={{ left: `${(i / daysHeader.length) * 100}%`, width: `${(1 / daysHeader.length) * 100}%` }} />
                        ))}
                    </div>

                    <div className="relative z-10 min-w-max">
                        {renderDependencies()}
                        <div className="divide-y divide-[#E3E6EB]">
                            {visibleTasks.map((task) => {
                                const isDragged = draggedTask?.id === task.id;
                                return (
                                    <div key={task.id} className="flex hover:bg-[#F6F7F9]/50 transition-colors group h-12">
                                        <div className="w-[300px] p-3 border-r border-[#E3E6EB] text-sm font-medium text-[#1B1F27] truncate sticky left-0 bg-white group-hover:bg-[#F6F7F9] z-30 flex items-center gap-3 shadow-[2px_0_5px_rgba(0,0,0,0.02)]">
                                            <div className={`w-3 h-3 rounded-[2px] shrink-0 ${task.priority === 'HIGH' ? 'bg-[#C24734]' : task.priority === 'MEDIUM' ? 'bg-[#D08A2C]' : 'bg-[#3B54D6]'}`} />
                                            <span className="truncate cursor-pointer hover:text-[#3B54D6] font-bold" onClick={() => onTaskClick?.(task)}>
                                                <span className="text-[#697180] mr-2 text-xs">{task.key || `TASK-${task.id}`}</span>
                                                {task.title}
                                            </span>
                                            {criticalIds.has(task.id) && (
                                                <span
                                                    className="ml-auto shrink-0 text-[9px] font-bold uppercase tracking-wide text-[#9E3523] bg-[#FBEAE7] px-1.5 py-0.5 rounded"
                                                    title="Critical path task"
                                                >
                                                    Critical
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex-1 relative min-w-[1200px]">
                                            <div
                                                onMouseDown={(e) => onBarMouseDown(e, task)}
                                                onClick={(e) => {
                                                    if (!draggedTask) onTaskClick?.(task);
                                                }}
                                                className={`absolute top-2 bottom-2 rounded-[3px] shadow-sm border cursor-move hover:brightness-110 transition-shadow text-[10px] font-bold text-white flex items-center px-3 truncate z-20
                                                    ${task.status === 'DONE' ? 'bg-[#00875A] border-[#1F6B4A]' :
                                                        task.priority === 'CRITICAL' || task.priority === 'HIGH' ? 'bg-[#C24734] border-[#9E3523]' :
                                                            'bg-[#3B54D6] border-[#2E42B4]'}
                                                    ${criticalIds.has(task.id) ? 'ring-2 ring-[#C24734] ring-offset-1' : ''}
                                                    ${isDragged ? 'opacity-50 scale-[1.02] shadow-xl z-50 transition-none' : 'transition-all'}`}
                                                style={{
                                                    left: `${task.pos.left + (isDragged ? dragOffset : 0)}%`,
                                                    width: `${task.pos.width}%`
                                                }}
                                                title={`${task.title} (${task.status})${criticalIds.has(task.id) ? ' - Critical path' : ''} - Drag to reschedule`}
                                            >
                                                {task.pos.width > 5 && task.title}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                    {visibleTasks.length === 0 && (
                        <div className="p-20 text-center flex flex-col items-center justify-center bg-white">
                            <Info size={48} className="text-[#E3E6EB] mb-4" />
                            <p className="text-[#697180] font-medium">No active tasks in this time period.</p>
                            <button onClick={() => setViewMode('month')} className="mt-4 text-xs font-bold text-[#3B54D6] hover:underline">Reset to Month View</button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default GanttChart;
