import { useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Clock, Plus, Download } from 'lucide-react';
import api from '../services/api';

const CalendarView = ({ tasks, onTaskClick }) => {
    const [currentDate, setCurrentDate] = useState(new Date());

    const getDaysInMonth = (date) => {
        const year = date.getFullYear();
        const month = date.getMonth();
        const days = new Date(year, month + 1, 0).getDate();
        const firstDay = new Date(year, month, 1).getDay();
        return { days, firstDay };
    };

    const { days, firstDay } = getDaysInMonth(currentDate);

    const prevMonth = () => {
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
    };

    const nextMonth = () => {
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
    };

    const goToToday = () => {
        setCurrentDate(new Date());
    };

    const isSameDay = (d1, d2) => {
        return d1.getFullYear() === d2.getFullYear() &&
            d1.getMonth() === d2.getMonth() &&
            d1.getDate() === d2.getDate();
    };

    const getTasksForDay = (day) => {
        const target = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
        return tasks.filter(task => {
            if (!task.due_date) return false;
            const taskDate = new Date(task.due_date);
            return isSameDay(target, taskDate);
        });
    };

    const renderCalendar = () => {
        const blanks = Array(firstDay).fill(null);
        const daysArray = Array.from({ length: days }, (_, i) => i + 1);
        const allSlots = [...blanks, ...daysArray];

        return (
            <div className="grid grid-cols-7 gap-px bg-[#E3E6EB] border border-[#E3E6EB]">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                    <div key={day} className="bg-[#F6F7F9] py-2 text-center text-[10px] font-bold text-[#697180] uppercase tracking-widest border-b border-[#E3E6EB]">
                        {day}
                    </div>
                ))}
                {allSlots.map((day, index) => {
                    const dayTasks = day ? getTasksForDay(day) : [];
                    const isToday = day && isSameDay(new Date(), new Date(currentDate.getFullYear(), currentDate.getMonth(), day));

                    return (
                        <div key={index} className={`min-h-[140px] bg-white p-2 relative group transition-colors ${!day ? 'bg-[#FBFBFC]' : 'hover:bg-[#F6F7F9]'}`}>
                            {day && (
                                <>
                                    <div className="flex items-center justify-between mb-2">
                                        <span className={`text-xs font-bold leading-none ${isToday ? 'bg-[#3B54D6] text-white w-6 h-6 flex items-center justify-center rounded-sm' : 'text-[#1B1F27]'}`}>
                                            {day}
                                        </span>
                                        <button className="opacity-0 group-hover:opacity-100 p-1 hover:bg-[#EEF0F4] rounded-sm text-[#697180] transition-opacity">
                                            <Plus size={14} />
                                        </button>
                                    </div>
                                    <div className="space-y-1">
                                        {dayTasks.map(task => (
                                            <div
                                                key={task.id}
                                                onClick={() => onTaskClick(task)}
                                                className={`px-2 py-1.5 rounded-[3px] border text-[10px] font-bold cursor-pointer truncate transition-all
                                                    ${task.priority === 'CRITICAL' || task.priority === 'HIGH' ? 'bg-[#FBEAE7] border-[#FFBDAD] text-[#9E3523]' :
                                                        task.status === 'DONE' ? 'bg-[#E6F4EC] border-[#ABF5D1] text-[#1F6B4A] line-through opacity-70' :
                                                            'bg-[#EAEDFB] border-[#C5CFF5] text-[#2E42B4]'}`}
                                            >
                                                {task.key || `MB-${task.id}`} {task.title}
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    );
                })}
            </div>
        );
    };

    return (
        <div className="bg-white border border-[#E3E6EB] flex flex-col h-full rounded-sm overflow-hidden">
            <header className="px-6 py-4 flex items-center justify-between border-b border-[#E3E6EB] bg-white">
                <div className="flex items-center gap-6">
                    <h2 className="text-[15px] font-semibold text-[#1B1F27]">
                        {currentDate.toLocaleDateString('default', { month: 'long', year: 'numeric' })}
                    </h2>
                    <div className="flex items-center bg-[#EEF0F4] h-8 rounded-sm p-0.5">
                        <button type="button" onClick={prevMonth} aria-label="Previous month" className="px-2 h-full hover:bg-white rounded-sm text-[#4B5563] transition-colors"><ChevronLeft size={16} /></button>
                        <button onClick={goToToday} className="px-3 h-full hover:bg-white rounded-sm text-xs font-bold text-[#4B5563] transition-colors mx-0.5">Today</button>
                        <button type="button" onClick={nextMonth} aria-label="Next month" className="px-2 h-full hover:bg-white rounded-sm text-[#4B5563] transition-colors"><ChevronRight size={16} /></button>
                    </div>
                </div>
                <div className="flex items-center gap-4">
                    <div className="flex items-center gap-4 text-[10px] font-bold text-[#697180] uppercase tracking-wider">
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[2px] bg-[#EAEDFB] border border-[#C5CFF5]"></span> Todo</div>
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[2px] bg-[#FBEAE7] border border-[#FFBDAD]"></span> Priority</div>
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[2px] bg-[#E6F4EC] border border-[#ABF5D1]"></span> Done</div>
                    </div>
                    <button
                        onClick={async () => {
                            try {
                                const res = await api.get('/projects/tasks/ical/', { responseType: 'blob' });
                                const url = window.URL.createObjectURL(new Blob([res.data]));
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = 'kimz_pms_tasks.ics';
                                a.click();
                            } catch (e) { console.error(e); }
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded-sm text-xs font-semibold transition-colors"
                    >
                        <Download size={13} /> Sync .ics
                    </button>
                </div>
            </header>
            <div className="flex-1 overflow-y-auto custom-scrollbar">
                {tasks.filter(t => t.due_date).length === 0 && (
                    <p className="text-sm text-[#697180] text-center py-4">No tasks with due dates yet.</p>
                )}
                {renderCalendar()}
            </div>
        </div>
    );
};

export default CalendarView;
