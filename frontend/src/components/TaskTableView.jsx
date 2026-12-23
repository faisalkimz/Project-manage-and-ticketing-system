import React, { useState } from 'react';
import {
    Search, Download, Plus, ArrowUpDown, Copy, Trash2,
    Check, Star, AlertCircle, FileSpreadsheet, Filter, CheckSquare
} from 'lucide-react';

// Excel and Sheets run a cell that starts with =, +, -, @, a tab or a carriage
// return as a formula. Task titles and usernames come from users, so such a
// cell gets a leading apostrophe, the same way the backend CSV export does it.
const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

const toSafeCell = (value) => {
    if (typeof value !== 'string') return value;
    return FORMULA_PREFIXES.some(prefix => value.startsWith(prefix)) ? `'${value}` : value;
};

const TaskTableView = ({
    tasks = [],
    project = {},
    statuses = [],
    allUsers = [],
    onSelectTask,
    onUpdateTask,
    onDuplicateTask,
    onDeleteTask,
    onOpenCreateModal,
    filters,
    setFilters,
    showToast
}) => {
    const [localFilters, setLocalFilters] = useState({
        search: '', statusFilter: 'ALL', priorityFilter: 'ALL', sortField: 'id', sortAsc: true,
    });
    const viewFilters = {
        search: '', statusFilter: 'ALL', priorityFilter: 'ALL', sortField: 'id', sortAsc: true,
        ...(filters || localFilters),
    };
    const { search, statusFilter, priorityFilter, sortField, sortAsc } = viewFilters;
    const updateFilters = (updates) => {
        if (setFilters) {
            setFilters(prev => ({ ...viewFilters, ...(prev || {}), ...updates }));
        } else {
            setLocalFilters(prev => ({ ...prev, ...updates }));
        }
    };

    const getIssueTypeIcon = (type) => {
        switch (type) {
            case 'EPIC': return <div className="w-3.5 h-3.5 bg-[#904EE2] rounded-[2px] flex items-center justify-center text-white text-[8px] font-bold">E</div>;
            case 'BUG': return <div className="w-3.5 h-3.5 bg-[#E5493A] rounded-[2px] flex items-center justify-center text-white"><AlertCircle size={9} /></div>;
            case 'STORY': return <div className="w-3.5 h-3.5 bg-[#3B54D6] rounded-[2px] flex items-center justify-center text-white"><CheckSquare size={9} /></div>;
            case 'FEATURE': return <div className="w-3.5 h-3.5 bg-[#00A3BF] rounded-[2px] flex items-center justify-center text-white"><Star size={9} /></div>;
            default: return <div className="w-3.5 h-3.5 bg-[#7186E8] rounded-[2px] flex items-center justify-center text-white"><Check size={9} /></div>;
        }
    };

    const handleSort = (field) => {
        if (sortField === field) {
            updateFilters({ sortAsc: !sortAsc });
        } else {
            updateFilters({ sortField: field, sortAsc: true });
        }
    };

    const filteredTasks = tasks.filter(t => {
        const key = t.key || `${project?.key || 'TASK'}-${t.id}`;
        const matchesSearch = !search ||
            t.title?.toLowerCase().includes(search.toLowerCase()) ||
            key.toLowerCase().includes(search.toLowerCase());
        const matchesStatus = statusFilter === 'ALL' || t.status === statusFilter;
        const matchesPriority = priorityFilter === 'ALL' || t.priority === priorityFilter;
        return matchesSearch && matchesStatus && matchesPriority;
    }).sort((a, b) => {
        let aVal = a[sortField];
        let bVal = b[sortField];
        if (typeof aVal === 'string') {
            aVal = aVal.toLowerCase();
            bVal = (bVal || '').toLowerCase();
        }
        if (aVal < bVal) return sortAsc ? -1 : 1;
        if (aVal > bVal) return sortAsc ? 1 : -1;
        return 0;
    });

    const exportCSV = () => {
        const headers = ['Key', 'Title', 'Status', 'Priority', 'Type', 'Story Points', 'Estimated Hours', 'Assignee', 'Due Date'];
        const rows = filteredTasks.map(t => [
            t.key || `${project?.key || 'TASK'}-${t.id}`,
            t.title || '',
            t.status,
            t.priority,
            t.issue_type,
            t.story_points || 0,
            t.estimated_hours || 0,
            t.assigned_to_details?.username || 'Unassigned',
            t.due_date ? new Date(t.due_date).toLocaleDateString() : ''
        ].map(toSafeCell).map(cell => `"${String(cell).replace(/"/g, '""')}"`));
        const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', `${project?.name || 'project'}_tasks_export.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        if (showToast) showToast('Exported tasks to CSV', 'success');
    };

    return (
        <div className="flex-1 flex flex-col bg-white overflow-hidden">
            {/* Table Controls */}
            <div className="p-3.5 border-b border-[#E3E6EB] bg-[#FBFBFC] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#697180]" size={14} />
                        <input
                            type="text"
                            placeholder="Filter tasks in table..."
                            value={search}
                            onChange={e => updateFilters({ search: e.target.value })}
                            className="pl-8 pr-3 py-1.5 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6] w-64 shadow-sm"
                        />
                    </div>
                    <div className="flex items-center gap-1.5 bg-white border border-[#E3E6EB] rounded px-2 py-1 shadow-sm">
                        <span className="text-[10px] font-bold text-[#697180] uppercase">Status:</span>
                        <select
                            value={statusFilter}
                            onChange={e => updateFilters({ statusFilter: e.target.value })}
                            className="bg-transparent text-xs font-semibold text-[#1B1F27] outline-none cursor-pointer"
                        >
                            <option value="ALL">All Statuses</option>
                            {statuses.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                        </select>
                    </div>
                    <div className="flex items-center gap-1.5 bg-white border border-[#E3E6EB] rounded px-2 py-1 shadow-sm">
                        <span className="text-[10px] font-bold text-[#697180] uppercase">Priority:</span>
                        <select
                            value={priorityFilter}
                            onChange={e => updateFilters({ priorityFilter: e.target.value })}
                            className="bg-transparent text-xs font-semibold text-[#1B1F27] outline-none cursor-pointer"
                        >
                            <option value="ALL">All Priorities</option>
                            <option value="CRITICAL">Critical</option>
                            <option value="HIGH">High</option>
                            <option value="MEDIUM">Medium</option>
                            <option value="LOW">Low</option>
                        </select>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <span className="text-xs text-[#697180] font-medium mr-2">
                        {filteredTasks.length} of {tasks.length} tasks
                    </span>
                    <button
                        onClick={exportCSV}
                        className="px-3 py-1.5 bg-white border border-[#E3E6EB] hover:bg-[#F6F7F9] text-[#1B1F27] rounded text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
                        title="Download CSV spreadsheet"
                    >
                        <Download size={13} /> Export CSV
                    </button>
                    <button
                        onClick={onOpenCreateModal}
                        className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
                    >
                        <Plus size={13} /> Add Task
                    </button>
                </div>
            </div>

            {/* Spreadsheet Table */}
            <div className="flex-1 overflow-auto custom-scrollbar">
                <table className="w-full text-left border-collapse min-w-[950px]">
                    <thead className="bg-[#F6F7F9] border-b border-[#E3E6EB] sticky top-0 z-10 text-[11px] font-bold text-[#697180] uppercase tracking-wider select-none">
                        <tr>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] w-24 cursor-pointer hover:bg-[#EEF0F4]" onClick={() => handleSort('id')}>
                                <div className="flex items-center justify-between">Key <ArrowUpDown size={11} /></div>
                            </th>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] min-w-[280px] cursor-pointer hover:bg-[#EEF0F4]" onClick={() => handleSort('title')}>
                                <div className="flex items-center justify-between">Title <ArrowUpDown size={11} /></div>
                            </th>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] w-36 cursor-pointer hover:bg-[#EEF0F4]" onClick={() => handleSort('status')}>
                                <div className="flex items-center justify-between">Status <ArrowUpDown size={11} /></div>
                            </th>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] w-32 cursor-pointer hover:bg-[#EEF0F4]" onClick={() => handleSort('priority')}>
                                <div className="flex items-center justify-between">Priority <ArrowUpDown size={11} /></div>
                            </th>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] w-28">Type</th>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] w-20 cursor-pointer hover:bg-[#EEF0F4]" onClick={() => handleSort('story_points')}>
                                <div className="flex items-center justify-between">Pts <ArrowUpDown size={11} /></div>
                            </th>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] w-20 cursor-pointer hover:bg-[#EEF0F4]" onClick={() => handleSort('estimated_hours')}>
                                <div className="flex items-center justify-between">Hrs <ArrowUpDown size={11} /></div>
                            </th>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] w-36">Assignee</th>
                            <th className="py-2.5 px-3 border-r border-[#E3E6EB] w-32 cursor-pointer hover:bg-[#EEF0F4]" onClick={() => handleSort('due_date')}>
                                <div className="flex items-center justify-between">Due Date <ArrowUpDown size={11} /></div>
                            </th>
                            <th className="py-2.5 px-3 w-20 text-center">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E6EB] text-xs">
                        {filteredTasks.map(task => (
                            <tr key={task.id} className="hover:bg-[#F6F7F9] group transition-colors">
                                <td className="py-2 px-3 border-r border-[#E3E6EB] font-mono font-bold text-[#3B54D6] whitespace-nowrap">
                                    {task.key || `${project?.key || 'TASK'}-${task.id}`}
                                </td>
                                <td
                                    className="py-2 px-3 border-r border-[#E3E6EB] font-medium text-[#1B1F27] cursor-pointer hover:text-[#3B54D6]"
                                    onClick={() => onSelectTask(task)}
                                >
                                    {task.title}
                                </td>
                                <td className="py-1.5 px-2 border-r border-[#E3E6EB]">
                                    <select
                                        value={task.status}
                                        onChange={e => onUpdateTask(task.id, { status: e.target.value })}
                                        className="w-full px-2 py-1 rounded text-xs font-bold border border-transparent hover:border-[#E3E6EB] bg-transparent focus:bg-white focus:border-[#3B54D6] outline-none cursor-pointer"
                                    >
                                        {statuses.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                                    </select>
                                </td>
                                <td className="py-1.5 px-2 border-r border-[#E3E6EB]">
                                    <select
                                        value={task.priority}
                                        onChange={e => onUpdateTask(task.id, { priority: e.target.value })}
                                        className={`w-full px-2 py-1 rounded text-xs font-bold border border-transparent hover:border-[#E3E6EB] outline-none cursor-pointer ${
                                            task.priority === 'CRITICAL' ? 'text-red-600' :
                                            task.priority === 'HIGH' ? 'text-orange-600' :
                                            task.priority === 'MEDIUM' ? 'text-yellow-600' : 'text-green-600'
                                        }`}
                                    >
                                        <option value="CRITICAL">Critical</option>
                                        <option value="HIGH">High</option>
                                        <option value="MEDIUM">Medium</option>
                                        <option value="LOW">Low</option>
                                    </select>
                                </td>
                                <td className="py-2 px-3 border-r border-[#E3E6EB]">
                                    <div className="flex items-center gap-1.5">
                                        {getIssueTypeIcon(task.issue_type)}
                                        <span className="text-[11px] font-semibold text-[#697180]">{task.issue_type}</span>
                                    </div>
                                </td>
                                <td className="py-2 px-3 border-r border-[#E3E6EB]">
                                    <span className="px-2 py-0.5 rounded bg-[#EEF0F4] text-[#1B1F27] font-mono font-bold text-[11px]">
                                        {task.story_points || 0}
                                    </span>
                                </td>
                                <td className="py-2 px-3 border-r border-[#E3E6EB] text-center">
                                    <span className="text-[11px] font-mono text-[#697180]">
                                        {task.estimated_hours ? `${task.estimated_hours}h` : '—'}
                                    </span>
                                </td>
                                <td className="py-1.5 px-2 border-r border-[#E3E6EB]">
                                    <select
                                        value={task.assigned_to || ''}
                                        onChange={e => onUpdateTask(task.id, { assigned_to: e.target.value ? parseInt(e.target.value) : null })}
                                        className="w-full px-2 py-1 rounded text-xs border border-transparent hover:border-[#E3E6EB] bg-transparent focus:bg-white outline-none cursor-pointer"
                                    >
                                        <option value="">Unassigned</option>
                                        {allUsers.map(u => <option key={u.id} value={u.id}>{u.username}</option>)}
                                    </select>
                                </td>
                                <td className="py-2 px-3 border-r border-[#E3E6EB] text-[#697180] whitespace-nowrap">
                                    {task.due_date ? new Date(task.due_date).toLocaleDateString() : '—'}
                                </td>
                                <td className="py-2 px-3 text-center">
                                    <div className="flex items-center justify-center gap-1">
                                        <button
                                            onClick={() => onDuplicateTask(task.id)}
                                            className="p-1 text-[#697180] hover:text-[#3B54D6] hover:bg-[#EEF0F4] rounded"
                                            title="Duplicate task"
                                        >
                                            <Copy size={13} />
                                        </button>
                                        <button
                                            onClick={() => onDeleteTask(task.id)}
                                            className="p-1 text-[#697180] hover:text-red-600 hover:bg-red-50 rounded"
                                            title="Delete task"
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {filteredTasks.length === 0 && (
                    <div className="py-16 text-center text-[#697180]">
                        <FileSpreadsheet size={40} className="mx-auto mb-2 opacity-40 text-[#3B54D6]" />
                        <p className="font-semibold text-[#1B1F27]">No tasks match the filter criteria</p>
                        <p className="text-xs text-[#697180] mt-1">Try resetting search or filters</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default TaskTableView;

