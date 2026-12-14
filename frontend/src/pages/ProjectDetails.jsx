import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
    Plus, Star, MoreHorizontal, X, Users, Share2, Clock, MessageSquare,
    Paperclip, Tag, ChevronDown, ChevronRight, ChevronUp, List, Calendar as CalendarIcon, Layout, GitMerge, CheckSquare, Trash2,
    Flag, Target, TrendingUp, Shield, HelpCircle, AlertCircle, Package, BarChart, History,
    Layers, Activity, Briefcase, Share, PieChart, Info, Kanban, Settings, User, Edit2, Check, Circle,
    Sparkles, Loader2, Copy, Archive, Repeat, BookmarkPlus, Search, Upload
} from 'lucide-react';
import api from '../services/api';
import useAuthStore from '../store/authStore';
import CalendarView from '../components/CalendarView';
import GanttChart from '../components/GanttChart';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';
import TaskTableView from '../components/TaskTableView';
import AiRiskModal from '../components/AiRiskModal';
import RichTextEditor from '../components/RichTextEditor';
import EditTimeEntryModal from '../components/EditTimeEntryModal';

const ProjectDetails = () => {
    const { id, taskId } = useParams();
    const navigate = useNavigate();
    const { user } = useAuthStore();
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [project, setProject] = useState(null);
    const [tasks, setTasks] = useState([]);
    const [selectedTask, setSelectedTask] = useState(null);
    const [comments, setComments] = useState([]);
    const [newComment, setNewComment] = useState('');
    const [replyingTo, setReplyingTo] = useState(null);
    const [replyText, setReplyText] = useState('');
    const [checklistItems, setChecklistItems] = useState([]);
    const [newChecklistText, setNewChecklistText] = useState('');
    const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
    const [newTask, setNewTask] = useState({
        title: '',
        description: '',
        priority: 'MEDIUM',
        status: 'TODO',
        due_date: '',
        issue_type: 'TASK',
        story_points: 0,
        parent_task: null
    });
    const [sprints, setSprints] = useState([]);
    const [taskTemplates, setTaskTemplates] = useState([]);
    useEffect(() => {
        api.get('/projects/task-templates/').then(r => setTaskTemplates(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    }, []);
    const [showSprintModal, setShowSprintModal] = useState(false);
    const [newSprint, setNewSprint] = useState({ name: '', goal: '', start_date: '', end_date: '' });
    const [searchParams, setSearchParams] = useSearchParams();
    const viewMode = searchParams.get('tab') || 'board';
    const setViewMode = (tab) => setSearchParams({ tab });
    const [allUsers, setAllUsers] = useState([]);
    const [activeTimer, setActiveTimer] = useState(null);
    const [elapsedTime, setElapsedTime] = useState(0);
    const [isAddingCard, setIsAddingCard] = useState({ columnId: null, title: '' });
    const [newGoal, setNewGoal] = useState({ title: '', description: '', target_date: '' });
    const [showGoalModal, setShowGoalModal] = useState(false);
    const [newDeliverable, setNewDeliverable] = useState({ name: '', description: '', due_date: '' });
    const [showDeliverableModal, setShowDeliverableModal] = useState(false);

    // Modal states
    const [showShareModal, setShowShareModal] = useState(false);
    const [showImportModal, setShowImportModal] = useState(false);
    const [importFile, setImportFile] = useState(null);
    const [isImporting, setIsImporting] = useState(false);
    const [importResult, setImportResult] = useState(null);
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [showMembersModal, setShowMembersModal] = useState(false);
    const [pendingMemberId, setPendingMemberId] = useState(null);
    const [newMemberRole, setNewMemberRole] = useState('MEMBER');
    const [showLabelsModal, setShowLabelsModal] = useState(false);
    const [showDatesModal, setShowDatesModal] = useState(false);
    const [showAttachmentModal, setShowAttachmentModal] = useState(false);
    const [tempDueDate, setTempDueDate] = useState('');
    const [tempStartDate, setTempStartDate] = useState('');
    const [selectedFile, setSelectedFile] = useState(null);
    const [attachments, setAttachments] = useState([]);
    const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
    const [showSubtaskInput, setShowSubtaskInput] = useState(false);
    const [showDependencyInput, setShowDependencyInput] = useState(false);
    const [dependencySearch, setDependencySearch] = useState('');
    const [isRoadmapModalOpen, setIsRoadmapModalOpen] = useState(false);
    const [newMilestone, setNewMilestone] = useState({ name: '', due_date: '', description: '' });
    const [releases, setReleases] = useState([]);
    const [showReleaseModal, setShowReleaseModal] = useState(false);
    const [newRelease, setNewRelease] = useState({ name: '', version: '', release_date: '', description: '' });
    const [retrospectives, setRetrospectives] = useState([]);
    const [capacities, setCapacities] = useState([]);
    const [showRetroModal, setShowRetroModal] = useState(false);
    const [activeSprintForRetro, setActiveSprintForRetro] = useState(null);
    const [newRetro, setNewRetro] = useState({ what_went_well: '', what_could_be_improved: '', action_items: '' });
    const [selectedRetroSprint, setSelectedRetroSprint] = useState(null);
    const [selectedReportSprint, setSelectedReportSprint] = useState(null);
    const [reportType, setReportType] = useState('BURNDOWN');
    const [showCapacityModal, setShowCapacityModal] = useState(false);
    const [memberCapacities, setMemberCapacities] = useState({});
    const [activeCardMenu, setActiveCardMenu] = useState(null);
    const [shareEmail, setShareEmail] = useState('');
    const [showBackgroundModal, setShowBackgroundModal] = useState(false);
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [settingsForm, setSettingsForm] = useState({ name: '', description: '' });
    const [newStatusName, setNewStatusName] = useState('');
    const [newStatusColor, setNewStatusColor] = useState('#E3E6EB');
    const [newStatusCategory, setNewStatusCategory] = useState('TODO');

    // Bulk operations
    const [selectedTaskIds, setSelectedTaskIds] = useState([]);
    const [isBulkMode, setIsBulkMode] = useState(false);
    const [auditLogs, setAuditLogs] = useState([]);
    const [reportData, setReportData] = useState({ burndown: { ideal: [], actual: [] }, velocity: [], burnup: [], workload: [] });
    const [isLoadingReports, setIsLoadingReports] = useState(false);

    // Section 3: Visualization & Boards
    const [groupBy, setGroupBy] = useState('none'); // none, assignee, priority
    const [draggedTaskId, setDraggedTaskId] = useState(null);

    // Collaboration & Communication
    const [announcements, setAnnouncements] = useState([]);
    const [chatMessages, setChatMessages] = useState([]);
    const [notifications, setNotifications] = useState([]);
    const [collaborateMode, setCollaborateMode] = useState('chat'); // chat, announcements, notifications
    const [newChatText, setNewChatText] = useState('');
    const [chatFile, setChatFile] = useState(null);
    const [newAnnounce, setNewAnnounce] = useState({ title: '', content: '' });
    const [showAnnounceModal, setShowAnnounceModal] = useState(false);
    const [timeEntries, setTimeEntries] = useState([]);
    const [showTimeModal, setShowTimeModal] = useState(false);
    const [editingTimeEntry, setEditingTimeEntry] = useState(null);

    // AI Assistant States
    const [showAiSuggestModal, setShowAiSuggestModal] = useState(false);
    const [isSuggestingTasks, setIsSuggestingTasks] = useState(false);
    const [aiSuggestedTasks, setAiSuggestedTasks] = useState([]);
    const [selectedAiTaskIndices, setSelectedAiTaskIndices] = useState([]);
    const [isAddingAiTasks, setIsAddingAiTasks] = useState(false);
    const [aiSummary, setAiSummary] = useState(null);
    const [isSummarizingTask, setIsSummarizingTask] = useState(false);
    const [newTimeEntry, setNewTimeEntry] = useState({ task: '', description: '', duration_minutes: 0, is_billable: true, start_time: '' });
    const [timeStats, setTimeStats] = useState({ today_minutes: 0, week_minutes: 0 });
    const PRESET_TAG_COLORS = [
        '#EF4444',
        '#F97316',
        '#EAB308',
        '#22C55E',
        '#3B54D6',
        '#8B5CF6',
        '#EC4899',
        '#6B7280'
    ];
    const [availableTags, setAvailableTags] = useState([]);
    const [customFieldDefs, setCustomFieldDefs] = useState([]);
    const [selectedTagIds, setSelectedTagIds] = useState([]);
    const [selectedAssigneeIds, setSelectedAssigneeIds] = useState([]);
    const [newTagName, setNewTagName] = useState('');
    const [newTagColor, setNewTagColor] = useState('#3B54D6');
    const [isCreatingTag, setIsCreatingTag] = useState(false);
    const [showInlineTagCreate, setShowInlineTagCreate] = useState(false);
    const [memberSearchQuery, setMemberSearchQuery] = useState('');
    const [showAssigneeDropdown, setShowAssigneeDropdown] = useState(false);
    const [assigneeSearchQuery, setAssigneeSearchQuery] = useState('');
    const [isDuplicatingTask, setIsDuplicatingTask] = useState(false);
    const [showAiRiskModal, setShowAiRiskModal] = useState(false);
    const [isLoadingRisk, setIsLoadingRisk] = useState(false);
    const [projectRiskData, setProjectRiskData] = useState(null);
    const [allProjectsList, setAllProjectsList] = useState([]);
    const [showManageDeps, setShowManageDeps] = useState(false);
    const [selectedDepId, setSelectedDepId] = useState('');
    const [showNewSubForm, setShowNewSubForm] = useState(false);
    const [newSubName, setNewSubName] = useState('');
    const [projectSearchQuery, setProjectSearchQuery] = useState('');
    const [filterPriority, setFilterPriority] = useState('ALL');
    const [filterAssignee, setFilterAssignee] = useState('ALL');
    const [filterType, setFilterType] = useState('ALL');
    const [workloadRecs, setWorkloadRecs] = useState(null);
    const [isBalancingWorkload, setIsBalancingWorkload] = useState(false);

    const fetchProjectDetails = async () => {
        try {
            const [projectRes, tasksRes, userRes, sprintRes, releaseRes, retrosRes, capacityRes, activityRes, announceRes, notifyRes] = await Promise.all([
                api.get(`/projects/projects/${id}/`),
                api.get(`/projects/tasks/?project_id=${id}`),
                api.get('/users/list/'),
                api.get(`/projects/sprints/?project_id=${id}`),
                api.get(`/projects/releases/?project_id=${id}`),
                api.get('/projects/retrospectives/'),
                api.get('/projects/capacities/'),
                api.get(`/projects/projects/${id}/recent_activity/`),
                api.get(`/collaboration/announcements/?project_id=${id}`),
                api.get('/collaboration/notifications/')
            ]);
            setProject(projectRes.data);
            setTasks(tasksRes.data);
            setAllUsers(userRes.data);
            setSprints(sprintRes.data);
            setReleases(releaseRes.data);
            setRetrospectives(retrosRes.data);
            setCapacities(capacityRes.data);
            setAuditLogs(activityRes.data);
            setAnnouncements(announceRes.data);
            setNotifications(notifyRes.data);

            // Fetch tags for the project
            try {
                const tagsRes = await api.get('/projects/tags/');
                setAvailableTags(Array.isArray(tagsRes.data) ? tagsRes.data : (tagsRes.data?.results || []));
            } catch (_) {}

            // Fetch custom field definitions for the project
            try {
                const cfRes = await api.get(`/projects/custom-fields/?project_id=${id}`);
                setCustomFieldDefs(Array.isArray(cfRes.data) ? cfRes.data : (cfRes.data?.results || []));
            } catch (_) {}

            // Fetch all projects for dependency selection
            try {
                const allProjRes = await api.get('/projects/projects/');
                setAllProjectsList(Array.isArray(allProjRes.data) ? allProjRes.data : (allProjRes.data?.results || []));
            } catch (_) {}

            // Fetch time tracking data
            const timeRes = await api.get(`/timetracking/entries/?project_id=${id}`);
            setTimeEntries(timeRes.data);
            const timeStatsRes = await api.get('/timetracking/entries/stats/');
            setTimeStats(timeStatsRes.data);

            if (!selectedReportSprint) {
                const activeSprint = sprintRes.data.find(s => s.status === 'ACTIVE');
                if (activeSprint) setSelectedReportSprint(activeSprint.id);
            }
        } catch (error) { console.error("Fetch error:", error); }
    };

    const handleImportCsv = async (e) => {
        e.preventDefault();
        if (!importFile) return;
        setIsImporting(true);
        setImportResult(null);
        try {
            const form = new FormData();
            form.append('project', id);
            form.append('file', importFile);
            const res = await api.post('/projects/tasks/import-csv/', form, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            setImportResult(res.data);
            showToast(`${res.data.imported} tasks imported`, 'success');
            await fetchProjectDetails();
            if (!res.data.skipped) {
                setShowImportModal(false);
                setImportFile(null);
            }
        } catch (err) {
            showToast(err?.response?.data?.error || 'Import failed', 'error');
        } finally {
            setIsImporting(false);
        }
    };

    const fetchReportData = async () => {
        if (viewMode !== 'reports' && viewMode !== 'workload') return;
        setIsLoadingReports(true);
        try {
            if (reportType === 'BURNDOWN' && selectedReportSprint) {
                const res = await api.get(`/reports/analytics/burndown/?sprint_id=${selectedReportSprint}`);
                setReportData(prev => ({ ...prev, burndown: res.data }));
            } else if (reportType === 'VELOCITY') {
                const res = await api.get(`/reports/analytics/velocity/?project_id=${id}`);
                setReportData(prev => ({ ...prev, velocity: res.data }));
            } else if (reportType === 'BURNUP' && selectedReportSprint) {
                const res = await api.get(`/reports/analytics/burnup/?sprint_id=${selectedReportSprint}`);
                setReportData(prev => ({ ...prev, burnup: res.data }));
            }

            if (viewMode === 'workload') {
                const res = await api.get(`/reports/analytics/workload/?project_id=${id}`);
                setReportData(prev => ({ ...prev, workload: res.data }));
            }
        } catch (error) {
            console.error("Report fetch error:", error);
        } finally {
            setIsLoadingReports(false);
        }
    };

    useEffect(() => {
        fetchReportData();
        if (viewMode === 'collaboration') {
            fetchChatMessages();
        }
    }, [viewMode, reportType, selectedReportSprint]);

    const fetchChatMessages = async () => {
        try {
            const res = await api.get(`/collaboration/chat/?content_type=project&object_id=${id}`);
            setChatMessages(res.data);
        } catch (error) { console.error("Chat fetch error:", error); }
    };

    const fetchTaskSideData = async (task) => {
        try {
            const [commentsRes, attachmentsRes, auditRes, checklistRes] = await Promise.all([
                api.get(`/activity/comments/?content_type=task&object_id=${task.id}`),
                api.get(`/activity/attachments/?content_type=task&object_id=${task.id}`),
                api.get(`/activity/audit-logs/?content_type=task&object_id=${task.id}`),
                api.get(`/projects/checklists/?task_id=${task.id}`)
            ]);
            setComments(commentsRes.data);
            setAttachments(attachmentsRes.data);
            setAuditLogs(auditRes.data);
            setChecklistItems(checklistRes.data || []);
        } catch (error) { console.error(error); }
    };

    const handleAddChecklistItem = async () => {
        if (!newChecklistText.trim() || !selectedTask) return;
        try {
            const res = await api.post('/projects/checklists/', {
                task: selectedTask.id,
                text: newChecklistText.trim()
            });
            setChecklistItems(prev => [...prev, res.data]);
            setNewChecklistText('');
        } catch (err) {
            console.error('Failed to add checklist item', err);
        }
    };

    const handleToggleChecklistItem = async (itemId) => {
        try {
            const res = await api.post(`/projects/checklists/${itemId}/toggle/`);
            setChecklistItems(prev => prev.map(item => item.id === itemId ? res.data : item));
        } catch (err) {
            console.error('Failed to toggle checklist item', err);
        }
    };

    const handleDeleteChecklistItem = async (itemId) => {
        try {
            await api.delete(`/projects/checklists/${itemId}/`);
            setChecklistItems(prev => prev.filter(item => item.id !== itemId));
        } catch (err) {
            console.error('Failed to delete checklist item', err);
        }
    };

    const handleFileUpload = async () => {
        if (!selectedFile || !selectedTask) return;

        try {
            const formData = new FormData();
            formData.append('file', selectedFile);
            formData.append('content_type_name', 'task');
            formData.append('object_id', selectedTask.id);

            await api.post('/activity/attachments/', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            setSelectedFile(null);
            setShowAttachmentModal(false);
            fetchTaskSideData(selectedTask);
        } catch (error) {
            showToast('Failed to upload file. Please try again.', 'error');
        }
    };

    useEffect(() => {
        fetchProjectDetails();
        const fetchCurrentTimer = async () => {
            try {
                const res = await api.get('/timetracking/entries/current/');
                if (res.data) {
                    setActiveTimer(res.data);
                    const start = new Date(res.data.start_time).getTime();
                    setElapsedTime(Math.floor((new Date().getTime() - start) / 1000));
                }
            } catch (e) { }
        };
        fetchCurrentTimer();
    }, [id]);

    useEffect(() => {
        if (selectedTask) fetchTaskSideData(selectedTask);
    }, [selectedTask]);

    useEffect(() => {
        let interval;
        if (activeTimer) interval = setInterval(() => setElapsedTime(prev => prev + 1), 1000);
        return () => clearInterval(interval);
    }, [activeTimer]);

    useEffect(() => {
        if (selectedTask && tasks.length > 0) {
            const updated = tasks.find(t => t.id === selectedTask.id);
            if (updated) setSelectedTask(updated);
        }
    }, [tasks]);

    // Deep links (/projects/:id/tasks/:taskId and ?task=) open that task once,
    // so later renders (task edits) do not pull focus back to the linked task.
    const linkedTaskId = taskId || searchParams.get('task');
    const openedLinkRef = useRef(null);
    useEffect(() => {
        if (!linkedTaskId || tasks.length === 0) return;
        if (openedLinkRef.current === String(linkedTaskId)) return;
        const target = tasks.find(t => String(t.id) === String(linkedTaskId));
        if (!target) return;
        openedLinkRef.current = String(linkedTaskId);
        setSelectedTask(target);
    }, [linkedTaskId, tasks]);

    useEffect(() => {
        const handleClickOutside = () => {
            if (showMoreMenu) setShowMoreMenu(false);
        };
        document.addEventListener('click', handleClickOutside);
        return () => document.removeEventListener('click', handleClickOutside);
    }, [showMoreMenu]);

    const handleCreateTask = async (e) => {
        e.preventDefault();
        try {
            const payload = {
                ...newTask,
                project: id,
                description: newTask.description?.trim() || null,
                due_date: newTask.due_date || null,
                parent_task: newTask.parent_task || null,
                status: newTask.status || 'TODO',
                tags: selectedTagIds,
                assignees: selectedAssigneeIds,
                assigned_to: selectedAssigneeIds[0] || null,
            };

            await api.post('/projects/tasks/', payload);
            setIsTaskModalOpen(false);
            setNewTask({
                title: '',
                description: '',
                priority: 'MEDIUM',
                status: 'TODO',
                due_date: '',
                issue_type: 'TASK',
                story_points: 0,
                parent_task: null
            });
            setSelectedTagIds([]);
            setSelectedAssigneeIds([]);
            fetchProjectDetails();
            showToast("Issue created successfully", "success");
        } catch (error) {
            console.error('Failed to create issue:', error.response?.data);
            showToast(error.response?.data?.title?.[0] || error.response?.data?.detail || "Failed to create issue", "error");
        }
    };

    const handleQuickAddCard = async (columnId) => {
        if (!isAddingCard.title.trim()) return;
        try {
            await api.post('/projects/tasks/', {
                title: isAddingCard.title,
                project: id,
                status: columnId,
                priority: 'MEDIUM'
            });
            setIsAddingCard({ columnId: null, title: '' });
            fetchProjectDetails();
        } catch (error) { }
    };

    const handleUpdateTask = async (taskId, data) => {
        try {
            const res = await api.patch(`/projects/tasks/${taskId}/`, data);
            const updated = res.data || data;
            if (selectedTask && selectedTask.id === taskId) {
                setSelectedTask(prev => ({ ...prev, ...updated }));
            }
            setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...updated } : t));
            fetchProjectDetails();
            return updated;
        } catch (error) {
            console.error('Failed to update task:', error);
            throw error;
        }
    };

    const handleToggleAssignee = async (userId) => {
        if (!selectedTask) return;
        const currentAssigneeIds = (selectedTask.assignees_details && selectedTask.assignees_details.length > 0)
            ? selectedTask.assignees_details.map(u => u.id)
            : (selectedTask.assignees || []).map(u => typeof u === 'object' ? u.id : u);

        if (currentAssigneeIds.length === 0 && selectedTask.assigned_to) {
            currentAssigneeIds.push(selectedTask.assigned_to);
        }

        const newAssigneeIds = currentAssigneeIds.includes(userId)
            ? currentAssigneeIds.filter(id => id !== userId)
            : [...currentAssigneeIds, userId];

        const patchData = { assignees: newAssigneeIds };
        if (newAssigneeIds.length > 0) {
            if (!newAssigneeIds.includes(selectedTask.assigned_to)) {
                patchData.assigned_to = newAssigneeIds[0];
            }
        } else {
            patchData.assigned_to = null;
        }

        try {
            await handleUpdateTask(selectedTask.id, patchData);
            showToast(newAssigneeIds.includes(userId) ? 'Assignee added' : 'Assignee removed', 'success');
        } catch (err) {
            showToast('Failed to update assignees', 'error');
        }
    };

    const handleCreateInlineTag = async (e) => {
        if (e) e.preventDefault();
        if (!newTagName.trim()) {
            showToast('Please enter a tag name', 'error');
            return;
        }
        setIsCreatingTag(true);
        try {
            const res = await api.post('/projects/tags/', {
                name: newTagName.trim(),
                color: newTagColor || '#3B54D6'
            });
            const created = res.data;
            setAvailableTags(prev => [...prev, created]);
            setNewTagName('');
            showToast(`Tag "${created.name}" created!`, 'success');

            if (selectedTask) {
                const currentIds = (selectedTask.tags_details && selectedTask.tags_details.length > 0)
                    ? selectedTask.tags_details.map(t => t.id)
                    : (selectedTask.tags || []).map(t => typeof t === 'object' ? t.id : t);
                const nextIds = Array.from(new Set([...currentIds, created.id]));
                await handleUpdateTask(selectedTask.id, { tags: nextIds });
            } else if (isTaskModalOpen) {
                setSelectedTagIds(prev => Array.from(new Set([...prev, created.id])));
            }
            setShowInlineTagCreate(false);
        } catch (err) {
            console.error('Failed to create tag', err);
            showToast(err.response?.data?.name?.[0] || 'Failed to create tag', 'error');
        } finally {
            setIsCreatingTag(false);
        }
    };

    const handleToggleTaskTag = async (taskId, tagId) => {
        const task = tasks.find(t => t.id === taskId) || (selectedTask?.id === taskId ? selectedTask : null);
        if (!task) return;

        const currentIds = (task.tags_details && task.tags_details.length > 0)
            ? task.tags_details.map(t => t.id)
            : (task.tags || []).map(t => typeof t === 'object' ? t.id : t);

        const newIds = currentIds.includes(tagId)
            ? currentIds.filter(id => id !== tagId)
            : [...currentIds, tagId];

        try {
            await handleUpdateTask(taskId, { tags: newIds });
            showToast(newIds.includes(tagId) ? 'Tag added' : 'Tag removed', 'success');
        } catch (err) {
            showToast('Failed to update tags', 'error');
        }
    };

    const handleBulkOperation = async (operation, value = null) => {
        try {
            await api.post('/projects/tasks/bulk_operation/', {
                ids: selectedTaskIds,
                operation,
                value
            });
            showToast(`Bulk ${operation} successful`, 'success');
            setSelectedTaskIds([]);
            setIsBulkMode(false);
            fetchProjectDetails();
        } catch (error) {
            showToast("Bulk operation failed", 'error');
        }
    };

    const startTimer = async (taskId) => {
        try {
            const res = await api.post('/timetracking/entries/start_timer/', { task_id: taskId });
            setActiveTimer(res.data);
            setElapsedTime(0);
        } catch (error) { }
    };

    const stopTimer = async () => {
        try {
            await api.post('/timetracking/entries/stop_timer/');
            setActiveTimer(null);
            setElapsedTime(0);
            fetchProjectDetails();
        } catch (error) { }
    };

    const handlePostComment = async (parentId = null) => {
        const isReply = parentId !== null && typeof parentId !== 'object';
        const text = isReply ? replyText : newComment;
        if (!text.trim()) return;
        try {
            const payload = {
                text,
                content_type_name: 'task',
                object_id: selectedTask.id
            };
            if (isReply) payload.parent = parentId;
            await api.post('/activity/comments/', payload);
            if (isReply) {
                setReplyText('');
                setReplyingTo(null);
            } else {
                setNewComment('');
            }
            fetchTaskSideData(selectedTask);
        } catch (error) {
            console.error('Failed to post comment:', error);
        }
    };

    const handleAssignMember = async (userId, role = 'MEMBER') => {
        try {
            if (selectedTask) {
                await handleUpdateTask(selectedTask.id, { assigned_to: userId });
                setShowMembersModal(false);
            } else {
                await api.post(`/projects/projects/${id}/add_member/`, { user_id: userId, role });
                setPendingMemberId(null);
                setNewMemberRole('MEMBER');
                await fetchProjectDetails();
                showToast('Member added', 'success');
            }
        } catch (error) {
            console.error("Failed to update members", error);
            showToast(error?.response?.data?.error || 'Could not add the member', 'error');
        }
    };

    const canManageProjectMembers = ['ADMIN', 'MANAGER'].includes(project?.my_role);
    const memberRoleValue = (memberId) => {
        if (String(memberId) === String(project?.created_by)) return 'ADMIN';
        return project?.member_roles?.find(r => String(r.user) === String(memberId))?.role || 'MEMBER';
    };

    const handleSetMemberRole = async (userId, role) => {
        try {
            await api.post(`/projects/projects/${id}/set-member-role/`, { user_id: userId, role });
            await fetchProjectDetails();
            showToast('Role updated', 'success');
        } catch (error) {
            showToast(error?.response?.data?.error || 'Could not update the role', 'error');
        }
    };

    const handleRemoveProjectMember = async (member) => {
        const ok = await confirm({
            title: 'Remove member',
            message: `Remove ${member.username} from this project?`,
            confirmText: 'Remove',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.post(`/projects/projects/${id}/remove_member/`, { user_id: member.id });
            await fetchProjectDetails();
            showToast('Member removed', 'success');
        } catch (error) {
            showToast(error?.response?.data?.error || 'Could not remove the member', 'error');
        }
    };

    const handleUpdatePriority = async (priority) => {
        try {
            await handleUpdateTask(selectedTask.id, { priority });
            setShowLabelsModal(false);
        } catch (error) { }
    };

    const handleUpdateDates = async () => {
        const data = {};
        if (tempStartDate) data.start_date = tempStartDate;
        if (tempDueDate) data.due_date = tempDueDate;

        if (Object.keys(data).length === 0) return;

        try {
            await handleUpdateTask(selectedTask.id, data);
            setShowDatesModal(false);
            setTempStartDate('');
            setTempDueDate('');
        } catch (error) { }
    };

    const handleMoveAllCards = async (sourceStatus, targetStatus) => {
        if (sourceStatus === targetStatus) return;
        const tasksToMove = tasks.filter(t => t.status === sourceStatus);

        // Optimistic update
        const updatedTasks = tasks.map(t => t.status === sourceStatus ? { ...t, status: targetStatus } : t);
        setTasks(updatedTasks);
        setActiveListMenu(null);

        try {
            await Promise.all(tasksToMove.map(t => api.patch(`/projects/tasks/${t.id}/`, { status: targetStatus })));
            fetchProjectDetails();
        } catch (e) { console.error('Move failed', e); }
    };

    const handleSortList = (columnId, criteria) => {
        const colTasks = tasks.filter(t => t.status === columnId);
        const otherTasks = tasks.filter(t => t.status !== columnId);

        const sorted = colTasks.sort((a, b) => {
            if (criteria === 'date') return new Date(a.created_at) - new Date(b.created_at); // Newest first
            if (criteria === 'priority') {
                const p = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
                return p[a.priority] - p[b.priority];
            }
            return 0;
        });

        setTasks([...otherTasks, ...sorted]);
        setActiveListMenu(null);
    };

    const handleMoveCard = async (taskId, targetStatus) => {
        try {
            // Optimistic update for better UI feel
            if (activeCardMenu) {
                setTasks(tasks.map(t => t.id === taskId ? { ...t, status: targetStatus } : t));
                setActiveCardMenu(null);
            }

            await api.patch(`/projects/tasks/${taskId}/`, { status: targetStatus });
            fetchProjectDetails(); // Sync to be sure

            if (selectedTask && selectedTask.id === taskId) {
                setSelectedTask({ ...selectedTask, status: targetStatus });
            }
        } catch (error) {
            fetchProjectDetails(); // Revert on failure
        }
    };

    const handleDeleteCard = async (taskId) => {
        const ok = await confirm({
            title: 'Delete Card',
            message: 'Are you sure you want to permanently delete this card?',
            confirmText: 'Delete Card',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/projects/tasks/${taskId}/`);
            fetchProjectDetails();
            setActiveCardMenu(null);
            if (selectedTask?.id === taskId) setSelectedTask(null);
        } catch (error) { }
    };

    const handleDuplicateTask = async (taskId) => {
        setIsDuplicatingTask(true);
        try {
            await api.post(`/projects/tasks/${taskId}/duplicate/`);
            fetchProjectDetails();
            showToast('Task duplicated!', 'success');
        } catch (error) {
            showToast('Failed to duplicate task', 'error');
        } finally {
            setIsDuplicatingTask(false);
        }
    };

    const handleAnalyzeProjectRisk = async () => {
        setShowAiRiskModal(true);
        setIsLoadingRisk(true);
        try {
            const res = await api.post('/ai/analyze-risk/', { project_id: id });
            setProjectRiskData(res.data);
        } catch (err) {
            console.error('Failed to analyze project risk:', err);
            showToast('AI Risk Analysis failed', 'error');
        } finally {
            setIsLoadingRisk(false);
        }
    };

    const handleOpenAiSuggest = async () => {
        setShowAiSuggestModal(true);
        if (aiSuggestedTasks.length > 0) return;
        setIsSuggestingTasks(true);
        try {
            const res = await api.post('/ai/suggest-tasks/', {
                project_name: project?.name || 'Project',
                current_tasks: tasks.slice(0, 10).map(t => ({ title: t.title }))
            });
            const suggestions = res.data.suggestions || [];
            setAiSuggestedTasks(suggestions);
            setSelectedAiTaskIndices(suggestions.map((_, i) => i));
        } catch (err) {
            console.error('Failed to get AI task suggestions:', err);
            showToast('Failed to load AI suggestions', 'error');
        } finally {
            setIsSuggestingTasks(false);
        }
    };

    const handleAddSelectedAiTasks = async () => {
        const tasksToAdd = aiSuggestedTasks.filter((_, idx) => selectedAiTaskIndices.includes(idx));
        if (tasksToAdd.length === 0) {
            showToast('Select at least one task to add', 'info');
            return;
        }
        setIsAddingAiTasks(true);
        // Use the first column of this board, so the new card never keeps a
        // built-in status that no column shows.
        const boardStatus = project?.custom_statuses?.[0]?.name || 'TODO';
        try {
            for (const task of tasksToAdd) {
                await api.post('/projects/tasks/', {
                    title: task.title,
                    description: task.description || '',
                    priority: task.priority || 'MEDIUM',
                    project: id,
                    status: boardStatus,
                    story_points: task.estimated_hours || 2
                });
            }
            setShowAiSuggestModal(false);
            setAiSuggestedTasks([]);
            fetchProjectDetails();
            showToast(`Added ${tasksToAdd.length} AI suggested tasks!`, 'success');
        } catch (err) {
            console.error('Failed to add suggested tasks:', err);
            showToast('Failed to add tasks to board', 'error');
        } finally {
            setIsAddingAiTasks(false);
        }
    };

    const handleGenerateTaskSummary = async () => {
        if (!selectedTask) return;
        setIsSummarizingTask(true);
        try {
            const contextText = `Task: ${selectedTask.title}\nDescription: ${selectedTask.description || 'No description'}\nPriority: ${selectedTask.priority}\nSubtasks: ${(selectedTask.subtasks || []).map(s => s.title).join(', ')}`;
            const res = await api.post('/ai/summarize/', { text: contextText });
            setAiSummary(res.data.summary);
            showToast('AI Summary generated!', 'success');
        } catch (err) {
            console.error('AI summary failed:', err);
            showToast('Failed to generate summary', 'error');
        } finally {
            setIsSummarizingTask(false);
        }
    };

    const [isAiBreakingDown, setIsAiBreakingDown] = useState(false);

    const handleAiBreakdownSubtasks = async () => {
        if (!selectedTask) return;
        setIsAiBreakingDown(true);
        try {
            const res = await api.post('/ai/breakdown/', {
                title: selectedTask.title,
                description: selectedTask.description || ''
            });
            const subtasks = res.data.subtasks || [];
            if (subtasks.length === 0) {
                showToast('No subtasks generated', 'info');
                return;
            }
            for (const sub of subtasks) {
                await api.post('/projects/tasks/', {
                    title: sub.title,
                    project: id,
                    parent_task: selectedTask.id,
                    status: 'TODO',
                    priority: sub.priority || 'MEDIUM'
                });
            }
            fetchProjectDetails();
            showToast(`AI created ${subtasks.length} subtasks!`, 'success');
        } catch (err) {
            console.error('AI breakdown failed:', err);
            showToast('AI Breakdown failed. Try again.', 'error');
        } finally {
            setIsAiBreakingDown(false);
        }
    };

    const [isSuggestingPriority, setIsSuggestingPriority] = useState(false);
    const handleSuggestPriority = async () => {
        if (!newTask.title) {
            showToast('Enter a task title first to suggest priority', 'info');
            return;
        }
        try {
            setIsSuggestingPriority(true);
            const res = await api.post('/ai/suggest-priority/', {
                title: newTask.title,
                description: newTask.description || ''
            });
            if (res.data?.priority) {
                setNewTask(prev => ({ ...prev, priority: res.data.priority }));
                showToast(`AI Suggested: ${res.data.priority} - ${res.data.reason || 'Optimal scope'}`, 'success');
            }
        } catch (err) {
            console.error('Priority suggestion failed', err);
            showToast('Could not suggest priority', 'error');
        } finally {
            setIsSuggestingPriority(false);
        }
    };

    const [isGeneratingProjectSummary, setIsGeneratingProjectSummary] = useState(false);
    const [projectExecutiveSummary, setProjectExecutiveSummary] = useState(null);
    const handleGenerateProjectSummary = async () => {
        setIsGeneratingProjectSummary(true);
        try {
            const totalTasks = tasks.length;
            const completed = tasks.filter(t => t.status === 'DONE').length;
            const overdue = tasks.filter(t => t.due_date && new Date(t.due_date) < new Date() && t.status !== 'DONE').length;
            const contextText = `Project: ${project?.name || ''}\nTotal Tasks: ${totalTasks}\nCompleted Tasks: ${completed}\nOverdue Tasks: ${overdue}\nHealth: ${project?.health_status || 'ON_TRACK'}\nRecent Tasks: ${tasks.slice(0, 5).map(t => t.title).join(', ')}`;
            const res = await api.post('/ai/summarize/', { text: contextText });
            setProjectExecutiveSummary(res.data.summary);
            showToast('Executive project summary generated!', 'success');
        } catch (err) {
            console.error('Project summary failed', err);
            showToast('Failed to generate project summary', 'error');
        } finally {
            setIsGeneratingProjectSummary(false);
        }
    };

    const [isSavingTemplate, setIsSavingTemplate] = useState(false);
    const handleSaveAsTemplate = async () => {
        setIsSavingTemplate(true);
        try {
            await api.post(`/projects/projects/${id}/save-as-template/`, {
                name: `${project.name} Template`,
                description: project.description || 'Reusable workspace template'
            });
            showToast('Saved as reusable organization template!', 'success');
            setShowSettingsModal(false);
        } catch (err) {
            console.error('Failed to save as template', err);
            showToast('Failed to save project as template', 'error');
        } finally {
            setIsSavingTemplate(false);
        }
    };

    const handleToggleArchiveProject = async () => {
        try {
            const endpoint = project?.is_archived ? 'unarchive' : 'archive';
            const res = await api.post(`/projects/projects/${id}/${endpoint}/`);
            setProject(prev => ({ ...prev, is_archived: res.data.is_archived }));
            showToast(res.data.is_archived ? 'Project archived!' : 'Project unarchived!', 'success');
            setShowSettingsModal(false);
        } catch (err) {
            console.error('Failed to toggle archive state', err);
            showToast('Failed to change archive state', 'error');
        }
    };

    const handleAddSubtask = async () => {
        if (!newSubtaskTitle.trim()) return;
        try {
            await api.post('/projects/tasks/', {
                title: newSubtaskTitle,
                project: id,
                parent_task: selectedTask.id,
                status: 'TODO',
                priority: 'MEDIUM'
            });
            setNewSubtaskTitle('');
            fetchProjectDetails();
            // Also refresh selected task if it's currently open
            // But fetchProjectDetails updates 'tasks'. We need to sync selectedTask?
            // Actually fetchProjectDetails updates 'tasks' state, but selectedTask is a separate state object.
            // When tasks change, we should find the updated task in the list and update selectedTask.
            // Use useEffect or manual sync.
        } catch (error) { showToast('Failed to add subtask', 'error'); }
    };

    const handleToggleSubtaskStatus = async (subtaskId, currentStatus) => {
        const newStatus = currentStatus === 'DONE' ? 'TODO' : 'DONE';
        try {
            await api.patch(`/projects/tasks/${subtaskId}/`, { status: newStatus });
            fetchProjectDetails();
        } catch (error) { }
    };

    const handleAddDependency = async (depId) => {
        const currentDeps = selectedTask.dependencies || [];
        if (currentDeps.includes(depId)) return;
        try {
            await api.patch(`/projects/tasks/${selectedTask.id}/`, {
                dependencies: [...currentDeps, depId]
            });
            fetchProjectDetails();
            setShowDependencyInput(false);
            setDependencySearch('');
        } catch (error) { showToast('Failed to add dependency', 'error'); }
    };

    const handleRemoveDependency = async (depId) => {
        const currentDeps = selectedTask.dependencies || [];
        try {
            await api.patch(`/projects/tasks/${selectedTask.id}/`, {
                dependencies: currentDeps.filter(id => id !== depId)
            });
            fetchProjectDetails();
        } catch (error) { showToast('Failed to remove dependency', 'error'); }
    };

    const handleCreateMilestone = async (e) => {
        e.preventDefault();
        try {
            await api.post('/projects/milestones/', { ...newMilestone, project: id });
            setNewMilestone({ name: '', due_date: '', description: '' });
            setIsRoadmapModalOpen(false);
            fetchProjectDetails();
            showToast('Milestone created!', 'success');
        } catch (error) { showToast('Failed to create milestone', 'error'); }
    };

    const handleCreateRelease = async (e) => {
        e.preventDefault();
        try {
            await api.post('/projects/releases/', { ...newRelease, project: id });
            setNewRelease({ name: '', version: '', release_date: '', description: '' });
            setShowReleaseModal(false);
            fetchProjectDetails();
            showToast('Release created!', 'success');
        } catch (error) { showToast('Failed to create release', 'error'); }
    };

    const handleToggleRelease = async (releaseId, currentStatus) => {
        try {
            await api.patch(`/projects/releases/${releaseId}/`, { is_released: !currentStatus });
            fetchProjectDetails();
        } catch (error) { }
    };


    // More Menu Actions
    const copyBoardLink = () => {
        const link = window.location.href;
        navigator.clipboard.writeText(link).then(() => {
            showToast('Board link copied to clipboard!', 'success');
            setShowMoreMenu(false);
        });
    };

    const printBoard = () => {
        window.print();
        setShowMoreMenu(false);
    };

    const toggleWatch = async () => {
        try {
            const res = await api.post(`/projects/projects/${id}/toggle_watch/`);
            if (res.data.status === 'watched') {
                showToast('You are now watching this board.', 'success');
            } else {
                showToast('You stopped watching this board.', 'info');
            }
            fetchProjectDetails(); // To update the state properly if we use is_watching prop
            setShowMoreMenu(false);
        } catch (e) { showToast('Failed to toggle watch', 'error'); }
    };

    const changeBackground = () => {
        setShowBackgroundModal(true);
        setShowMoreMenu(false);
    };

    const openSettings = () => {
        setSettingsForm({ name: project.name, description: project.description });
        setShowSettingsModal(true);
        setShowMoreMenu(false);
    };

    // Share Functionality removed duplicate state


    const handleShareBoard = async (e) => {
        e.preventDefault();
        if (!shareEmail.trim()) return;

        try {
            await api.post('/users/invites/', {
                email: shareEmail,
                role_name: 'DEVELOPER'
            });
            showToast(`Invitation sent to ${shareEmail}!`, 'success');
            setShareEmail('');
            setShowShareModal(false);
            fetchProjectDetails();
        } catch (error) {
            showToast('Failed to send invitation. Please try again.', 'error');
        }
    };

    const copyShareLink = () => {
        const link = window.location.href;
        navigator.clipboard.writeText(link).then(() => {
            showToast('Share link copied to clipboard!', 'success');
        });
    };

    const handleSendChat = async () => {
        if (!newChatText.trim() && !chatFile) return;
        try {
            if (chatFile) {
                const formData = new FormData();
                formData.append('text', newChatText.trim() || chatFile.name);
                formData.append('file', chatFile);
                formData.append('content_type', 'project');
                formData.append('object_id', id);
                await api.post('/collaboration/chat/', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
            } else {
                await api.post('/collaboration/chat/', {
                    text: newChatText,
                    content_type: 'project',
                    object_id: id
                });
            }
            setNewChatText('');
            setChatFile(null);
            fetchChatMessages();
            // Scroll to bottom
            setTimeout(() => {
                const stream = document.getElementById('chat-stream');
                if (stream) stream.scrollTop = stream.scrollHeight;
            }, 100);
        } catch (error) { showToast("Failed to send message", "error"); }
    };

    const handleCreateAnnouncement = async (e) => {
        e.preventDefault();
        try {
            await api.post('/collaboration/announcements/', {
                ...newAnnounce,
                project: id
            });
            setShowAnnounceModal(false);
            setNewAnnounce({ title: '', content: '' });
            fetchProjectDetails();
            showToast("Announcement published!");
        } catch (error) { showToast("Failed to publish announcement", "error"); }
    };

    const handleMarkNotificationRead = async (notifyId) => {
        try {
            await api.post(`/collaboration/notifications/${notifyId}/mark_as_read/`);
            setNotifications(prev => prev.map(n => n.id === notifyId ? { ...n, is_read: true } : n));
        } catch (error) { }
    };

    const handleToggleReaction = async (contentType, objectId, emoji) => {
        try {
            await api.post('/activity/reactions/toggle_reaction/', {
                content_type: contentType,
                object_id: objectId,
                emoji: emoji
            });
            if (contentType === 'chatmessage') fetchChatMessages();
            else fetchProjectDetails();
        } catch (error) { console.error("Reaction error:", error); }
    };

    const handleUpdateProjectSettings = async (e) => {
        e.preventDefault();
        try {
            await api.patch(`/projects/projects/${id}/`, settingsForm);
            setProject({ ...project, ...settingsForm });
            setShowSettingsModal(false);
            showToast('Settings updated!', 'success');
        } catch (error) { showToast('Failed to update settings', 'error'); }
    };

    const handleUpdateBackground = async (color) => {
        try {
            await api.patch(`/projects/projects/${id}/`, { background_color: color });
            setProject({ ...project, background_color: color });
            setShowBackgroundModal(false);
            showToast('Background updated!', 'success');
        } catch (error) { showToast('Failed to update background', 'error'); }
    };

    const handleCreateGoal = async (e) => {
        e.preventDefault();
        try {
            await api.post('/projects/goals/', { ...newGoal, project: id });
            setNewGoal({ title: '', description: '', target_date: '' });
            setShowGoalModal(false);
            fetchProjectDetails();
            showToast('Goal created!', 'success');
        } catch (error) { showToast('Failed to create goal', 'error'); }
    };

    const handleCreateDeliverable = async (e) => {
        e.preventDefault();
        try {
            await api.post('/projects/deliverables/', { ...newDeliverable, project: id });
            setNewDeliverable({ name: '', description: '', due_date: '' });
            setShowDeliverableModal(false);
            fetchProjectDetails();
            showToast('Deliverable created!', 'success');
        } catch (error) { showToast('Failed to create deliverable', 'error'); }
    };

    const handleToggleGoal = async (goalId, isAchieved) => {
        try {
            await api.patch(`/projects/goals/${goalId}/`, { is_achieved: !isAchieved });
            fetchProjectDetails();
        } catch (error) { }
    };

    const handleToggleDeliverable = async (delId, isCompleted) => {
        try {
            await api.patch(`/projects/deliverables/${delId}/`, { is_completed: !isCompleted });
            fetchProjectDetails();
        } catch (error) { }
    };

    const handleToggleStar = async () => {
        try {
            await api.post(`/projects/projects/${id}/toggle_star/`);
            fetchProjectDetails();
        } catch (error) { console.error('Failed to toggle star'); }
    };

    const handleCloseBoard = async () => {
        const ok = await confirm({
            title: 'Close Board',
            message: 'Are you sure you want to close this board? You can re-open it at any time.',
            confirmText: 'Close Board',
            isDanger: false,
        });
        if (!ok) return;
        try {
            await api.patch(`/projects/projects/${id}/`, { status: 'COMPLETED' }); // Mapping Close to Completed/Archived
            navigate('/projects');
        } catch (error) { showToast('Failed to close board', 'error'); }
    };

    const handleCreateStatus = async () => {
        if (!newStatusName.trim()) return;
        try {
            await api.post('/projects/statuses/', {
                project: id,
                name: newStatusName,
                color: newStatusColor,
                category: newStatusCategory,
                order: project.custom_statuses?.length || 0
            });
            setNewStatusName('');
            fetchProjectDetails();
        } catch (error) {
            showToast("Failed to create status", "error");
        }
    };

    const handleCreateRetro = async (e) => {
        e.preventDefault();
        try {
            await api.post('/projects/retrospectives/', { ...newRetro, sprint: activeSprintForRetro.id });
            setNewRetro({ what_went_well: '', what_could_be_improved: '', action_items: '' });
            setShowRetroModal(false);
            fetchProjectDetails();
            showToast("Retrospective saved successfully", "success");
        } catch (error) {
            showToast("Failed to save retrospective", "error");
        }
    };

    const [isGeneratingAiRetro, setIsGeneratingAiRetro] = useState(false);

    const handleAiGenerateRetro = async () => {
        setIsGeneratingAiRetro(true);
        try {
            const sprintTasks = tasks.filter(t => t.sprint === activeSprintForRetro?.id);
            const res = await api.post('/ai/generate-retro/', {
                sprint_id: activeSprintForRetro?.id,
                sprint_name: activeSprintForRetro?.name || 'Sprint',
                tasks: sprintTasks.map(t => ({ id: t.id, title: t.title, status: t.status, priority: t.priority }))
            });
            setNewRetro({
                what_went_well: res.data.what_went_well || '',
                what_could_be_improved: res.data.what_could_be_improved || '',
                action_items: res.data.action_items || ''
            });
            showToast('AI synthesized retrospective insights!', 'success');
        } catch (err) {
            showToast('AI Retro generation failed', 'error');
        } finally {
            setIsGeneratingAiRetro(false);
        }
    };

    const handleLogTime = async () => {
        try {
            await api.post('/timetracking/entries/log_manual/', {
                ...newTimeEntry,
                project: id
            });
            setShowTimeModal(false);
            setNewTimeEntry({ task: '', description: '', duration_minutes: 0, is_billable: true, start_time: '' });
            fetchProjectDetails();
            showToast('Time logged successfully', 'success');
        } catch (error) {
            showToast('Failed to log time', 'error');
        }
    };

    const handleCreateSprint = async () => {
        if (!newSprint.name || !newSprint.start_date || !newSprint.end_date) return;
        try {
            await api.post('/projects/sprints/', { ...newSprint, project: id });
            setNewSprint({ name: '', goal: '', start_date: '', end_date: '' });
            setShowSprintModal(false);
            fetchProjectDetails();
        } catch (error) { showToast("Failed to create sprint", "error"); }
    };

    const handleUpdateCapacity = async (memberId, hours) => {
        try {
            await api.post('/projects/capacities/', {
                project: id,
                user: memberId,
                capacity_hours: hours,
                sprint: sprints.find(s => s.status === 'ACTIVE')?.id
            });
            fetchProjectDetails();
        } catch (error) { showToast("Failed to update capacity", "error"); }
    };

    const handleDeleteStatus = async (statusId) => {
        const ok = await confirm({
            title: 'Delete column',
            message: 'Delete this column? It must be empty first.',
            confirmText: 'Delete column',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/projects/statuses/${statusId}/`);
            await fetchProjectDetails();
            showToast('Column deleted', 'success');
        } catch (error) {
            showToast(error?.response?.data?.detail || 'Could not delete the column', 'error');
        }
    };

    const handleRenameStatus = async (status, name) => {
        const clean = (name || '').trim();
        if (!clean || clean === status.name) return;
        try {
            await api.patch(`/projects/statuses/${status.id}/`, { name: clean });
            await fetchProjectDetails();
            showToast('Column renamed', 'success');
        } catch (error) {
            const message = error?.response?.data?.name;
            showToast(Array.isArray(message) ? message[0] : (message || 'Could not rename the column'), 'error');
        }
    };

    const handleUpdateStatusField = async (status, patch) => {
        try {
            await api.patch(`/projects/statuses/${status.id}/`, patch);
            await fetchProjectDetails();
        } catch (error) {
            showToast('Could not update the column', 'error');
        }
    };

    const handleMoveStatus = async (status, direction) => {
        const list = [...(project.custom_statuses || [])];
        const index = list.findIndex(s => s.id === status.id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= list.length) return;
        try {
            await api.patch(`/projects/statuses/${list[index].id}/`, { order: target });
            await api.patch(`/projects/statuses/${list[target].id}/`, { order: index });
            await fetchProjectDetails();
        } catch (error) {
            showToast('Could not move the column', 'error');
        }
    };

    const handleSeedDefaultStatuses = async () => {
        try {
            await api.post('/projects/statuses/from-defaults/', { project: id });
            await fetchProjectDetails();
            showToast('Columns are editable now', 'success');
        } catch (error) {
            showToast(error?.response?.data?.error || 'Could not make the columns editable', 'error');
        }
    };

    // Drag and Drop Handlers
    const onDragStart = (e, taskId) => {
        setDraggedTaskId(taskId);
        e.dataTransfer.setData('taskId', taskId);
        e.dataTransfer.effectAllowed = 'move';
    };

    const onDragOver = (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    };

    const onDrop = async (e, targetStatus) => {
        e.preventDefault();
        const taskId = e.dataTransfer.getData('taskId') || draggedTaskId;
        if (!taskId) return;

        try {
            await handleMoveCard(parseInt(taskId), targetStatus);
            setDraggedTaskId(null);
        } catch (error) { console.error('Drop failed', error); }
    };

    if (!project) return <div className="h-screen w-full flex items-center justify-center bg-[#FBFBFC]"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#3B54D6]"></div></div>;

    const columns = project.custom_statuses?.length > 0
        ? project.custom_statuses.map(s => ({ id: s.name, title: s.name, color: s.color, isCustom: true }))
        : [
            { id: 'TODO', title: 'To Do', color: '#E3E6EB' },
            { id: 'IN_PROGRESS', title: 'In Progress', color: '#EAEDFB' },
            { id: 'REVIEW', title: 'Ready for Review', color: '#F0EDFB' },
            { id: 'DONE', title: 'Done', color: '#E6F4EC' }
        ];

    const rootTasks = Array.isArray(tasks) ? tasks.filter(t => !t.parent_task || t.parent_task === null || t.parent_task === undefined) : [];

    // Grouping for Swimlanes
    const filteredProjectTasks = (Array.isArray(tasks) ? tasks : []).filter(t => {
        const q = projectSearchQuery.trim().toLowerCase();
        const matchQ = !q || t.title?.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q) || t.key?.toLowerCase().includes(q);
        const matchPrio = filterPriority === 'ALL' || t.priority === filterPriority;
        const matchAssignee = filterAssignee === 'ALL' || (filterAssignee === 'UNASSIGNED' ? !t.assigned_to : String(t.assigned_to) === String(filterAssignee));
        const matchType = filterType === 'ALL' || (t.issue_type || 'TASK') === filterType;
        return matchQ && matchPrio && matchAssignee && matchType;
    });

    const swimlanes = () => {
        if (groupBy === 'assignee') {
            const groups = { 'Unassigned': [] };
            allUsers.forEach(u => groups[u.username] = []);
            filteredProjectTasks.forEach(t => {
                const key = t.assigned_to_details?.username || 'Unassigned';
                if (!groups[key]) groups[key] = [];
                groups[key].push(t);
            });
            return Object.entries(groups).filter(([_, items]) => items.length > 0 || _ !== 'Unassigned');
        }
        if (groupBy === 'priority') {
            const groups = { 'CRITICAL': [], 'HIGH': [], 'MEDIUM': [], 'LOW': [] };
            filteredProjectTasks.forEach(t => {
                const key = t.priority || 'MEDIUM';
                groups[key].push(t);
            });
            return Object.entries(groups);
        }
        if (groupBy === 'sprint') {
            const groups = { 'Backlog': [] };
            sprints.forEach(s => groups[s.name] = []);
            filteredProjectTasks.forEach(t => {
                const key = t.sprint_details?.name || 'Backlog';
                if (!groups[key]) groups[key] = [];
                groups[key].push(t);
            });
            return Object.entries(groups).filter(([_, items]) => items.length > 0 || _ !== 'Backlog');
        }
        return [['All Tasks', filteredProjectTasks]];
    };

    const getPriorityColor = (p) => {
        switch (p) {
            case 'CRITICAL': return '#C24734';
            case 'HIGH': return '#C24734';
            case 'MEDIUM': return '#D08A2C';
            default: return '#3B54D6';
        }
    };

    const formatTime = (seconds) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    };

    const getIssueTypeIcon = (type) => {
        switch (type) {
            case 'EPIC': return <div className="w-3.5 h-3.5 bg-[#6B5285] rounded-[2px] flex items-center justify-center text-white"><Layers size={10} /></div>;
            case 'STORY': return <div className="w-3.5 h-3.5 bg-[#2F9E63] rounded-[2px] flex items-center justify-center text-white"><CheckSquare size={10} /></div>;
            case 'BUG': return <div className="w-3.5 h-3.5 bg-[#CF4E42] rounded-[2px] flex items-center justify-center text-white"><AlertCircle size={10} /></div>;
            case 'FEATURE': return <div className="w-3.5 h-3.5 bg-[#00A3BF] rounded-[2px] flex items-center justify-center text-white"><Star size={10} /></div>;
            default: return <div className="w-3.5 h-3.5 bg-[#7186E8] rounded-[2px] flex items-center justify-center text-white"><Check size={10} /></div>;
        }
    };

    if (!project) {
        return (
            <div className="h-screen flex items-center justify-center bg-[#FBFBFC]">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-12 h-12 border-4 border-[#3B54D6] border-t-transparent rounded-full animate-spin"></div>
                    <p className="text-[#697180] font-bold animate-pulse">Loading board details...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="h-screen flex flex-col bg-white font-sans text-[#1B1F27] overflow-hidden">
            {/* Jira Style Header */}
            <header className="px-4 md:px-6 pt-3 flex flex-col shrink-0 border-b border-[#E3E6EB] bg-white" style={{ borderTop: `3px solid ${project?.background_color || '#3B54D6'}` }}>
                <div className="flex items-center gap-1.5 text-[12px] text-[#9AA2B1] mb-2">
                    <span className="hover:text-[#3B54D6] cursor-pointer" onClick={() => navigate('/projects')}>Projects</span>
                    <ChevronDown size={14} className="rotate-[-90deg]" />
                    <span className="text-[#1B1F27] font-medium">{project.name}</span>
                    <ChevronDown size={14} className="rotate-[-90deg]" />
                    <span className="text-[#1B1F27] font-bold capitalize">{viewMode}</span>
                </div>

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
                            </div>
                            <p className="text-[11px] text-[#9AA2B1]">Software project</p>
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
                                        <span className="text-[10px] font-medium text-[#9AA2B1] leading-none mb-1">{col.title}</span>
                                        <span className={`text-[13px] font-semibold tabular leading-none ${count > 0 ? 'text-[#1B1F27]' : 'text-[#C9CFD9]'}`}>{count}</span>
                                    </div>
                                );
                            })}
                            <div className="flex flex-col items-start pl-4 border-l border-[#E3E6EB] whitespace-nowrap">
                                <span className="text-[10px] font-medium text-[#9AA2B1] leading-none mb-1">Total</span>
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
                                        <button onClick={openSettings} className="w-full text-left px-4 py-2 text-sm text-[#1B1F27] hover:bg-[#F6F7F9]">Board settings</button>
                                        <button onClick={changeBackground} className="w-full text-left px-4 py-2 text-sm text-[#1B1F27] hover:bg-[#F6F7F9]">Customize background</button>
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
                        <button onClick={() => setViewMode('calendar')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'calendar' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Calendar
                        </button>
                        <button onClick={() => setViewMode('timeline')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'timeline' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Timeline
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

                    <button onClick={openSettings} className="px-2.5 h-9 flex items-center border-b-2 border-transparent text-[13px] font-medium text-[#697180] hover:text-[#1B1F27] shrink-0">
                        Settings
                    </button>
                </nav>
            </header>

            {/* AI Executive Project Summary Banner (US-005) */}
            {projectExecutiveSummary && (
                <div className="mx-4 md:mx-6 my-3 p-4 bg-white rounded border border-[#E3E6EB] flex items-start justify-between gap-4 shrink-0">
                    <div className="flex items-start gap-3">
                        <Sparkles size={15} className="text-[#9AA2B1] shrink-0 mt-0.5" />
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
                            className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white rounded text-xs font-bold transition flex items-center gap-1"
                            title="Copy to Clipboard"
                        >
                            <Copy size={12} /> Copy
                        </button>
                        <button
                            onClick={() => setProjectExecutiveSummary(null)}
                            className="p-1 hover:bg-white/10 rounded text-purple-200"
                        >
                            <X size={16} />
                        </button>
                    </div>
                </div>
            )}

            <main className="flex-1 overflow-auto bg-[#F6F7F9] flex flex-col">
                {viewMode === 'board' && (
                    <div className="px-4 md:px-6 h-11 bg-white border-b border-[#E3E6EB] flex flex-wrap items-center justify-between gap-3 shrink-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-[#9AA2B1] mr-1">Group</span>
                            {['none', 'assignee', 'priority', 'sprint'].map(mode => (
                                <button
                                    key={mode}
                                    onClick={() => setGroupBy(mode)}
                                    className="chip capitalize"
                                    data-active={groupBy === mode}
                                >
                                    {mode === 'none' ? 'Status' : mode}
                                </button>
                            ))}
                            <div className="relative ml-1">
                                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9AA2B1]" />
                                <input
                                    type="text"
                                    value={projectSearchQuery}
                                    onChange={(e) => setProjectSearchQuery(e.target.value)}
                                    placeholder="Search tasks"
                                    className="h-6 pl-7 pr-2 w-40 text-[12px] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6] placeholder:text-[#9AA2B1]"
                                />
                            </div>
                            <select
                                value={filterPriority}
                                onChange={(e) => setFilterPriority(e.target.value)}
                                className="h-6 pl-1.5 pr-5 text-[12px] text-[#4B5563] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6]"
                            >
                                <option value="ALL">All Priorities</option>
                                <option value="CRITICAL">Critical</option>
                                <option value="HIGH">High</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="LOW">Low</option>
                            </select>
                            <select
                                value={filterType}
                                onChange={(e) => setFilterType(e.target.value)}
                                className="h-6 pl-1.5 pr-5 text-[12px] text-[#4B5563] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6]"
                            >
                                <option value="ALL">All Types</option>
                                <option value="EPIC">Epic</option>
                                <option value="STORY">Story</option>
                                <option value="TASK">Task</option>
                                <option value="BUG">Bug</option>
                            </select>
                            <select
                                value={filterAssignee}
                                onChange={(e) => setFilterAssignee(e.target.value)}
                                className="h-6 pl-1.5 pr-5 text-[12px] text-[#4B5563] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6]"
                            >
                                <option value="ALL">All Assignees</option>
                                <option value="UNASSIGNED">Unassigned</option>
                                {allUsers.map(u => (
                                    <option key={u.id} value={u.id}>{u.username}</option>
                                ))}
                            </select>
                            <button
                                onClick={openSettings}
                                className="h-6 px-2 ml-1 text-[12px] font-semibold text-[#4B5563] border border-[#E3E6EB] rounded bg-white hover:border-[#3B54D6] hover:text-[#3B54D6] flex items-center gap-1"
                                title="Add, rename or reorder board columns"
                            >
                                <Plus size={12} />
                                <span>Columns</span>
                            </button>
                        </div>
                        <div className="flex items-center gap-4">
                            <span className="text-[11.5px] text-[#9AA2B1] tabular">{filteredProjectTasks.length} of {tasks.length} shown</span>
                        </div>
                    </div>
                )}

                {viewMode === 'board' && (
                    <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-6 custom-scrollbar">
                        {swimlanes().map(([groupName, groupTasks]) => (
                            <div key={groupName} className="space-y-4">
                                {groupBy !== 'none' && (
                                    <div className="flex items-center gap-2 pb-2 border-b border-[#E3E6EB]">
                                        <ChevronDown size={13} className="text-[#9AA2B1]" />
                                        <h2 className="text-[12px] font-semibold text-[#4B5563]">{groupName}</h2>
                                        <span className="text-[11px] text-[#9AA2B1] tabular">{groupTasks.length}</span>
                                    </div>
                                )}
                                <div className="flex gap-3 overflow-x-auto pb-2 custom-scrollbar">
                                    {columns.map((col) => (
                                        <div
                                            key={col.id}
                                            onDragOver={onDragOver}
                                            onDrop={(e) => onDrop(e, col.id)}
                                            className="flex flex-col w-[276px] md:w-[296px] shrink-0 min-h-[180px] group/col rounded-lg bg-[#F2F3F6] border border-[#E3E6EB]"
                                        >
                                            {/* List Header (Only if no swimlanes or top row) */}
                                            <div className="px-3 h-10 flex items-center justify-between group shrink-0">
                                                <div className="flex items-center gap-2">
                                                    <h3 className="text-[11.5px] font-semibold text-[#4B5563] uppercase tracking-[0.04em]">
                                                        {col.title}
                                                    </h3>
                                                    <span className="bg-white border border-[#E3E6EB] text-[#697180] text-[10px] font-semibold px-1.5 h-[17px] rounded tabular flex items-center">
                                                        {groupTasks.filter(t => t.status === col.id).length}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Cards Container */}
                                            <div className="flex-1 px-2 pb-2 space-y-1.5 min-h-[100px]">
                                                {/* Inline Quick Add */}
                                                <div className="mb-2">
                                                    {isAddingCard.columnId === col.id ? (
                                                        <div className="bg-white p-2 rounded shadow-sm border border-[#3B54D6] animate-in fade-in slide-in-from-top-1">
                                                            <textarea
                                                                autoFocus
                                                                className="w-full p-2 text-sm border-none outline-none resize-none min-h-[60px]"
                                                                placeholder="Enter a title for this card..."
                                                                value={isAddingCard.title}
                                                                onChange={(e) => setIsAddingCard({ ...isAddingCard, title: e.target.value })}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter' && !e.shiftKey) {
                                                                        e.preventDefault();
                                                                        handleQuickAddCard(col.id);
                                                                    }
                                                                    if (e.key === 'Escape') setIsAddingCard({ columnId: null, title: '' });
                                                                }}
                                                            />
                                                            <div className="flex items-center gap-2 mt-2">
                                                                <button
                                                                    onClick={() => handleQuickAddCard(col.id)}
                                                                    className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-bold hover:bg-[#2E42B4]"
                                                                >
                                                                    Add card
                                                                </button>
                                                                <button
                                                                    onClick={() => setIsAddingCard({ columnId: null, title: '' })}
                                                                    className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#697180]"
                                                                >
                                                                    <X size={16} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            onClick={() => setIsAddingCard({ columnId: col.id, title: '' })}
                                                            className="w-full flex items-center gap-1.5 h-7 px-2 rounded text-[12px] text-[#697180] hover:bg-white hover:text-[#1B1F27] transition-colors"
                                                        >
                                                            <Plus size={13} />
                                                            <span>Add a card</span>
                                                        </button>
                                                    )}
                                                </div>

                                                {groupTasks.filter(t => t.status === col.id).map((task) => (
                                                    <div
                                                        key={task.id}
                                                        draggable
                                                        onDragStart={(e) => onDragStart(e, task.id)}
                                                        onClick={(e) => {
                                                            if (isBulkMode) {
                                                                e.stopPropagation();
                                                                const newSelected = selectedTaskIds.includes(task.id)
                                                                    ? selectedTaskIds.filter(id => id !== task.id)
                                                                    : [...selectedTaskIds, task.id];
                                                                setSelectedTaskIds(newSelected);
                                                                if (newSelected.length === 0) setIsBulkMode(false);
                                                            } else {
                                                                setSelectedTask(task);
                                                            }
                                                        }}
                                                        className={`bg-white rounded-md border shadow-[0_1px_2px_rgba(20,24,29,0.04)] ${selectedTaskIds.includes(task.id) ? 'border-[#3B54D6]' : 'border-[#E3E6EB]'} hover:border-[#C9CFD9] transition-colors cursor-grab active:cursor-grabbing p-2.5 group relative`}
                                                    >
                                                        {/* Bulk Selection Checkbox */}
                                                        <div
                                                            className={`absolute top-2 right-2 z-10 ${selectedTaskIds.includes(task.id) || isBulkMode ? 'block' : 'hidden group-hover:block'}`}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setIsBulkMode(true);
                                                                const newSelected = selectedTaskIds.includes(task.id)
                                                                    ? selectedTaskIds.filter(id => id !== task.id)
                                                                    : [...selectedTaskIds, task.id];
                                                                setSelectedTaskIds(newSelected);
                                                                if (newSelected.length === 0) setIsBulkMode(false);
                                                            }}
                                                        >
                                                            <div className={`w-4 h-4 rounded border ${selectedTaskIds.includes(task.id) ? 'bg-[#3B54D6] border-[#3B54D6]' : 'bg-white border-[#E3E6EB]'} flex items-center justify-center text-white transition-colors`}>
                                                                {selectedTaskIds.includes(task.id) && <Check size={10} />}
                                                            </div>
                                                        </div>

                                                        <div className="flex flex-col gap-2">
                                                            {/* Tag chips (up to 3, then +N more) */}
                                                            {(() => {
                                                                const cardTags = (task.tags_details && task.tags_details.length > 0)
                                                                    ? task.tags_details
                                                                    : (task.tags || []).map(t => typeof t === 'object' ? t : availableTags.find(at => at.id === t)).filter(Boolean);

                                                                if (!cardTags || cardTags.length === 0) return null;

                                                                return (
                                                                    <div className="flex flex-wrap gap-1 items-center">
                                                                        {cardTags.slice(0, 3).map(tag => (
                                                                            <span
                                                                                key={tag.id}
                                                                                className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white tracking-tight shadow-xs"
                                                                                style={{ backgroundColor: tag.color || '#3B54D6' }}
                                                                            >
                                                                                {tag.name}
                                                                            </span>
                                                                        ))}
                                                                        {cardTags.length > 3 && (
                                                                            <span className="text-[10px] font-bold text-[#697180] bg-[#EEF0F4] px-1.5 py-0.5 rounded-full">
                                                                                +{cardTags.length - 3} more
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()}

                                                            <p className="text-sm text-[#1B1F27] leading-snug">{task.title}</p>

                                                            <div className="flex items-center justify-between mt-1">
                                                                <div className="flex items-center gap-2">
                                                                    {getIssueTypeIcon(task.issue_type)}
                                                                    <span className="text-[10px] font-bold text-[#697180]">
                                                                        {project.key || 'TASK'}-{task.id}
                                                                    </span>
                                                                    {task.source_ticket_number && (
                                                                        <span
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                navigate(`/tickets/${task.source_ticket_id}`);
                                                                            }}
                                                                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300 transition cursor-pointer"
                                                                            title={`Originated from Support Ticket #${task.source_ticket_number}`}
                                                                        >
                                                                            🎫 {task.source_ticket_number}
                                                                        </span>
                                                                    )}
                                                                    {task.story_points > 0 && (
                                                                        <span className="ml-1 bg-[#E3E6EB] text-[#4B5563] text-[10px] font-bold px-1.5 py-0.5 rounded-full" title="Story Points">
                                                                            {task.story_points}
                                                                        </span>
                                                                    )}
                                                                    {task.estimated_hours > 0 && (
                                                                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200" title="Estimated Hours">
                                                                            <Clock size={10} /> {task.estimated_hours}h
                                                                        </span>
                                                                    )}
                                                                    {task.checklist_items?.length > 0 && (
                                                                        <span
                                                                            className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                                                                task.checklist_items.every(i => i.is_completed)
                                                                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                                                                    : 'bg-[#E3E6EB] text-[#4B5563]'
                                                                            }`}
                                                                            title="Checklist items completed"
                                                                        >
                                                                            <CheckSquare size={10} />
                                                                            {task.checklist_items.filter(i => i.is_completed).length}/{task.checklist_items.length}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    {task.comment_count > 0 && (
                                                                        <div className="flex items-center gap-1 text-[10px] text-[#697180]">
                                                                            <MessageSquare size={12} />
                                                                            {task.comment_count}
                                                                        </div>
                                                                    )}
                                                                    {/* Stacked avatar circles for all assignees (up to 3, then +N) */}
                                                                    {(() => {
                                                                        const cardAssignees = (task.assignees_details && task.assignees_details.length > 0)
                                                                            ? task.assignees_details
                                                                            : (task.assigned_to_details ? [task.assigned_to_details] : []);

                                                                        if (cardAssignees.length === 0) {
                                                                            return (
                                                                                <div className="w-6 h-6 rounded-full bg-[#EEF0F4] text-[#697180] flex items-center justify-center" title="Unassigned">
                                                                                    <Users size={12} />
                                                                                </div>
                                                                            );
                                                                        }

                                                                        return (
                                                                            <div className="flex -space-x-1.5 items-center">
                                                                                {cardAssignees.slice(0, 3).map((assignee, idx) => (
                                                                                    <div
                                                                                        key={assignee.id || idx}
                                                                                        className="w-6 h-6 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[9px] font-bold ring-2 ring-white shadow-xs"
                                                                                        title={assignee.username}
                                                                                    >
                                                                                        {assignee.username?.[0]?.toUpperCase() || '?'}
                                                                                    </div>
                                                                                ))}
                                                                                {cardAssignees.length > 3 && (
                                                                                    <div
                                                                                        className="w-6 h-6 rounded-full bg-[#EEF0F4] text-[#4B5563] flex items-center justify-center text-[9px] font-bold ring-2 ring-white shadow-xs"
                                                                                        title={`${cardAssignees.length - 3} more assignees`}
                                                                                    >
                                                                                        +{cardAssignees.length - 3}
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        );
                                                                    })()}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}

                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {viewMode === 'list' && (
                    <div className="flex-1 flex flex-col p-6 overflow-hidden">
                        <div className="border border-[#E3E6EB] rounded-sm overflow-hidden flex flex-col bg-white">
                            <div className="bg-[#FBFBFC] border-b border-[#E3E6EB] flex items-center justify-between h-10 px-4">
                                <h3 className="text-xs font-bold text-[#697180] uppercase tracking-wider">Project Backlog</h3>
                                <button
                                    onClick={() => setShowSprintModal(true)}
                                    className="px-2 py-1 hover:bg-[#EEF0F4] rounded text-[11px] font-bold text-[#3B54D6] flex items-center gap-1.5 transition-colors"
                                >
                                    <Plus size={14} /> Create sprint
                                </button>
                            </div>

                            {/* Sprints List */}
                            <div className="flex-1 overflow-y-auto custom-scrollbar">
                                {sprints.filter(s => s.status !== 'COMPLETED').map(sprint => (
                                    <div key={sprint.id} className="border-b border-[#E3E6EB] bg-white group/sprint">
                                        <div className="bg-[#F6F7F9] px-4 py-2 flex items-center justify-between sticky top-0 z-20">
                                            <div className="flex items-center gap-3">
                                                <ChevronRight size={14} className="text-[#697180] group-hover/sprint:text-[#3B54D6]" />
                                                <span className="text-xs font-bold text-[#1B1F27]">{sprint.name}</span>
                                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${sprint.status === 'ACTIVE' ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EEF0F4] text-[#4B5563]'}`}>
                                                    {sprint.status}
                                                </span>
                                                <span className="text-[10px] text-[#697180]">{tasks.filter(t => t.sprint === sprint.id).length} issues</span>
                                                <span className="text-[10px] font-bold text-[#3B54D6] bg-[#EAEDFB] px-1.5 py-0.5 rounded">
                                                    {tasks.filter(t => t.sprint === sprint.id).reduce((sum, t) => sum + (t.story_points || 0), 0)} pts
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-4">
                                                <span className="text-[10px] text-[#697180] font-medium">{new Date(sprint.start_date).toLocaleDateString()} - {new Date(sprint.end_date).toLocaleDateString()}</span>
                                                {sprint.status === 'PLANNED' && (
                                                    <button onClick={async () => {
                                                        await api.post(`/projects/sprints/${sprint.id}/start_sprint/`);
                                                        fetchProjectDetails();
                                                    }} className="px-3 py-1 bg-[#3B54D6] text-white text-[10px] font-bold rounded hover:bg-[#2E42B4] transition-colors">
                                                        Start sprint
                                                    </button>
                                                )}
                                                {sprint.status === 'ACTIVE' && (
                                                    <button onClick={async () => {
                                                        const nextPlanned = sprints.find(s => s.status === 'PLANNED' && s.id !== sprint.id);
                                                        const ok = await confirm({
                                                            title: 'Complete Sprint & Auto-Rollover',
                                                            message: nextPlanned
                                                                ? `Complete "${sprint.name}" and automatically roll over unfinished tasks to "${nextPlanned.name}"?`
                                                                : `Complete "${sprint.name}" and move unfinished tasks back to the Backlog?`,
                                                            confirmText: 'Complete Sprint',
                                                            isDanger: false,
                                                        });
                                                        if (ok) {
                                                            const res = await api.post(`/projects/sprints/${sprint.id}/complete_sprint/`, {
                                                                rollover_to: nextPlanned ? 'next_sprint' : 'backlog'
                                                            });
                                                            showToast(
                                                                `Sprint completed! ${res.data.rolled_over_count} unfinished task(s) moved to ${res.data.target_sprint_name}.`,
                                                                'success'
                                                            );
                                                            fetchProjectDetails();
                                                        }
                                                    }} className="px-3 py-1 bg-[#F6F7F9] border border-[#E3E6EB] text-[#1B1F27] text-[10px] font-bold rounded hover:bg-[#EEF0F4]">
                                                        Complete sprint
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                        <div className="divide-y divide-[#F6F7F9]">
                                            {tasks.filter(t => t.sprint === sprint.id).map(task => (
                                                <div key={task.id} onClick={() => setSelectedTask(task)} className="px-10 py-2 flex items-center justify-between hover:bg-[#FBFBFC] cursor-pointer group/item">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        {getIssueTypeIcon(task.issue_type)}
                                                        <span className={`text-xs truncate group-hover/item:text-[#3B54D6] transition-colors ${task.status === 'DONE' ? 'line-through text-[#697180]' : 'text-[#1B1F27]'}`}>{task.title}</span>
                                                    </div>
                                                    <div className="flex items-center gap-3 shrink-0" onClick={e => e.stopPropagation()}>
                                                        <select
                                                            value={task.story_points || 0}
                                                            onChange={e => handleUpdateTask(task.id, { story_points: Number(e.target.value) })}
                                                            className="text-[10px] font-bold bg-[#F6F7F9] border border-[#E3E6EB] rounded px-1.5 py-0.5 text-[#1B1F27] outline-none"
                                                            title="Story Points"
                                                        >
                                                            {[0, 1, 2, 3, 5, 8, 13, 21].map(pts => (
                                                                <option key={pts} value={pts}>{pts} pts</option>
                                                            ))}
                                                        </select>
                                                        <select
                                                            value={task.sprint || ''}
                                                            onChange={e => handleUpdateTask(task.id, { sprint: e.target.value ? Number(e.target.value) : null })}
                                                            className="text-[10px] font-medium bg-white border border-[#E3E6EB] rounded px-1.5 py-0.5 text-[#4B5563] outline-none"
                                                            title="Move to Sprint / Backlog"
                                                        >
                                                            <option value="">Backlog</option>
                                                            {sprints.filter(s => s.status !== 'COMPLETED').map(s => (
                                                                <option key={s.id} value={s.id}>{s.name}</option>
                                                            ))}
                                                        </select>
                                                        <div className={`w-5 h-5 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[9px] font-bold`}>
                                                            {task.assigned_to_details?.username?.[0].toUpperCase() || '?'}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                            {tasks.filter(t => t.sprint === sprint.id).length === 0 && (
                                                <div className="px-10 py-4 text-xs text-[#697180] italic">Drag items here or edit issues to plan this sprint.</div>
                                            )}
                                        </div>
                                    </div>
                                ))}

                                {/* Backlog (No Sprint) */}
                                <div className="bg-white">
                                    <div className="bg-[#EEF0F4] px-4 py-2 flex items-center justify-between sticky top-0 z-20">
                                        <div className="flex items-center gap-3">
                                            <ChevronDown size={14} className="text-[#697180]" />
                                            <span className="text-xs font-bold text-[#1B1F27]">Backlog</span>
                                            <span className="text-[10px] text-[#697180]">{tasks.filter(t => !t.sprint).length} issues</span>
                                            <span className="text-[10px] font-bold text-[#4B5563] bg-white px-1.5 py-0.5 rounded">
                                                {tasks.filter(t => !t.sprint).reduce((sum, t) => sum + (t.story_points || 0), 0)} pts
                                            </span>
                                        </div>
                                    </div>
                                    <div className="divide-y divide-[#F6F7F9]">
                                        {tasks.filter(t => !t.sprint).map(task => (
                                            <div key={task.id} onClick={() => setSelectedTask(task)} className="px-10 py-2 flex items-center justify-between hover:bg-[#FBFBFC] cursor-pointer group/item">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    {getIssueTypeIcon(task.issue_type)}
                                                    <span className="text-xs text-[#1B1F27] truncate group-hover/item:text-[#3B54D6] transition-colors">{task.title}</span>
                                                </div>
                                                <div className="flex items-center gap-3 text-[10px] text-[#697180] font-bold shrink-0" onClick={e => e.stopPropagation()}>
                                                    <span className="uppercase">{task.priority}</span>
                                                    <select
                                                        value={task.story_points || 0}
                                                        onChange={e => handleUpdateTask(task.id, { story_points: Number(e.target.value) })}
                                                        className="text-[10px] font-bold bg-[#F6F7F9] border border-[#E3E6EB] rounded px-1.5 py-0.5 text-[#1B1F27] outline-none"
                                                        title="Story Points"
                                                    >
                                                        {[0, 1, 2, 3, 5, 8, 13, 21].map(pts => (
                                                            <option key={pts} value={pts}>{pts} pts</option>
                                                        ))}
                                                    </select>
                                                    <select
                                                        value={task.sprint || ''}
                                                        onChange={e => handleUpdateTask(task.id, { sprint: e.target.value ? Number(e.target.value) : null })}
                                                        className="text-[10px] font-medium bg-white border border-[#E3E6EB] rounded px-1.5 py-0.5 text-[#3B54D6] outline-none"
                                                        title="Assign to Sprint"
                                                    >
                                                        <option value="">Backlog</option>
                                                        {sprints.filter(s => s.status !== 'COMPLETED').map(s => (
                                                            <option key={s.id} value={s.id}>Move to {s.name}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {
                    viewMode === 'calendar' && (
                        <div className="flex-1 overflow-auto p-6 bg-white">
                            <CalendarView tasks={tasks} onTaskClick={setSelectedTask} />
                        </div>
                    )
                }

                {
                    viewMode === 'timeline' && (
                        <div className="flex-1 overflow-auto p-6 bg-white">
                            <GanttChart
                                tasks={tasks}
                                onTaskClick={setSelectedTask}
                                onUpdateTask={handleUpdateTask}
                            />
                        </div>
                    )
                }

                {viewMode === 'mindmap' && (
                    <div className="flex-1 overflow-auto p-8 bg-[#F6F7F9]">
                        <div className="max-w-5xl mx-auto">
                            <div className="flex flex-col items-center">
                                <div className="px-6 py-3 bg-[#3B54D6] text-white font-bold rounded-lg shadow-md mb-8">
                                    {project?.name || 'Project Mind Map'}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full">
                                    {['TODO', 'IN_PROGRESS', 'DONE'].map(statusKey => (
                                        <div key={statusKey} className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm">
                                            <div className="text-xs font-bold uppercase text-[#697180] mb-3 pb-2 border-b border-[#E3E6EB]">
                                                {statusKey.replace('_', ' ')} ({tasks.filter(t => t.status === statusKey).length})
                                            </div>
                                            <div className="space-y-2">
                                                {tasks.filter(t => t.status === statusKey).map(t => (
                                                    <div
                                                        key={t.id}
                                                        onClick={() => setSelectedTask(t)}
                                                        className="p-2.5 bg-[#FBFBFC] hover:bg-[#EAEDFB] border border-[#E3E6EB] rounded cursor-pointer text-xs font-medium text-[#1B1F27] transition"
                                                    >
                                                        {t.title}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {viewMode === 'whiteboard' && (
                    <div className="flex-1 p-4 bg-white">
                        <iframe
                            title="Project Whiteboard"
                            src="https://excalidraw.com/"
                            className="w-full h-[78vh] border border-[#E3E6EB] rounded-lg"
                        />
                    </div>
                )}

                {
                    viewMode === 'workload' && (
                        <div className="flex-1 p-8 overflow-y-auto">
                            <div className="max-w-4xl mx-auto space-y-8">
                                <div className="flex flex-wrap items-center justify-between gap-4">
                                    <h2 className="text-[20px] font-semibold text-[#1B1F27]">Resource Workload</h2>
                                    <div className="flex items-center gap-4">
                                        <button
                                            type="button"
                                            disabled={isBalancingWorkload}
                                            onClick={async () => {
                                                setIsBalancingWorkload(true);
                                                try {
                                                    const res = await api.post('/ai/balance-workload/', { project_id: id });
                                                    setWorkloadRecs(res.data);
                                                    showToast(res.data.summary || 'Workload analysis complete!', 'info');
                                                } catch (err) {
                                                    showToast('Failed to balance workload', 'error');
                                                } finally {
                                                    setIsBalancingWorkload(false);
                                                }
                                            }}
                                            className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                                        >
                                            <Sparkles size={13} /> {isBalancingWorkload ? 'Analyzing...' : 'AI Balance Workload'}
                                        </button>
                                        <div className="flex items-center gap-2">
                                            <div className="w-3 h-3 bg-[#2F9E63] rounded-full" />
                                            <span className="text-[10px] font-bold text-[#697180] uppercase">Capacity</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="w-3 h-3 bg-[#EEF0F4] rounded-full" />
                                            <span className="text-[10px] font-bold text-[#697180] uppercase">Available</span>
                                        </div>
                                    </div>
                                </div>
                                {workloadRecs && (
                                    <div className="bg-purple-50 border border-purple-200 rounded-lg p-5 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-sm font-bold text-purple-900 flex items-center gap-2">
                                                <Sparkles size={15} /> Predictive Reassignment Suggestions
                                            </h3>
                                            <button onClick={() => setWorkloadRecs(null)} className="text-xs text-purple-600 hover:underline">Dismiss</button>
                                        </div>
                                        <p className="text-xs text-purple-800">{workloadRecs.summary}</p>
                                        {workloadRecs.recommendations?.length > 0 && (
                                            <div className="space-y-2">
                                                {workloadRecs.recommendations.map((rec, rIdx) => (
                                                    <div key={rIdx} className="bg-white border border-purple-100 rounded p-3 flex items-center justify-between gap-3 text-xs">
                                                        <div>
                                                            <p className="font-bold text-[#1B1F27]">{rec.task_title}</p>
                                                            <p className="text-[#697180]">Move from <strong>{rec.from_username}</strong> → <strong>{rec.to_username}</strong> ({rec.reason})</p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                try {
                                                                    await api.patch(`/projects/tasks/${rec.task_id}/`, { assigned_to: rec.to_user_id });
                                                                    setWorkloadRecs(prev => ({
                                                                        ...prev,
                                                                        recommendations: prev.recommendations.filter((_, i) => i !== rIdx)
                                                                    }));
                                                                    showToast(`Reassigned to ${rec.to_username}`, 'success');
                                                                    fetchProjectDetails();
                                                                    fetchReportData();
                                                                } catch (err) {
                                                                    showToast('Reassignment failed', 'error');
                                                                }
                                                            }}
                                                            className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded font-bold shrink-0"
                                                        >
                                                            Apply
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                                {isLoadingReports ? (
                                    <div className="flex items-center justify-center py-20">
                                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#3B54D6]"></div>
                                    </div>
                                ) : (
                                    <div className="grid gap-6">
                                        {reportData.workload.map(u => (
                                            <div key={u.assigned_to__id} className="bg-white border border-[#E3E6EB] rounded-lg p-6 shadow-sm hover:shadow-md transition-shadow">
                                                <div className="flex items-start justify-between mb-6">
                                                    <div className="flex items-center gap-4">
                                                        <div className="w-12 h-12 bg-[#3B54D6] text-white rounded-full flex items-center justify-center text-[15px] font-semibold shadow-sm">
                                                            {u.assigned_to__username[0].toUpperCase()}
                                                        </div>
                                                        <div>
                                                            <h3 className="font-bold text-[#1B1F27] text-lg">{u.assigned_to__username}</h3>
                                                            <div className="flex items-center gap-3 mt-1 text-xs text-[#697180]">
                                                                <span className="flex items-center gap-1"><Package size={12} /> {u.total_tasks} Tasks</span>
                                                                <span className="flex items-center gap-1"><Circle size={8} className="fill-amber-400 text-amber-400" /> {u.open_tasks} Open</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="text-right">
                                                        <p className="text-[22px] font-semibold text-[#1B1F27]">{u.total_points || 0}</p>
                                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest">Story Points</p>
                                                    </div>
                                                </div>
                                                <div className="space-y-4">
                                                    <div className="flex items-center justify-between text-xs font-bold text-[#697180] uppercase">
                                                        <span>Completion Ratio</span>
                                                        <span>{(((u.total_tasks - u.open_tasks) / u.total_tasks) * 100 || 0).toFixed(0)}%</span>
                                                    </div>
                                                    <div className="h-3 bg-[#EEF0F4] rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full bg-[#2F9E63] transition-all duration-1000 shadow-[inset_0_1px_1px_rgba(0,0,0,0.1)]"
                                                            style={{ width: `${u.total_tasks > 0 ? ((u.total_tasks - u.open_tasks) / u.total_tasks) * 100 : 0}%` }}
                                                        />
                                                    </div>
                                                    <div className="flex items-center justify-between pt-2">
                                                        <div className="flex gap-4">
                                                            <div className="flex flex-col">
                                                                <span className="text-[10px] text-[#697180] uppercase font-bold">Planned</span>
                                                                <span className="text-sm font-bold text-[#1B1F27]">{u.total_points || 0} pts</span>
                                                            </div>
                                                            <div className="flex flex-col">
                                                                <span className="text-[10px] text-[#697180] uppercase font-bold">Remaining</span>
                                                                <span className="text-sm font-bold text-[#C0442E]">{u.open_points || 0} pts</span>
                                                            </div>
                                                        </div>
                                                        <button
                                                            onClick={() => { setViewMode('board'); setGroupBy('assignee'); }}
                                                            className="text-xs font-bold text-[#3B54D6] hover:underline"
                                                        >
                                                            View tasks
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                        {reportData.workload.length === 0 && (
                                            <div className="text-center py-20 bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                                <Users size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                                <p className="text-[#697180]">No workload data available for this project.</p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )
                }

                {
                    viewMode === 'grid' && (
                        <div className="flex-1 p-6 overflow-y-auto">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                {(rootTasks.length > 0 ? rootTasks : tasks).length > 0 ? (rootTasks.length > 0 ? rootTasks : tasks).map(task => (
                                    <div key={task.id} onClick={() => setSelectedTask(task)} className="bg-white border border-[#E3E6EB] rounded-sm p-4 hover:shadow-md transition-shadow cursor-pointer">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-[10px] font-bold text-[#697180] uppercase tracking-wider">{project.key}-{task.id}</span>
                                            {getIssueTypeIcon(task.issue_type)}
                                        </div>
                                        {/* Tag chips in grid */}
                                        {(() => {
                                            const cardTags = (task.tags_details && task.tags_details.length > 0)
                                                ? task.tags_details
                                                : (task.tags || []).map(t => typeof t === 'object' ? t : availableTags.find(at => at.id === t)).filter(Boolean);
                                            if (!cardTags || cardTags.length === 0) return null;
                                            return (
                                                <div className="flex flex-wrap gap-1 items-center mb-2">
                                                    {cardTags.slice(0, 3).map(tag => (
                                                        <span
                                                            key={tag.id}
                                                            className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                                                            style={{ backgroundColor: tag.color || '#3B54D6' }}
                                                        >
                                                            {tag.name}
                                                        </span>
                                                    ))}
                                                    {cardTags.length > 3 && (
                                                        <span className="text-[10px] font-bold text-[#697180] bg-[#EEF0F4] px-1.5 py-0.5 rounded-full">
                                                            +{cardTags.length - 3}
                                                        </span>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        <h3 className="font-bold text-[#1B1F27] mb-4 min-h-[40px]">{task.title}</h3>
                                        <div className="flex items-center justify-between">
                                            <span className={`px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase ${task.status === 'DONE' ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EAEDFB] text-[#3B54D6]'}`}>
                                                {task.status}
                                            </span>
                                            {(() => {
                                                const cardAssignees = (task.assignees_details && task.assignees_details.length > 0)
                                                    ? task.assignees_details
                                                    : (task.assigned_to_details ? [task.assigned_to_details] : []);
                                                if (cardAssignees.length === 0) return null;
                                                return (
                                                    <div className="flex -space-x-1.5 items-center">
                                                        {cardAssignees.slice(0, 3).map((a, idx) => (
                                                            <div key={a.id || idx} className="w-6 h-6 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold ring-1 ring-white" title={a.username}>
                                                                {a.username?.[0]?.toUpperCase()}
                                                            </div>
                                                        ))}
                                                        {cardAssignees.length > 3 && (
                                                            <div className="w-6 h-6 rounded-full bg-[#EEF0F4] text-[#4B5563] flex items-center justify-center text-[9px] font-bold ring-1 ring-white">
                                                                +{cardAssignees.length - 3}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                )) : (
                                    <div className="col-span-full py-20 text-center bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                        <div className="w-16 h-16 bg-[#FBFBFC] rounded-full flex items-center justify-center mx-auto mb-4">
                                            <Layout size={32} className="text-[#E3E6EB]" />
                                        </div>
                                        <h3 className="text-[15px] font-semibold text-[#1B1F27] mb-2">No tasks found</h3>
                                        <p className="text-sm text-[#697180] mb-6 max-w-xs mx-auto">This project doesn't have any tasks in the grid yet. Start by creating a new issue.</p>
                                        <button
                                            onClick={() => setIsTaskModalOpen(true)}
                                            className="px-4 py-2 bg-[#3B54D6] text-white rounded text-sm font-bold hover:bg-[#2E42B4] transition-colors"
                                        >
                                            Create issue
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )
                }

                {
                    viewMode === 'table' && (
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
                    )
                }

                {
                    viewMode === 'roadmap' && (
                        <div className="flex-1 overflow-y-auto p-8 bg-[#F6F7F9]">
                            <div className="max-w-5xl mx-auto">
                                {/* Roadmap Header Summary */}
                                <div className="bg-white rounded-lg border border-[#E3E6EB] p-8 shadow-sm mb-8 flex flex-col md:flex-row md:items-center justify-between gap-8 relative overflow-hidden">
                                    <div className="absolute top-0 right-0 w-64 h-64 bg-[#3B54D6]/5 rounded-full -mr-32 -mt-32" />
                                    <div className="relative z-10">
                                        <h1 className="text-[20px] font-semibold text-[#1B1F27] mb-2">Project Roadmap</h1>
                                        <p className="text-sm text-[#697180] max-w-md">Strategic milestones and key project outputs. Track progress across all major deliverables and objectives.</p>
                                    </div>

                                    <div className="flex items-center gap-12 relative z-10">
                                        <div className="text-center">
                                            <div className="text-[22px] font-semibold text-[#3B54D6]">
                                                {project.milestones?.filter(m => m.is_completed).length || 0} / {project.milestones?.length || 0}
                                            </div>
                                            <div className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mt-1">Milestones</div>
                                        </div>
                                        <div className="text-center">
                                            <div className="text-[22px] font-semibold text-[#00875A]">
                                                {project.deliverables?.filter(d => d.is_completed).length || 0}
                                            </div>
                                            <div className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mt-1">Delivered</div>
                                        </div>
                                        <div className="w-32">
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-[10px] font-bold text-[#697180]">PROGRESS</span>
                                                <span className="text-[10px] font-bold text-[#1B1F27]">{(project.task_stats?.percentage || 0).toFixed(0)}%</span>
                                            </div>
                                            <div className="h-2 bg-[#EEF0F4] rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-[#3B54D6] transition-all duration-1000"
                                                    style={{ width: `${project.task_stats?.percentage || 0}%` }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                    {/* Left: Milestones Timeline */}
                                    <div className="lg:col-span-2 space-y-6">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest flex items-center gap-2">
                                                <Flag size={14} className="text-[#3B54D6]" /> Milestones
                                            </h3>
                                            <button onClick={() => setIsRoadmapModalOpen(true)} className="text-xs font-bold text-[#3B54D6] hover:underline flex items-center gap-1">
                                                <Plus size={14} /> New Milestone
                                            </button>
                                        </div>

                                        <div className="bg-white rounded-lg border border-[#E3E6EB] overflow-hidden">
                                            {project.milestones && project.milestones.length > 0 ? (
                                                <div className="divide-y divide-[#E3E6EB]">
                                                    {project.milestones.map((m) => {
                                                        const milestoneTasks = tasks.filter(t => t.milestone === m.id);
                                                        const completedTasks = milestoneTasks.filter(t => t.status === 'DONE').length;
                                                        const progress = milestoneTasks.length > 0 ? (completedTasks / milestoneTasks.length) * 100 : 0;

                                                        return (
                                                            <div key={m.id} className="p-6 hover:bg-[#FBFBFC] transition-colors group">
                                                                <div className="flex justify-between items-start mb-4">
                                                                    <div className="flex items-center gap-3">
                                                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${m.is_completed ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EAEDFB] text-[#3B54D6]'}`}>
                                                                            <Flag size={16} />
                                                                        </div>
                                                                        <div>
                                                                            <h4 className="font-bold text-[#1B1F27]">{m.name}</h4>
                                                                            <div className="flex items-center gap-2 mt-0.5">
                                                                                <CalendarIcon size={12} className="text-[#697180]" />
                                                                                <span className="text-[10px] font-bold text-[#697180] uppercase tracking-wider">
                                                                                    {new Date(m.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                                                                </span>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                    <div className="text-right">
                                                                        <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${m.is_completed ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EEF0F4] text-[#697180]'}`}>
                                                                            {m.is_completed ? 'Completed' : 'Planned'}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                                <p className="text-sm text-[#697180] mb-4">{m.description}</p>

                                                                <div className="space-y-1.5">
                                                                    <div className="flex justify-between text-[10px] font-bold text-[#697180]">
                                                                        <span>OBJECTIVE PROGRESS</span>
                                                                        <span>{Math.round(progress)}%</span>
                                                                    </div>
                                                                    <div className="h-1.5 bg-[#EEF0F4] rounded-full overflow-hidden">
                                                                        <div
                                                                            className={`h-full transition-all duration-700 ${progress === 100 ? 'bg-[#00875A]' : 'bg-[#3B54D6]'}`}
                                                                            style={{ width: `${progress}%` }}
                                                                        />
                                                                    </div>
                                                                    <div className="flex justify-between text-[10px] text-[#697180] pt-1">
                                                                        <span>{completedTasks} of {milestoneTasks.length} tasks completed</span>
                                                                        <button onClick={() => {
                                                                            // Future: Filter tasks list by this milestone
                                                                            setViewMode('list');
                                                                        }} className="text-[#3B54D6] hover:underline font-bold">View Tasks</button>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <div className="p-12 text-center">
                                                    <Flag size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                                    <p className="text-[#697180]">Setting milestones helps keep the project on track.</p>
                                                    <button onClick={() => setIsRoadmapModalOpen(true)} className="mt-4 px-4 py-2 bg-[#3B54D6] text-white rounded font-bold text-sm">Add First Milestone</button>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Right: Deliverables & Stats */}
                                    <div className="space-y-6">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest flex items-center gap-2">
                                                <Package size={14} className="text-[#3B54D6]" /> Deliverables
                                            </h3>
                                            <button onClick={() => setShowDeliverableModal(true)} className="text-xs font-bold text-[#3B54D6] hover:underline flex items-center gap-1">
                                                <Plus size={14} /> New deliverable
                                            </button>
                                        </div>

                                        <div className="space-y-3">
                                            {project.deliverables?.map((d) => (
                                                <div key={d.id} className="bg-white border border-[#E3E6EB] rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
                                                    <div className={`absolute left-0 top-0 bottom-0 w-1 ${d.is_completed ? 'bg-[#00875A]' : 'bg-[#D08A2C]'}`} />
                                                    <div className="flex justify-between items-start mb-2">
                                                        <h4 className="text-sm font-bold text-[#1B1F27]">{d.name}</h4>
                                                        <button
                                                            onClick={() => handleToggleDeliverable(d.id, d.is_completed)}
                                                            className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${d.is_completed ? 'bg-[#00875A] border-[#00875A] text-white' : 'border-[#E3E6EB] bg-white group-hover:border-[#3B54D6]'}`}
                                                        >
                                                            {d.is_completed && <Check size={12} />}
                                                        </button>
                                                    </div>
                                                    <p className="text-xs text-[#697180] mb-3 line-clamp-2">{d.description}</p>
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#697180] uppercase">
                                                            <Clock size={10} />
                                                            {d.due_date ? new Date(d.due_date).toLocaleDateString() : 'TBD'}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                            {(!project.deliverables || project.deliverables.length === 0) && (
                                                <div className="bg-[#EEF0F4]/30 border-2 border-dashed border-[#E3E6EB] rounded-lg p-8 text-center">
                                                    <p className="text-xs text-[#697180]">Define concrete deliverables to measure project success.</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )
                }

                {
                    viewMode === 'releases' && (
                        <div className="flex-1 p-8 overflow-y-auto">
                            <div className="max-w-4xl mx-auto space-y-6">
                                <div className="flex items-center justify-between">
                                    <h2 className="text-[20px] font-semibold text-[#1B1F27]">Releases</h2>
                                    <button
                                        onClick={() => setShowReleaseModal(true)}
                                        className="px-4 py-2 bg-[#3B54D6] text-white rounded font-bold text-sm flex items-center gap-2"
                                    >
                                        <Plus size={16} /> Create Release
                                    </button>
                                </div>

                                <div className="space-y-4">
                                    {releases.map(release => (
                                        <div key={release.id} className="bg-white border border-[#E3E6EB] rounded-lg p-6 shadow-sm flex items-center justify-between">
                                            <div className="flex items-center gap-4">
                                                <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${release.is_released ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#EAEDFB] text-[#3B54D6]'}`}>
                                                    <Package size={24} />
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-3">
                                                        <h3 className="font-bold text-[#1B1F27] text-lg">{release.name}</h3>
                                                        <span className="bg-[#EEF0F4] text-[#4B5563] text-[11px] font-bold px-2 py-0.5 rounded uppercase">{release.version}</span>
                                                    </div>
                                                    <p className="text-sm text-[#697180] mt-1">{release.description}</p>
                                                    <div className="flex items-center gap-4 mt-2">
                                                        <span className="text-xs text-[#697180] flex items-center gap-1.5 font-medium">
                                                            <CalendarIcon size={12} /> {new Date(release.release_date).toLocaleDateString()}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex flex-col items-end gap-3">
                                                <span className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase ${release.is_released ? 'bg-[#E6F4EC] text-[#1F6B4A]' : 'bg-[#D08A2C]/10 text-[#D08A2C]'}`}>
                                                    {release.is_released ? 'Released' : 'Unreleased'}
                                                </span>
                                                <button
                                                    onClick={() => handleToggleRelease(release.id, release.is_released)}
                                                    className={`px-4 py-1.5 rounded text-xs font-bold transition-colors ${release.is_released ? 'bg-[#EEF0F4] text-[#1B1F27] hover:bg-[#E3E6EB]' : 'bg-[#3B54D6] text-white hover:bg-[#2E42B4]'}`}
                                                >
                                                    {release.is_released ? 'Roll back' : 'Release now'}
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                    {releases.length === 0 && (
                                        <div className="text-center py-20 bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                            <Package size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                            <p className="text-[#697180]">No releases planned yet.</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )
                }

                {
                    viewMode === 'reports' && (
                        <div className="flex-1 p-8 overflow-y-auto">
                            <div className="max-w-5xl mx-auto space-y-8">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-[20px] font-semibold text-[#1B1F27]">Agile Reports</h2>
                                        <p className="text-sm text-[#697180] mt-1">Insights into team performance and project velocity.</p>
                                    </div>
                                    <div className="flex gap-3">
                                        <select
                                            value={selectedReportSprint || ''}
                                            onChange={(e) => setSelectedReportSprint(e.target.value)}
                                            className="px-3 py-2 border border-[#E3E6EB] rounded text-sm font-bold bg-white text-[#1B1F27] outline-none hover:border-[#3B54D6]"
                                        >
                                            <option value="">All Sprints</option>
                                            {sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                        </select>
                                        <select
                                            value={reportType}
                                            onChange={(e) => setReportType(e.target.value)}
                                            className="px-3 py-2 border border-[#E3E6EB] rounded text-sm font-bold bg-[#3B54D6] text-white outline-none"
                                        >
                                            <option value="BURNDOWN">Burndown Chart</option>
                                            <option value="VELOCITY">Velocity Report</option>
                                            <option value="BURNUP">Burnup Chart</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Total Velocity</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">
                                            {sprints.filter(s => s.status === 'COMPLETED').reduce((acc, s) => acc + (s.completed_points || 0), 0)}
                                        </p>
                                        <p className="text-xs text-[#00875A] font-medium mt-2">↑ 12% from last cycle</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Avg Story Points</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">
                                            {sprints.length > 0 ? (sprints.reduce((acc, s) => acc + (s.tasks?.reduce((tAcc, t) => tAcc + (t.story_points || 0), 0) || 0), 0) / sprints.length).toFixed(1) : 0}
                                        </p>
                                        <p className="text-xs text-[#697180] mt-2">Per Sprint</p>
                                    </div>
                                    <div
                                        className="bg-white border border-[#E3E6EB] p-6 rounded-lg hover:border-[#3B54D6] cursor-pointer transition-all active:scale-[0.98] group"
                                        onClick={() => setShowCapacityModal(true)}
                                    >
                                        <div className="flex items-center justify-between mb-1">
                                            <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest group-hover:text-[#3B54D6]">Total Capacity</p>
                                            <Edit2 size={12} className="text-[#EEF0F4] group-hover:text-[#3B54D6]" />
                                        </div>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">
                                            {capacities.reduce((acc, c) => acc + (c.capacity_hours || 0), 0) || (project.members_details?.length * 40)}h
                                        </p>
                                        <p className="text-xs text-[#697180] mt-2">Team Weekly (Manage)</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Team Availability</p>
                                        <p className="text-[22px] font-semibold text-[#3B54D6]">92%</p>
                                        <p className="text-xs text-[#00875A] font-medium mt-2">Stable (Last 30 days)</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Billable Time</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">
                                            {Math.round(timeEntries.filter(e => e.is_billable).reduce((acc, e) => acc + (e.duration_minutes || 0), 0) / 60)}h
                                        </p>
                                        <p className="text-xs text-[#00875A] font-medium mt-2">78% of total tracked</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">SLA Compliance</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">94.2%</p>
                                        <p className="text-xs text-[#00875A] font-medium mt-2">↑ 2.1% from target</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Task Cycle Time</p>
                                        <p className="text-[22px] font-semibold text-[#1B1F27]">4.2d</p>
                                        <p className="text-xs text-[#697180] mt-2">Avg duration in In Progress</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] p-6 rounded-lg transition-colors group">
                                        <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest mb-1 group-hover:text-[#3B54D6]">Resource Cost</p>
                                        <p className="text-[22px] font-semibold text-[#C0442E]">$12,450</p>
                                        <p className="text-xs text-[#697180] mt-2">Projected vs $15k Budget</p>
                                    </div>
                                </div>

                                {/* Interactive Charts */}
                                <div className="bg-white border border-[#E3E6EB] rounded-lg p-8 min-h-[500px] flex flex-col items-center shadow-sm">
                                    {reportType === 'BURNDOWN' && (
                                        <div className="w-full space-y-6 animate-in fade-in slide-in-from-bottom-2">
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <h3 className="font-bold text-[#1B1F27] text-lg">Sprint Burndown</h3>
                                                    <p className="text-xs text-[#697180]">{sprints.find(s => s.id == selectedReportSprint)?.name || 'Select a sprint to see data'}</p>
                                                </div>
                                                <div className="flex items-center gap-6 text-[10px] font-bold uppercase tracking-wider">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-3 h-0.5 bg-[#7186E8] rounded-full"></div>
                                                        <span className="text-[#697180]">Ideal Burn</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-3 h-0.5 bg-[#C0442E] rounded-full"></div>
                                                        <span className="text-[#697180]">Actual Burn</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="h-80 w-full relative bg-[#F6F7F9]/30 rounded-lg border border-[#E3E6EB]/50 p-4">
                                                {isLoadingReports ? (
                                                    <div className="absolute inset-0 flex items-center justify-center bg-white/50 z-10">
                                                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#3B54D6]"></div>
                                                    </div>
                                                ) : (
                                                    <div className="w-full h-full relative">
                                                        {/* Y-Axis Labels */}
                                                        <div className="absolute -left-10 inset-y-0 flex flex-col justify-between text-[10px] font-bold text-[#697180] py-1">
                                                            <span>{reportData.burndown.ideal?.[0]?.points || 0}</span>
                                                            <span>{Math.round((reportData.burndown.ideal?.[0]?.points || 0) / 2)}</span>
                                                            <span>0</span>
                                                        </div>

                                                        <svg className="w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
                                                            {/* Grid Lines */}
                                                            {[0, 25, 50, 75, 100].map(y => (
                                                                <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#EEF0F4" strokeWidth="0.5" strokeDasharray="2,2" />
                                                            ))}

                                                            {/* Ideal Line */}
                                                            {reportData.burndown.ideal?.length > 1 && (
                                                                <line
                                                                    x1="0" y1="0"
                                                                    x2="100" y2="100"
                                                                    stroke="#7186E8" strokeWidth="1" strokeDasharray="4,4"
                                                                    className="opacity-60"
                                                                />
                                                            )}

                                                            {/* Actual Line (Dynamic Path) */}
                                                            {reportData.burndown.actual?.length > 0 && (
                                                                <>
                                                                    <path
                                                                        d={`M ${reportData.burndown.actual.map((d, i) => {
                                                                            const daysCount = reportData.burndown.ideal?.length || 1;
                                                                            const x = (i / Math.max(daysCount - 1, 1)) * 100;
                                                                            const totalPoints = parseFloat(reportData.burndown.ideal?.[0]?.points) || 1;
                                                                            const points = parseFloat(d.points) || 0;
                                                                            const y = 100 - (points / totalPoints) * 100;
                                                                            return `${x},${y}`;
                                                                        }).join(' L ')}`}
                                                                        fill="none"
                                                                        stroke="#C0442E"
                                                                        strokeWidth="2"
                                                                        strokeLinecap="round"
                                                                        strokeLinejoin="round"
                                                                        vectorEffect="non-scaling-stroke"
                                                                        className="drop-shadow-sm"
                                                                    />
                                                                    {/* Data points */}
                                                                    {reportData.burndown.actual.map((d, i) => {
                                                                        const daysCount = reportData.burndown.ideal?.length || 1;
                                                                        const x = (i / Math.max(daysCount - 1, 1)) * 100;
                                                                        const totalPoints = reportData.burndown.ideal?.[0]?.points || 1;
                                                                        const y = 100 - (d.points / totalPoints) * 100;
                                                                        return (
                                                                            <circle
                                                                                key={i}
                                                                                cx={x} cy={y} r="1.5"
                                                                                fill="#C0442E"
                                                                                className="hover:r-2 transition-all cursor-pointer"
                                                                            />
                                                                        );
                                                                    })}
                                                                </>
                                                            )}
                                                        </svg>
                                                    </div>
                                                )}
                                            </div>
                                            <div className="bg-[#F0EDFB] p-4 rounded-lg border border-[#45328633]">
                                                <div className="flex gap-2">
                                                    <Info size={16} className="text-[#443B8E] shrink-0 mt-0.5" />
                                                    <p className="text-sm text-[#443B8E]">
                                                        <strong>Sprint Burndown:</strong> Shows how much work has been completed and how much work remains.
                                                        The red line represents actual work remaining, while the dashed blue line represents the ideal rate of completion.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {reportType === 'VELOCITY' && (
                                        <div className="w-full space-y-8 animate-in fade-in slide-in-from-bottom-2">
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <h3 className="font-bold text-[#1B1F27] text-lg">Team Velocity</h3>
                                                    <p className="text-xs text-[#697180]">Story points completed per sprint.</p>
                                                </div>
                                                <div className="px-4 py-2 bg-[#F6F7F9] rounded-lg border border-[#E3E6EB]">
                                                    <p className="text-[10px] font-bold text-[#697180] uppercase tracking-widest">Average Velocity</p>
                                                    <p className="text-[16px] font-semibold text-[#3B54D6]">
                                                        {reportData.velocity.length > 0 ? (reportData.velocity.reduce((acc, v) => acc + v.points, 0) / reportData.velocity.length).toFixed(1) : 0} pts
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="h-80 w-full flex items-end gap-6 px-10 pb-12 border-b border-[#E3E6EB] relative">
                                                {/* Y Axis Guide */}
                                                <div className="absolute left-0 inset-y-0 flex flex-col justify-between text-[10px] font-bold text-[#E3E6EB] py-12 pointer-events-none">
                                                    <div className="border-t border-[#E3E6EB] w-full" />
                                                    <div className="border-t border-[#E3E6EB] w-full" />
                                                    <div className="border-t border-[#E3E6EB] w-full" />
                                                </div>

                                                {reportData.velocity.map((d, i) => {
                                                    const maxPoints = Math.max(...reportData.velocity.map(v => v.points), 1);
                                                    const height = (d.points / maxPoints) * 100;
                                                    const isLowVelocity = d.points < (reportData.velocity.reduce((acc, v) => acc + v.points, 0) / reportData.velocity.length) * 0.7;

                                                    return (
                                                        <div key={i} className="flex-1 flex flex-col items-center gap-3 group relative h-full justify-end">
                                                            <div className="relative w-full flex flex-col items-center justify-end h-full">
                                                                <div
                                                                    className={`w-12 rounded-t-lg transition-all duration-700 delay-[${i * 100}ms] hover:brightness-110 shadow-sm ${isLowVelocity ? 'bg-amber-400' : 'bg-gradient-to-t from-[#2E42B4] to-[#3B54D6]'}`}
                                                                    style={{ height: `${height}%` }}
                                                                />
                                                                <div className="absolute -top-10 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-all bg-[#1B1F27] text-white text-[10px] px-2 py-1 rounded-md font-bold shadow-xl z-10 whitespace-nowrap scale-95 group-hover:scale-100">
                                                                    {d.points} Points
                                                                </div>
                                                            </div>
                                                            <div className="absolute -bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center">
                                                                <span className="text-[10px] font-bold text-[#1B1F27] whitespace-nowrap">{d.sprint}</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                                {reportData.velocity.length === 0 && (
                                                    <div className="w-full h-full flex flex-col items-center justify-center text-[#697180] gap-4">
                                                        <BarChart size={48} className="text-[#E3E6EB]" />
                                                        <p className="italic text-sm">Complete some sprints to see velocity data.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {reportType === 'BURNUP' && (
                                        <div className="w-full space-y-6 animate-in fade-in slide-in-from-bottom-2">
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <h3 className="font-bold text-[#1B1F27] text-lg">Sprint Burnup</h3>
                                                    <p className="text-xs text-[#697180]">Scope changes vs completion trend.</p>
                                                </div>
                                                <div className="flex items-center gap-6 text-[10px] font-bold uppercase tracking-wider">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-3 h-0.5 bg-[#7186E8] border border-dashed rounded-full"></div>
                                                        <span className="text-[#697180]">Total Scope</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-3 h-0.5 bg-[#00875A] rounded-full"></div>
                                                        <span className="text-[#697180]">Completed</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="h-80 w-full relative bg-[#F6F7F9]/30 rounded-lg border border-[#E3E6EB]/50 p-4">
                                                {reportData.burnup?.length > 0 ? (
                                                    <svg className="w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
                                                        {[0, 25, 50, 75, 100].map(y => (
                                                            <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#EEF0F4" strokeWidth="0.5" strokeDasharray="2,2" />
                                                        ))}

                                                        {/* Scope Line (Dynamic/Flat Goal) */}
                                                        <path
                                                            d={`M ${reportData.burnup.map((d, i) => {
                                                                const x = (i / Math.max(reportData.burnup.length - 1, 1)) * 100;
                                                                const maxScope = Math.max(...reportData.burnup.map(b => parseFloat(b.total_scope) || 0), 1);
                                                                const y = 100 - ((parseFloat(d.total_scope) || 0) / maxScope) * 100;
                                                                return `${x},${y}`;
                                                            }).join(' L ')}`}
                                                            fill="none"
                                                            stroke="#7186E8"
                                                            strokeWidth="1"
                                                            strokeDasharray="4,4"
                                                            className="opacity-50"
                                                        />

                                                        {/* Completed Line */}
                                                        <path
                                                            d={`M ${reportData.burnup.map((d, i) => {
                                                                const x = (i / Math.max(reportData.burnup.length - 1, 1)) * 100;
                                                                const maxScope = Math.max(...reportData.burnup.map(b => b.total_scope), 1);
                                                                const y = 100 - (d.completed / maxScope) * 100;
                                                                return `${x},${y}`;
                                                            }).join(' L ')}`}
                                                            fill="rgba(0, 135, 90, 0.05)"
                                                            stroke="#00875A"
                                                            strokeWidth="2.5"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            vectorEffect="non-scaling-stroke"
                                                            className="drop-shadow-sm"
                                                        />
                                                    </svg>
                                                ) : (
                                                    <div className="w-full h-full flex flex-col items-center justify-center text-[#697180] gap-2">
                                                        <TrendingUp size={48} className="text-[#E3E6EB]" />
                                                        <p className="italic text-sm">Not enough data for burnup trend.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                {/* Sprint Retrospectives */}
                                <div className="space-y-4 pt-8 border-t border-[#E3E6EB]">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-[15px] font-semibold text-[#1B1F27]">Sprint Retrospectives</h3>
                                        {sprints.some(s => s.status === 'COMPLETED') && (
                                            <button
                                                onClick={() => {
                                                    const lastSprint = sprints.filter(s => s.status === 'COMPLETED').sort((a, b) => new Date(b.end_date) - new Date(a.end_date))[0];
                                                    setActiveSprintForRetro(lastSprint);
                                                    setShowRetroModal(true);
                                                }}
                                                className="text-sm font-bold text-[#3B54D6] hover:underline flex items-center gap-1"
                                            >
                                                <Plus size={14} /> New Retrospective
                                            </button>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {retrospectives.map(retro => (
                                            <div key={retro.id} className="bg-white border border-[#E3E6EB] rounded-lg p-6 shadow-sm hover:border-[#3B54D6] transition-colors">
                                                <div className="flex items-center justify-between mb-4">
                                                    <h4 className="font-bold text-[#1B1F27]">{sprints.find(s => s.id === retro.sprint)?.name || 'Completed Sprint'}</h4>
                                                    <span className="text-[10px] font-bold text-[#00875A] bg-[#E6F4EC] px-2 py-0.5 rounded uppercase">ARCHIVED</span>
                                                </div>
                                                <div className="space-y-4">
                                                    <div>
                                                        <p className="text-[10px] font-bold text-[#697180] uppercase mb-1">Successes</p>
                                                        <p className="text-sm text-[#4B5563] italic leading-relaxed">"{retro.what_went_well}"</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-[10px] font-bold text-[#C0442E] uppercase mb-1">Action Items</p>
                                                        <p className="text-sm text-[#1B1F27] font-medium">• {retro.action_items}</p>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                        {retrospectives.length === 0 && (
                                            <div className="md:col-span-2 text-center py-12 bg-[#F6F7F9] rounded-lg border-2 border-dashed border-[#E3E6EB]">
                                                <p className="text-[#697180] text-sm">No retrospectives recorded yet. Complete a sprint to start learning.</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div >
                    )
                }

                {
                    viewMode === 'collaboration' && (
                        <div className="flex-1 flex overflow-hidden bg-white">
                            {/* Collaboration Sidebar */}
                            <div className="w-64 border-r border-[#E3E6EB] flex flex-col shrink-0 bg-[#FBFBFC]">
                                <div className="p-4 border-b border-[#E3E6EB]">
                                    <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest">Communication</h3>
                                </div>
                                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                                    <button
                                        onClick={() => setCollaborateMode('chat')}
                                        className={`w-full flex items-center gap-3 px-3 py-2 rounded text-sm font-medium transition-colors ${collaborateMode === 'chat' ? 'bg-[#F0EDFB] text-[#443B8E]' : 'text-[#4B5563] hover:bg-[#EEF0F4]'}`}
                                    >
                                        <MessageSquare size={16} /> Team Chat
                                    </button>
                                    <button
                                        onClick={() => setCollaborateMode('announcements')}
                                        className={`w-full flex items-center gap-3 px-3 py-2 rounded text-sm font-medium transition-colors ${collaborateMode === 'announcements' ? 'bg-[#F0EDFB] text-[#443B8E]' : 'text-[#4B5563] hover:bg-[#EEF0F4]'}`}
                                    >
                                        <Flag size={16} /> Announcements
                                    </button>
                                    <button
                                        onClick={() => setCollaborateMode('notifications')}
                                        className={`w-full flex items-center gap-3 px-3 py-2 rounded text-sm font-medium transition-colors ${collaborateMode === 'notifications' ? 'bg-[#F0EDFB] text-[#443B8E]' : 'text-[#4B5563] hover:bg-[#EEF0F4]'}`}
                                    >
                                        <Activity size={16} /> Notifications
                                        {notifications.filter(n => !n.is_read).length > 0 && (
                                            <span className="ml-auto bg-[#C0442E] text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                                                {notifications.filter(n => !n.is_read).length}
                                            </span>
                                        )}
                                    </button>
                                </div>
                            </div>

                            {/* Collaboration Main Area */}
                            <div className="flex-1 flex flex-col overflow-hidden">
                                {collaborateMode === 'chat' && (
                                    <div className="flex-1 flex flex-col overflow-hidden">
                                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between">
                                            <h2 className="text-[15px] font-semibold text-[#1B1F27]">Project Chat</h2>
                                            <div className="flex -space-x-2">
                                                {project.members_details?.slice(0, 5).map((m, i) => (
                                                    <div key={i} className="w-8 h-8 rounded-full border-2 border-white bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold shadow-sm" title={m.username}>
                                                        {m.username[0].toUpperCase()}
                                                    </div>
                                                ))}
                                                {project.members_details?.length > 5 && (
                                                    <div className="w-8 h-8 rounded-full border-2 border-white bg-[#EEF0F4] text-[#4B5563] flex items-center justify-center text-[10px] font-bold">
                                                        +{project.members_details.length - 5}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar" id="chat-stream">
                                            {chatMessages.map((msg, i) => {
                                                const isMe = msg.sender === user?.id;
                                                return (
                                                    <div key={i} className={`flex gap-3 group ${isMe ? 'flex-row-reverse' : ''}`}>
                                                        <div className="w-8 h-8 rounded-full bg-[#E3E6EB] flex items-center justify-center text-xs font-bold shrink-0 shadow-sm border border-white">
                                                            {msg.sender_details?.username?.[0]?.toUpperCase()}
                                                        </div>
                                                        <div className={`max-w-[70%] space-y-1 ${isMe ? 'items-end' : ''}`}>
                                                            <div className={`flex items-baseline gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                                                                <span className="text-[11px] font-bold text-[#1B1F27]">{msg.sender_details?.username}</span>
                                                                <span className="text-[10px] text-[#697180]">{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                            </div>
                                                            <div className={`p-3 rounded-lg text-sm shadow-sm ${isMe ? 'bg-[#3B54D6] text-white rounded-tr-none' : 'bg-[#F6F7F9] text-[#1B1F27] rounded-tl-none'}`}>
                                                                {msg.text && <div>{msg.text}</div>}
                                                                {msg.file && (
                                                                    <a
                                                                        href={msg.file}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className={`mt-2 flex items-center gap-1.5 text-xs underline ${isMe ? 'text-blue-100 hover:text-white' : 'text-[#3B54D6] hover:text-[#2E42B4]'}`}
                                                                    >
                                                                        <Paperclip size={12} />
                                                                        {decodeURIComponent(msg.file.split('?')[0].split('/').pop())}
                                                                    </a>
                                                                )}
                                                            </div>
                                                            {/* Reactions */}
                                                            <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                                                {['LIKE', 'CELEBRATE', 'HEART'].map(emojiType => {
                                                                    const count = msg.reactions?.filter(r => r.emoji === emojiType).length || 0;
                                                                    const hasReacted = msg.reactions?.some(r => r.emoji === emojiType && r.user === user?.id);
                                                                    if (count === 0 && !isMe) return null;
                                                                    return (
                                                                        <button
                                                                            key={emojiType}
                                                                            onClick={() => handleToggleReaction('chatmessage', msg.id, emojiType)}
                                                                            className={`px-1.5 py-0.5 rounded-full text-[10px] flex items-center gap-1 transition-all ${hasReacted ? 'bg-[#F0EDFB] border-[#443B8E] border text-[#443B8E]' : 'bg-white border-[#E3E6EB] border text-[#697180] hover:bg-[#EEF0F4] opacity-0 group-hover:opacity-100'}`}
                                                                        >
                                                                            {emojiType === 'LIKE' ? '👍' : emojiType === 'CELEBRATE' ? '🎉' : '❤️'}
                                                                            {count > 0 && <span className="font-bold">{count}</span>}
                                                                        </button>
                                                                    );
                                                                })}
                                                                <button
                                                                    onClick={() => {/* More reactions? */ }}
                                                                    className="w-5 h-5 rounded-full border border-[#E3E6EB] bg-white text-[10px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[#EEF0F4]"
                                                                >
                                                                    +
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            {chatMessages.length === 0 && (
                                                <div className="flex-1 flex flex-col items-center justify-center text-[#697180] opacity-50 space-y-4">
                                                    <MessageSquare size={48} />
                                                    <p>No messages yet. Start the conversation!</p>
                                                </div>
                                            )}
                                        </div>
                                        <div className="p-4 border-t border-[#E3E6EB] bg-[#FBFBFC]">
                                            {chatFile && (
                                                <div className="mb-2 flex items-center gap-2 px-3 py-1.5 bg-[#EAEDFB] text-[#3B54D6] rounded-lg text-xs font-medium w-fit">
                                                    <Paperclip size={12} />
                                                    <span className="truncate max-w-[200px]">{chatFile.name}</span>
                                                    <button type="button" onClick={() => setChatFile(null)} className="hover:text-[#C0442E]">
                                                        <X size={12} />
                                                    </button>
                                                </div>
                                            )}
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    id="chat-file-input"
                                                    type="file"
                                                    className="hidden"
                                                    onChange={e => {
                                                        if (e.target.files?.[0]) setChatFile(e.target.files[0]);
                                                        e.target.value = '';
                                                    }}
                                                />
                                                <label
                                                    htmlFor="chat-file-input"
                                                    title="Attach file"
                                                    className="w-10 h-10 rounded-full border border-[#E3E6EB] bg-white text-[#4B5563] flex items-center justify-center hover:bg-[#EEF0F4] cursor-pointer transition-colors shrink-0"
                                                >
                                                    <Paperclip size={18} />
                                                </label>
                                                <input
                                                    type="text"
                                                    placeholder="Type a message..."
                                                    className="flex-1 px-4 py-2 border-2 border-[#E3E6EB] rounded-full text-sm outline-none focus:border-[#3B54D6] transition-all"
                                                    value={newChatText}
                                                    onChange={e => setNewChatText(e.target.value)}
                                                    onKeyDown={e => e.key === 'Enter' && handleSendChat()}
                                                />
                                                <button
                                                    onClick={handleSendChat}
                                                    disabled={!newChatText.trim() && !chatFile}
                                                    className="w-10 h-10 rounded-full bg-[#3B54D6] text-white flex items-center justify-center hover:bg-[#2E42B4] transition-colors disabled:opacity-50 shadow-md shrink-0"
                                                >
                                                    <ChevronUp className="rotate-90" size={20} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {collaborateMode === 'announcements' && (
                                    <div className="flex-1 overflow-y-auto p-8 space-y-6">
                                        <div className="flex items-center justify-between mb-4">
                                            <h2 className="text-[20px] font-semibold text-[#1B1F27]">Announcements</h2>
                                            <button
                                                onClick={() => setShowAnnounceModal(true)}
                                                className="px-4 py-2 bg-[#3B54D6] text-white rounded text-sm font-bold flex items-center gap-2 hover:bg-[#2E42B4] transition-colors shadow-md"
                                            >
                                                <Plus size={16} /> New Announcement
                                            </button>
                                        </div>
                                        <div className="grid gap-6">
                                            {announcements.map(ann => (
                                                <div key={ann.id} className={`bg-white border rounded-lg p-6 shadow-sm relative overflow-hidden group ${ann.is_pinned ? 'border-[#3B54D6] bg-blue-50/30' : 'border-[#E3E6EB]'}`}>
                                                    {ann.is_pinned && <div className="absolute top-0 left-0 w-1 h-full bg-[#3B54D6]" />}
                                                    <div className="flex items-start justify-between mb-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-10 h-10 rounded-full bg-[#3B54D6] text-white flex items-center justify-center font-bold">
                                                                {ann.author_details?.username?.[0]?.toUpperCase()}
                                                            </div>
                                                            <div>
                                                                <h4 className="font-bold text-[#1B1F27] flex items-center gap-2">
                                                                    {ann.title}
                                                                    {ann.is_pinned && <Flag size={12} className="text-[#3B54D6] fill-[#3B54D6]" />}
                                                                </h4>
                                                                <p className="text-xs text-[#697180]">By {ann.author_details?.username} • {new Date(ann.created_at).toLocaleDateString()}</p>
                                                            </div>
                                                        </div>
                                                        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            <button className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#697180]"><Edit2 size={14} /></button>
                                                            <button className="p-1.5 hover:bg-[#FBEAE7] rounded text-[#C0442E]"><Trash2 size={14} /></button>
                                                        </div>
                                                    </div>
                                                    <div className="text-sm text-[#4B5563] leading-relaxed whitespace-pre-wrap">
                                                        {ann.content}
                                                    </div>
                                                </div>
                                            ))}
                                            {announcements.length === 0 && (
                                                <div className="text-center py-20 bg-[#F6F7F9] rounded-lg border-2 border-dashed border-[#E3E6EB]">
                                                    <Flag size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                                    <p className="text-[#697180]">No announcements yet. Keep your team informed!</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {collaborateMode === 'notifications' && (
                                    <div className="flex-1 overflow-y-auto p-8 max-w-3xl mx-auto space-y-6">
                                        <div className="flex items-center justify-between mb-4">
                                            <h2 className="text-[20px] font-semibold text-[#1B1F27]">Notifications</h2>
                                            <button
                                                onClick={async () => {
                                                    await api.post('/collaboration/notifications/mark_all_as_read/');
                                                    fetchProjectDetails();
                                                }}
                                                className="text-sm font-bold text-[#3B54D6] hover:underline"
                                            >
                                                Mark all as read
                                            </button>
                                        </div>
                                        <div className="space-y-3">
                                            {notifications.map(n => (
                                                <div
                                                    key={n.id}
                                                    onClick={async () => {
                                                        if (!n.is_read) {
                                                            await api.post(`/collaboration/notifications/${n.id}/mark_as_read/`);
                                                            fetchProjectDetails();
                                                        }
                                                        // Navigate to target?
                                                        if (n.content_type === 'task') navigate(`/projects/${id}?task=${n.object_id}`);
                                                    }}
                                                    className={`p-4 rounded-lg border transition-all cursor-pointer hover:shadow-md flex items-start gap-4 ${n.is_read ? 'bg-white border-[#E3E6EB] opacity-75' : 'bg-blue-50 border-[#3B54D6] shadow-sm'}`}
                                                >
                                                    <div className="w-10 h-10 rounded-full bg-white border border-[#E3E6EB] flex items-center justify-center shrink-0">
                                                        <Activity size={20} className={n.is_read ? "text-[#697180]" : "text-[#3B54D6]"} />
                                                    </div>
                                                    <div className="flex-1">
                                                        <div className="flex items-start justify-between mb-1">
                                                            <p className="text-sm text-[#1B1F27]">
                                                                <span className="font-bold">{n.actor_details?.username}</span> {n.verb}
                                                            </p>
                                                            <span className="text-[10px] font-bold text-[#697180] uppercase whitespace-nowrap">{new Date(n.created_at).toLocaleDateString()}</span>
                                                        </div>
                                                        <p className="text-xs text-[#697180] leading-relaxed">{n.description}</p>
                                                    </div>
                                                    {!n.is_read && <div className="w-2 h-2 rounded-full bg-[#C0442E] mt-2" />}
                                                </div>
                                            ))}
                                            {notifications.length === 0 && (
                                                <div className="text-center py-20">
                                                    <Activity size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                                    <p className="text-[#697180]">All caught up! No new notifications.</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )
                }

                {
                    viewMode === 'timesheets' && (
                        <div className="flex-1 p-8 overflow-y-auto bg-[#F6F7F9]">
                            <div className="max-w-6xl mx-auto space-y-6">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-[20px] font-semibold text-[#1B1F27]">Timesheets</h2>
                                        <p className="text-sm text-[#697180]">Track and manage time spent on project tasks.</p>
                                    </div>
                                    <div className="flex gap-3">
                                        <div className="flex items-center gap-4 px-4 py-2 bg-white border border-[#E3E6EB] rounded shadow-sm">
                                            <div>
                                                <p className="text-[10px] font-bold text-[#697180] uppercase">Today</p>
                                                <p className="text-[15px] font-semibold text-[#1B1F27]">{timeStats.today_formatted || '0h 0m'}</p>
                                            </div>
                                            <div className="w-px h-8 bg-[#E3E6EB]" />
                                            <div>
                                                <p className="text-[10px] font-bold text-[#697180] uppercase">This Week</p>
                                                <p className="text-[15px] font-semibold text-[#1B1F27]">{timeStats.week_formatted || '0h 0m'}</p>
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => setShowTimeModal(true)}
                                            className="px-4 py-2 bg-[#3B54D6] text-white rounded font-bold text-sm flex items-center gap-2"
                                        >
                                            <Plus size={16} /> Log Time
                                        </button>
                                    </div>
                                </div>

                                <div className="bg-white border border-[#E3E6EB] rounded-lg overflow-hidden shadow-sm">
                                    <table className="w-full text-left">
                                        <thead>
                                            <tr className="bg-[#FBFBFC] border-b border-[#E3E6EB]">
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase">Date</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase">User</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase">Task</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase">Description</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase text-right">Duration</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase text-center">Billable</th>
                                                <th className="px-6 py-4 text-[11px] font-bold text-[#697180] uppercase text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#E3E6EB]">
                                            {timeEntries.map(entry => (
                                                <tr key={entry.id} className="hover:bg-[#FBFBFC]">
                                                    <td className="px-6 py-4 text-sm text-[#1B1F27] font-medium">
                                                        {new Date(entry.start_time || entry.created_at).toLocaleDateString()}
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <div className="flex items-center gap-2">
                                                            <div className="w-6 h-6 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold">
                                                                {entry.user_details?.username[0].toUpperCase()}
                                                            </div>
                                                            <span className="text-sm text-[#1B1F27]">{entry.user_details?.username}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <span className="text-sm font-bold text-[#3B54D6] hover:underline cursor-pointer" onClick={() => navigate(`/projects/${id}?task=${entry.task}`)}>
                                                            {entry.task_details?.title || 'General'}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-4 text-sm text-[#697180] truncate max-w-xs">
                                                        {entry.description || '-'}
                                                    </td>
                                                    <td className="px-6 py-4 text-sm text-[#1B1F27] font-bold text-right">
                                                        {entry.duration_minutes}m
                                                    </td>
                                                    <td className="px-6 py-4 text-center">
                                                        <div className={`w-2 h-2 rounded-full mx-auto ${entry.is_billable ? 'bg-green-500' : 'bg-gray-300'}`} />
                                                    </td>
                                                    <td className="px-6 py-4 text-right">
                                                        <button
                                                            onClick={() => setEditingTimeEntry(entry)}
                                                            className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180] hover:text-[#3B54D6] inline-flex items-center gap-1 text-xs font-semibold transition"
                                                            title="Edit Time Log"
                                                        >
                                                            <Edit2 size={13} /> Edit
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                            {timeEntries.length === 0 && (
                                                <tr>
                                                    <td colSpan="7" className="px-6 py-20 text-center text-[#697180]">
                                                        <Clock size={48} className="mx-auto mb-4 opacity-20" />
                                                        <p>No time entries recorded for this project.</p>
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <EditTimeEntryModal
                                isOpen={Boolean(editingTimeEntry)}
                                onClose={() => setEditingTimeEntry(null)}
                                entry={editingTimeEntry}
                                onSaved={fetchProjectData}
                            />
                        </div>
                    )
                }

                {
                    viewMode === 'workload' && (
                        <div className="flex-1 p-8 overflow-y-auto bg-[#F6F7F9]">
                            <div className="max-w-6xl mx-auto space-y-6">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-[20px] font-semibold text-[#1B1F27]">Workload & Resources</h2>
                                        <p className="text-sm text-[#697180]">Team capacity and task allocation across the project.</p>
                                    </div>
                                    <button
                                        onClick={() => setShowCapacityModal(true)}
                                        className="px-4 py-2 bg-white border border-[#E3E6EB] rounded text-sm font-bold text-[#1B1F27] hover:bg-[#FBFBFC]"
                                    >
                                        Manage Capacity
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {project.members_details?.map(member => {
                                        const memberTasks = tasks.filter(t => t.assigned_to === member.id);
                                        const openTasks = memberTasks.filter(t => t.status !== 'DONE');
                                        const totalPoints = memberTasks.reduce((acc, t) => acc + (t.story_points || 0), 0);
                                        const openPoints = openTasks.reduce((acc, t) => acc + (t.story_points || 0), 0);

                                        const memberTime = timeEntries.filter(e => e.user === member.id).reduce((acc, e) => acc + (e.duration_minutes || 0), 0);
                                        const capacityMins = (capacities.find(c => c.user === member.id)?.capacity_hours || 40) * 60;
                                        const utilization = capacityMins > 0 ? (memberTime / capacityMins) * 100 : 0;

                                        return (
                                            <div key={member.id} className="bg-white border border-[#E3E6EB] rounded-lg p-6 shadow-sm hover:shadow-md transition-all">
                                                <div className="flex items-center gap-4 mb-6">
                                                    <div className="w-12 h-12 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[15px] font-semibold">
                                                        {member.username[0].toUpperCase()}
                                                    </div>
                                                    <div>
                                                        <h3 className="font-bold text-[#1B1F27]">{member.username}</h3>
                                                        <p className="text-xs text-[#697180] uppercase font-bold tracking-wider">{member.role_details?.name || 'Developer'}</p>
                                                    </div>
                                                </div>

                                                <div className="space-y-4">
                                                    <div className="flex justify-between items-end">
                                                        <div className="space-y-1">
                                                            <p className="text-[10px] font-bold text-[#697180] uppercase">Capacity Utilization</p>
                                                            <p className="text-[15px] font-semibold text-[#1B1F27]">{utilization.toFixed(0)}%</p>
                                                        </div>
                                                        <div className="text-right">
                                                            <p className="text-[10px] font-bold text-[#697180] uppercase tracking-wider">{memberTime}m / {capacityMins / 60}h</p>
                                                        </div>
                                                    </div>
                                                    <div className="h-2 bg-[#EEF0F4] rounded-full overflow-hidden">
                                                        <div
                                                            className={`h-full transition-all duration-700 ${utilization > 100 ? 'bg-red-500' : utilization > 80 ? 'bg-amber-500' : 'bg-green-500'}`}
                                                            style={{ width: `${Math.min(utilization, 100)}%` }}
                                                        />
                                                    </div>

                                                    <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[#E3E6EB]">
                                                        <div>
                                                            <p className="text-[10px] font-bold text-[#697180] uppercase mb-1">Open Points</p>
                                                            <p className="text-[16px] font-semibold text-[#1B1F27]">{openPoints} / {totalPoints}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[10px] font-bold text-[#697180] uppercase mb-1">Tasks</p>
                                                            <p className="text-[16px] font-semibold text-[#1B1F27]">{openTasks.length} / {memberTasks.length}</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    )
                }

                {
                    viewMode === 'overview' && (
                        <div className="flex-1 overflow-y-auto p-8 bg-white">
                            <div className="max-w-6xl">
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                    <div className="lg:col-span-2 space-y-8">
                                        <section>
                                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest mb-4">Project Vitality</h3>
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm transition-all hover:shadow-md">
                                                    <div className="flex items-center justify-between mb-1">
                                                        <span className="text-[11px] font-bold text-[#697180] uppercase">Health</span>
                                                        <Activity size={14} className={project.task_stats?.overdue > 5 ? "text-red-500" : "text-green-500"} />
                                                    </div>
                                                    <p className={`text-[15px] font-semibold ${project.task_stats?.overdue > 5 ? "text-[#C0442E]" : "text-[#00875A]"}`}>
                                                        {project.task_stats?.overdue > 10 ? "At Risk" : project.task_stats?.overdue > 0 ? "Watch" : "On Track"}
                                                    </p>
                                                </div>
                                                <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                                                    <div className="flex items-center justify-between mb-1">
                                                        <span className="text-[11px] font-bold text-[#697180] uppercase">Progress</span>
                                                        <CheckSquare size={14} className="text-[#3B54D6]" />
                                                    </div>
                                                    <p className="text-[15px] font-semibold text-[#1B1F27]">{(project.task_stats?.percentage || 0).toFixed(0)}%</p>
                                                </div>
                                                <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm">
                                                    <div className="flex items-center justify-between mb-1">
                                                        <span className="text-[11px] font-bold text-[#697180] uppercase">Members</span>
                                                        <Users size={14} className="text-[#3B54D6]" />
                                                    </div>
                                                    <p className="text-[15px] font-semibold text-[#1B1F27]">{project.members_details?.length || 0}</p>
                                                </div>
                                            </div>
                                        </section>

                                        {/* Goals Section */}
                                        <section className="bg-white border border-[#E3E6EB] p-6 rounded-sm">
                                            <div className="flex items-center justify-between mb-4">
                                                <h3 className="text-xs font-bold text-[#1B1F27] uppercase tracking-widest flex items-center gap-2">
                                                    <Target size={14} /> Goals & Objectives
                                                </h3>
                                                <button onClick={() => setShowGoalModal(true)} className="text-[#3B54D6] hover:underline text-xs font-bold flex items-center gap-1">
                                                    <Plus size={14} /> Add Goal
                                                </button>
                                            </div>
                                            <div className="space-y-3">
                                                {project.goals?.map(goal => (
                                                    <div key={goal.id} className="flex items-start gap-3 p-3 bg-[#FBFBFC] rounded border border-[#E3E6EB]">
                                                        <div
                                                            onClick={() => handleToggleGoal(goal.id, goal.is_achieved)}
                                                            className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${goal.is_achieved ? 'bg-green-500 border-green-500 text-white' : 'border-[#E3E6EB] bg-white hover:border-[#3B54D6]'}`}
                                                        >
                                                            {goal.is_achieved && <Check size={10} />}
                                                        </div>
                                                        <div className="flex-1">
                                                            <h4 className={`text-sm font-bold ${goal.is_achieved ? 'text-[#697180] line-through' : 'text-[#1B1F27]'}`}>{goal.title}</h4>
                                                            <p className="text-xs text-[#697180] mt-1">{goal.description}</p>
                                                            {goal.target_date && (
                                                                <div className="mt-2 flex items-center gap-1 text-[10px] font-bold text-[#697180] uppercase">
                                                                    <CalendarIcon size={10} /> Target: {new Date(goal.target_date).toLocaleDateString()}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                                {(!project.goals || project.goals.length === 0) && (
                                                    <div className="text-center py-4 border-2 border-dashed border-[#E3E6EB] rounded">
                                                        <Target size={20} className="mx-auto text-[#E3E6EB] mb-2" />
                                                        <p className="text-xs text-[#697180]">Define project goals to align your team.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </section>

                                        <section className="bg-white border border-[#E3E6EB] p-6 rounded-sm">
                                            <div className="flex items-center justify-between mb-4">
                                                <h3 className="text-xs font-bold text-[#1B1F27] uppercase tracking-widest">Sub-projects</h3>
                                                <button onClick={() => setShowNewSubForm(s => !s)} className="text-[#3B54D6] hover:underline text-xs font-bold flex items-center gap-1">
                                                    <Plus size={14} /> {showNewSubForm ? 'Cancel' : 'Create'}
                                                </button>
                                            </div>
                                            {showNewSubForm && (
                                                <form
                                                    onSubmit={async (e) => {
                                                        e.preventDefault();
                                                        if (!newSubName.trim()) return;
                                                        try {
                                                            await api.post('/projects/projects/', {
                                                                name: newSubName.trim(),
                                                                parent_project: project.id,
                                                                team: project.team,
                                                                visibility: project.visibility || 'TEAM_ONLY'
                                                            });
                                                            setNewSubName('');
                                                            setShowNewSubForm(false);
                                                            showToast('Sub-project created!', 'success');
                                                            fetchProjectDetails();
                                                        } catch (err) {
                                                            showToast(err.response?.data?.detail || 'Failed to create sub-project', 'error');
                                                        }
                                                    }}
                                                    className="flex gap-2 mb-4"
                                                >
                                                    <input
                                                        type="text"
                                                        value={newSubName}
                                                        onChange={e => setNewSubName(e.target.value)}
                                                        placeholder="Sub-project name..."
                                                        className="flex-1 px-3 py-1.5 border border-[#E3E6EB] rounded text-xs focus:border-[#3B54D6] outline-none"
                                                        required
                                                    />
                                                    <button type="submit" className="px-3 py-1.5 bg-[#3B54D6] text-white text-xs font-bold rounded hover:bg-[#4A62E0]">
                                                        Add
                                                    </button>
                                                </form>
                                            )}
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                {project.child_projects_details?.map(sub => (
                                                    <div key={sub.id} onClick={() => navigate(`/projects/${sub.id}`)} className="p-3 border border-[#E3E6EB] rounded-sm hover:border-[#3B54D6] cursor-pointer group transition-all">
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <div className="w-4 h-4 bg-[#3B54D6] rounded-[2px]" />
                                                            <span className="text-sm font-bold text-[#1B1F27] group-hover:text-[#3B54D6]">{sub.name}</span>
                                                        </div>
                                                        <p className="text-[10px] text-[#697180] uppercase font-bold tracking-wider">{sub.key || 'SUB'}</p>
                                                    </div>
                                                ))}
                                                {(!project.child_projects_details || project.child_projects_details.length === 0) && (
                                                    <p className="col-span-2 text-xs text-[#697180] italic py-2 text-center border border-dashed border-[#E3E6EB] rounded-sm">No sub-projects created yet.</p>
                                                )}
                                            </div>
                                        </section>

                                        {/* Activity Log */}
                                        <section className="bg-white border border-[#E3E6EB] p-6 rounded-sm">
                                            <div className="flex items-center justify-between mb-6">
                                                <h3 className="text-xs font-bold text-[#1B1F27] uppercase tracking-widest flex items-center gap-2">
                                                    <History size={14} className="text-[#3B54D6]" /> Recent Activity
                                                </h3>
                                                <button className="text-[#3B54D6] hover:underline text-xs font-bold">View full stream</button>
                                            </div>
                                            <div className="space-y-6">
                                                {auditLogs.slice(0, 10).map((log, idx) => (
                                                    <div key={log.id} className="flex gap-4 relative">
                                                        {idx !== auditLogs.slice(0, 10).length - 1 && (
                                                            <div className="absolute left-[11px] top-6 bottom-[-24px] w-[2px] bg-[#EEF0F4]" />
                                                        )}
                                                        <div className="w-6 h-6 rounded-full bg-[#EEF0F4] border-2 border-white flex items-center justify-center shrink-0 z-10">
                                                            <User size={12} className="text-[#4B5563]" />
                                                        </div>
                                                        <div className="flex-1 pb-1">
                                                            <div className="flex items-baseline justify-between gap-2">
                                                                <p className="text-sm text-[#1B1F27]">
                                                                    <span className="font-bold hover:text-[#3B54D6] cursor-pointer">
                                                                        {log.user_details?.username || 'System'}
                                                                    </span>
                                                                    <span className="text-[#4B5563] mx-1">
                                                                        {log.action === 'UPDATE_TASK' ? 'updated task' :
                                                                            log.action === 'CREATE_TASK' ? 'created task' :
                                                                                log.action.toLowerCase().replace('_', ' ')}
                                                                    </span>
                                                                    {log.details?.title && (
                                                                        <span className="font-medium text-[#3B54D6] hover:underline cursor-pointer">
                                                                            "{log.details.title}"
                                                                        </span>
                                                                    )}
                                                                </p>
                                                                <span className="text-[10px] font-bold text-[#697180] whitespace-nowrap uppercase">
                                                                    {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                </span>
                                                            </div>
                                                            <p className="text-[10px] text-[#697180] mt-1 flex items-center gap-1 uppercase tracking-wider font-bold">
                                                                {new Date(log.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                            </p>
                                                        </div>
                                                    </div>
                                                ))}
                                                {auditLogs.length === 0 && (
                                                    <div className="text-center py-10 opacity-60">
                                                        <History size={32} className="mx-auto text-[#E3E6EB] mb-2" />
                                                        <p className="text-xs text-[#697180]">No activity history yet.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </section>
                                    </div>

                                    <div className="space-y-8">
                                        <section>
                                            <div className="flex items-center justify-between mb-4">
                                                <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest">Details</h3>
                                                <button onClick={openSettings} className="p-1 hover:bg-[#F6F7F9] rounded text-[#697180]"><Edit2 size={14} /></button>
                                            </div>
                                            <div className="space-y-4 text-sm bg-[#FBFBFC] border border-[#E3E6EB] p-4 rounded-sm">
                                                <div className="flex justify-between items-center">
                                                    <span className="text-[#59667E] font-medium">Lead</span>
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-5 h-5 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[8px] font-bold">
                                                            {project.created_by_details?.username?.[0].toUpperCase()}
                                                        </div>
                                                        <span className="font-bold text-[#1B1F27]">{project.created_by_details?.username}</span>
                                                    </div>
                                                </div>
                                                <div className="flex justify-between items-center">
                                                    <span className="text-[#59667E] font-medium">Category</span>
                                                    <span className="px-2 py-0.5 bg-[#E3E6EB] text-[#4B5563] rounded-sm text-[10px] font-bold uppercase">{project.category_details?.name || 'Software'}</span>
                                                </div>
                                                <div className="flex justify-between items-center">
                                                    <span className="text-[#59667E] font-medium">Visibility</span>
                                                    <select
                                                        value={project.visibility || 'TEAM_ONLY'}
                                                        onChange={async (e) => {
                                                            const visibility = e.target.value;
                                                            try {
                                                                await api.patch(`/projects/projects/${id}/set_visibility/`, { visibility });
                                                                setProject(prev => ({ ...prev, visibility }));
                                                                showToast(`Visibility updated to ${visibility}`, 'success');
                                                            } catch (err) {
                                                                showToast('Failed to update visibility', 'error');
                                                            }
                                                        }}
                                                        className="text-[10px] font-bold text-[#443B8E] uppercase bg-[#F0EDFB] px-2 py-1 rounded-sm border border-[#C0B6F2] outline-none cursor-pointer"
                                                    >
                                                        <option value="PRIVATE">PRIVATE</option>
                                                        <option value="TEAM_ONLY">TEAM ONLY</option>
                                                        <option value="PUBLIC">PUBLIC</option>
                                                    </select>
                                                </div>
                                            </div>
                                        </section>

                                        <section>
                                            <div className="flex items-center justify-between mb-4">
                                                <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest">Dependencies</h3>
                                                <button onClick={() => setShowManageDeps(m => !m)} className="text-[#3B54D6] hover:underline text-[11px] font-bold">
                                                    {showManageDeps ? 'Done' : 'Manage'}
                                                </button>
                                            </div>
                                            <div className="bg-white border border-[#E3E6EB] p-4 rounded-sm shadow-sm space-y-3">
                                                {showManageDeps && (
                                                    <div className="flex gap-2 pb-2 border-b border-[#E3E6EB]">
                                                        <select
                                                            value={selectedDepId}
                                                            onChange={e => setSelectedDepId(e.target.value)}
                                                            className="flex-1 text-xs border border-[#E3E6EB] rounded px-2 py-1.5 bg-white outline-none focus:border-[#3B54D6]"
                                                        >
                                                            <option value="">Select project dependency...</option>
                                                            {allProjectsList
                                                                .filter(p => String(p.id) !== String(id) && !(project.dependencies_details || []).some(d => d.id === p.id))
                                                                .map(p => (
                                                                    <option key={p.id} value={p.id}>{p.name} ({p.key})</option>
                                                                ))}
                                                        </select>
                                                        <button
                                                            type="button"
                                                            disabled={!selectedDepId}
                                                            onClick={async () => {
                                                                if (!selectedDepId) return;
                                                                try {
                                                                    await api.post(`/projects/projects/${id}/toggle_dependency/`, { target_id: Number(selectedDepId), action: 'add' });
                                                                    setSelectedDepId('');
                                                                    showToast('Dependency added', 'success');
                                                                    fetchProjectDetails();
                                                                } catch (err) {
                                                                    showToast(err.response?.data?.error || 'Failed to add dependency', 'error');
                                                                }
                                                            }}
                                                            className="px-2.5 py-1 bg-[#3B54D6] text-white text-xs font-bold rounded hover:bg-[#4A62E0] disabled:opacity-40"
                                                        >
                                                            Add
                                                        </button>
                                                    </div>
                                                )}
                                                {project.dependencies_details?.length > 0 ? project.dependencies_details.map(dep => (
                                                    <div key={dep.id} className="flex items-center justify-between gap-2 text-sm group">
                                                        <div className="flex items-center gap-3 min-w-0 cursor-pointer" onClick={() => navigate(`/projects/${dep.id}`)}>
                                                            <div className="w-1.5 h-1.5 bg-amber-500 rounded-full shrink-0" />
                                                            <span className="font-medium text-[#1B1F27] group-hover:text-[#3B54D6] group-hover:underline truncate">{dep.name}</span>
                                                        </div>
                                                        {showManageDeps && (
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    try {
                                                                        await api.post(`/projects/projects/${id}/toggle_dependency/`, { target_id: dep.id, action: 'remove' });
                                                                        showToast('Dependency removed', 'success');
                                                                        fetchProjectDetails();
                                                                    } catch (err) {
                                                                        showToast('Failed to remove dependency', 'error');
                                                                    }
                                                                }}
                                                                className="text-[11px] font-bold text-[#C0442E] hover:underline shrink-0"
                                                            >
                                                                Remove
                                                            </button>
                                                        )}
                                                    </div>
                                                )) : (
                                                    <div className="text-center py-4">
                                                        <GitMerge size={24} className="text-[#E3E6EB] mx-auto mb-2 rotate-90" />
                                                        <p className="text-[11px] text-[#697180] italic">No active dependencies.</p>
                                                    </div>
                                                )}
                                            </div>
                                        </section>

                                        <section className="bg-gradient-to-br from-[#3B54D6] to-[#2E42B4] p-4 rounded-sm text-white relative overflow-hidden group">
                                            <div className="relative z-10">
                                                <h4 className="font-bold text-sm mb-1">Try Atlas</h4>
                                                <p className="text-[11px] text-blue-100 mb-3 leading-snug">Connect your project goals with team performance.</p>
                                                <button className="text-[11px] font-bold bg-white text-[#3B54D6] px-3 py-1.5 rounded-sm hover:bg-blue-50 transition-colors">Learn more</button>
                                            </div>
                                            <PieChart size={80} className="absolute -right-4 -bottom-4 text-white/10 group-hover:scale-110 transition-transform duration-500" />
                                        </section>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )
                }
            </main >

            {/* Floating Bulk Action Bar */}
            {
                selectedTaskIds.length > 0 && (
                    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#1B1F27] text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-6 animate-in slide-in-from-bottom-4">
                        <div className="flex items-center gap-2 border-r border-[#4B5563] pr-6">
                            <span className="text-sm font-bold">{selectedTaskIds.length} tasks selected</span>
                            <button
                                onClick={() => { setSelectedTaskIds([]); setIsBulkMode(false); }}
                                className="p-1 hover:bg-[#4B5563] rounded text-[#B0B7C3]"
                            >
                                <X size={14} />
                            </button>
                        </div>

                        <div className="flex items-center gap-4">
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-[#B0B7C3] font-bold uppercase tracking-wider">Move to:</span>
                                <div className="flex gap-1">
                                    {columns.map(col => (
                                        <button
                                            key={col.id}
                                            onClick={() => handleBulkOperation('update_status', col.id)}
                                            className="px-2 py-1 bg-[#4B5563] hover:bg-[#697180] rounded text-[10px] font-bold uppercase transition-colors"
                                        >
                                            {col.title}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="w-px h-6 bg-[#4B5563]" />

                            <button
                                onClick={() => handleBulkOperation('archive')}
                                className="flex items-center gap-2 px-3 py-1.5 bg-[#4B5563] hover:bg-amber-600 transition-colors rounded text-xs font-bold"
                            >
                                <Layers size={14} /> Archive Selected
                            </button>

                            <button
                                onClick={async () => {
                                    const ok = await confirm({
                                        title: 'Bulk Delete Tasks',
                                        message: `Are you sure you want to permanently delete ${selectedTaskIds.length} tasks?`,
                                        confirmText: 'Delete Tasks',
                                        isDanger: true,
                                    });
                                    if (ok) {
                                        handleBulkOperation('delete');
                                    }
                                }}
                                className="flex items-center gap-2 px-3 py-1.5 bg-[#4B5563] hover:bg-red-600 transition-colors rounded text-xs font-bold"
                            >
                                <Trash2 size={14} /> Delete
                            </button>
                        </div>
                    </div>
                )
            }

            {/* Card Detail Modal */}
            {
                selectedTask && (
                    <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-12 overflow-y-auto" onClick={() => setSelectedTask(null)}>
                        <div className="bg-[#F6F7F9] rounded-lg w-full max-w-3xl mb-12 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                            {/* Modal Header */}
                            <div className="p-6">
                                <div className="flex items-start gap-3">
                                    <div className="mt-1">
                                        <select
                                            className="bg-transparent border-none outline-none cursor-pointer hover:bg-white rounded p-1 transition-colors"
                                            value={selectedTask.issue_type}
                                            onChange={(e) => handleUpdateTask(selectedTask.id, { issue_type: e.target.value })}
                                        >
                                            <option value="TASK">Task</option>
                                            <option value="STORY">User Story</option>
                                            <option value="BUG">Bug</option>
                                            <option value="EPIC">Epic</option>
                                            <option value="FEATURE">Feature Request</option>
                                        </select>
                                    </div>
                                    <div className="flex-1">
                                        <input
                                            type="text"
                                            className="w-full text-xl font-semibold text-[#1B1F27] bg-transparent border-none outline-none px-2 -ml-2 py-1 rounded hover:bg-white focus:bg-white"
                                            value={selectedTask.title}
                                            onChange={(e) => handleUpdateTask(selectedTask.id, { title: e.target.value })}
                                        />
                                        <div className="flex items-center gap-2 mt-1 px-2">
                                            <span className="text-sm text-[#697180]">in list</span>
                                            <select
                                                className="text-sm font-medium text-[#1B1F27] bg-transparent underline cursor-pointer outline-none hover:bg-[#EEF0F4] rounded px-1"
                                                value={selectedTask.status}
                                                onChange={(e) => handleMoveCard(selectedTask.id, e.target.value)}
                                            >
                                                {columns.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                                            </select>
                                            <div className="h-4 w-px bg-[#E3E6EB] mx-1" />
                                            <div className="flex items-center gap-1 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded px-2 py-0.5 cursor-pointer transition-colors group" title="Story Points">
                                                <TrendingUp size={12} className="text-[#697180]" />
                                                <input
                                                    type="number"
                                                    className="w-8 bg-transparent text-xs font-bold text-[#1B1F27] outline-none"
                                                    value={selectedTask.story_points || 0}
                                                    onChange={(e) => handleUpdateTask(selectedTask.id, { story_points: parseInt(e.target.value) || 0 })}
                                                />
                                                <span className="text-[10px] font-bold text-[#697180] group-hover:block hidden">Points</span>
                                            </div>
                                            <div className="flex items-center gap-1 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded px-2 py-0.5 cursor-pointer transition-colors group" title="Estimated Hours">
                                                <Clock size={12} className="text-[#697180]" />
                                                <input
                                                    type="number"
                                                    step="0.5"
                                                    className="w-10 bg-transparent text-xs font-bold text-[#1B1F27] outline-none"
                                                    value={selectedTask.estimated_hours || 0}
                                                    onChange={(e) => handleUpdateTask(selectedTask.id, { estimated_hours: parseFloat(e.target.value) || 0 })}
                                                />
                                                <span className="text-[10px] font-bold text-[#697180]">hrs</span>
                                            </div>
                                        </div>
                                    </div>
                                    <button onClick={() => setSelectedTask(null)} className="p-2 hover:bg-[#E3E6EB] rounded transition-colors">
                                        <X size={20} className="text-[#697180]" />
                                    </button>
                                </div>
                            </div>

                            {/* Linked Support Ticket Origin (US-015 / US-016) */}
                            {selectedTask.source_ticket_number && (
                                <div className="mx-6 mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between shadow-sm">
                                    <span className="flex items-center gap-2 font-bold">
                                        <span className="px-1.5 py-0.5 bg-amber-200/80 text-amber-900 rounded text-[10px] font-bold">🎫 Ticket Origin</span>
                                        <span>Source: #{selectedTask.source_ticket_number} {selectedTask.source_ticket_title ? `— ${selectedTask.source_ticket_title}` : ''}</span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => navigate(`/tickets/${selectedTask.source_ticket_id}`)}
                                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold transition flex items-center gap-1 shadow-sm"
                                    >
                                        Open Ticket <ArrowRight size={12} />
                                    </button>
                                </div>
                            )}

                            <div className="flex gap-4 px-6 pb-6">
                                {/* Main Content */}
                                <div className="flex-1 space-y-6">
                                    {/* Assignees & Priority Info Row */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-white rounded-lg border border-[#E3E6EB] shadow-xs">
                                        {/* Multi-Assignee Section */}
                                        <div>
                                            <div className="flex items-center justify-between mb-2">
                                                <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider flex items-center gap-1.5">
                                                    <Users size={14} className="text-[#697180]" /> Assignees
                                                </h4>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowAssigneeDropdown(!showAssigneeDropdown)}
                                                    className="text-xs text-[#3B54D6] hover:text-[#2E42B4] font-bold flex items-center gap-1 transition-colors"
                                                >
                                                    <Plus size={13} /> {showAssigneeDropdown ? 'Close' : 'Manage'}
                                                </button>
                                            </div>

                                            {/* Stacked Avatar Circles of Selected Assignees */}
                                            {(() => {
                                                const currentAssignees = (selectedTask.assignees_details && selectedTask.assignees_details.length > 0)
                                                    ? selectedTask.assignees_details
                                                    : (selectedTask.assigned_to_details ? [selectedTask.assigned_to_details] : []);

                                                return (
                                                    <div className="flex items-center gap-2">
                                                        {currentAssignees.length > 0 ? (
                                                            <div className="flex -space-x-2 items-center">
                                                                {currentAssignees.map((assignee, idx) => (
                                                                    <div
                                                                        key={assignee.id || idx}
                                                                        title={assignee.username}
                                                                        className="w-8 h-8 rounded-full border-2 border-white bg-[#3B54D6] text-white flex items-center justify-center text-xs font-bold ring-1 ring-[#E3E6EB] shadow-xs"
                                                                    >
                                                                        {assignee.username?.[0]?.toUpperCase() || '?'}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-[#697180] italic">Unassigned</span>
                                                        )}

                                                        <button
                                                            type="button"
                                                            onClick={() => setShowAssigneeDropdown(!showAssigneeDropdown)}
                                                            className="w-7 h-7 rounded-full border border-dashed border-[#E3E6EB] hover:border-[#3B54D6] flex items-center justify-center text-[#697180] hover:text-[#3B54D6] transition-colors"
                                                            title="Add or remove assignees"
                                                        >
                                                            <Plus size={14} />
                                                        </button>
                                                    </div>
                                                );
                                            })()}

                                            {/* Dropdown Multi-Select for Assignees */}
                                            {showAssigneeDropdown && (
                                                <div className="mt-3 p-3 bg-[#FBFBFC] border border-[#E3E6EB] rounded-md shadow-sm animate-in fade-in slide-in-from-top-1">
                                                    <input
                                                        type="text"
                                                        placeholder="Search project members..."
                                                        value={assigneeSearchQuery}
                                                        onChange={(e) => setAssigneeSearchQuery(e.target.value)}
                                                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E3E6EB] rounded outline-none focus:border-[#3B54D6] mb-2"
                                                    />
                                                    <div className="max-h-44 overflow-y-auto space-y-1 custom-scrollbar">
                                                        {allUsers
                                                            .filter(u => u.username.toLowerCase().includes(assigneeSearchQuery.toLowerCase()))
                                                            .map(member => {
                                                                const isAssigned = (selectedTask.assignees_details && selectedTask.assignees_details.some(a => a.id === member.id)) ||
                                                                    (selectedTask.assignees && selectedTask.assignees.some(a => (typeof a === 'object' ? a.id : a) === member.id)) ||
                                                                    selectedTask.assigned_to === member.id;

                                                                return (
                                                                    <button
                                                                        key={member.id}
                                                                        type="button"
                                                                        onClick={() => handleToggleAssignee(member.id)}
                                                                        className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors ${
                                                                            isAssigned ? 'bg-[#EAEDFB] text-[#3B54D6] font-bold' : 'hover:bg-white text-[#1B1F27]'
                                                                        }`}
                                                                    >
                                                                        <div className="flex items-center gap-2">
                                                                            <div className="w-6 h-6 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold">
                                                                                {member.username?.[0]?.toUpperCase() || '?'}
                                                                            </div>
                                                                            <span>{member.username}</span>
                                                                        </div>
                                                                        <div className={`w-4 h-4 rounded border flex items-center justify-center ${
                                                                            isAssigned ? 'bg-[#3B54D6] border-[#3B54D6] text-white' : 'border-[#E3E6EB] bg-white'
                                                                        }`}>
                                                                            {isAssigned && <Check size={11} />}
                                                                        </div>
                                                                    </button>
                                                                );
                                                            })}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {/* Priority Section */}
                                        <div>
                                            <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                                <Flag size={14} className="text-[#697180]" /> Priority
                                            </h4>
                                            <div className="flex items-center gap-2">
                                                <select
                                                    className="px-2.5 py-1 rounded text-xs font-bold text-white outline-none cursor-pointer shadow-xs"
                                                    style={{ backgroundColor: getPriorityColor(selectedTask.priority) }}
                                                    value={selectedTask.priority || 'MEDIUM'}
                                                    onChange={(e) => handleUpdateTask(selectedTask.id, { priority: e.target.value })}
                                                >
                                                    <option value="LOW" className="text-black bg-white">Low</option>
                                                    <option value="MEDIUM" className="text-black bg-white">Medium</option>
                                                    <option value="HIGH" className="text-black bg-white">High</option>
                                                    <option value="CRITICAL" className="text-black bg-white">Critical</option>
                                                </select>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Tags Section */}
                                    <div className="p-4 bg-white rounded-lg border border-[#E3E6EB] shadow-xs space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider flex items-center gap-1.5">
                                                <Tag size={14} className="text-[#697180]" /> Tags
                                            </h4>
                                            <button
                                                type="button"
                                                onClick={() => setShowInlineTagCreate(!showInlineTagCreate)}
                                                className="text-xs text-[#3B54D6] hover:text-[#2E42B4] font-bold flex items-center gap-1 transition-colors"
                                            >
                                                <Plus size={13} /> {showInlineTagCreate ? 'Cancel' : 'New Tag'}
                                            </button>
                                        </div>

                                        {/* Current Task Tags Badges */}
                                        <div className="flex flex-wrap items-center gap-1.5 min-h-[26px]">
                                            {(() => {
                                                const taskTags = (selectedTask.tags_details && selectedTask.tags_details.length > 0)
                                                    ? selectedTask.tags_details
                                                    : (selectedTask.tags || []).map(t => typeof t === 'object' ? t : availableTags.find(at => at.id === t)).filter(Boolean);

                                                if (taskTags.length === 0) {
                                                    return <span className="text-xs text-[#697180] italic">No tags attached to this task.</span>;
                                                }

                                                return taskTags.map(tag => (
                                                    <span
                                                        key={tag.id}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold text-white shadow-xs"
                                                        style={{ backgroundColor: tag.color || '#3B54D6' }}
                                                    >
                                                        <span>{tag.name}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleTaskTag(selectedTask.id, tag.id)}
                                                            className="hover:bg-black/20 rounded-full p-0.5 transition"
                                                            title="Remove tag"
                                                        >
                                                            <X size={11} />
                                                        </button>
                                                    </span>
                                                ));
                                            })()}
                                        </div>

                                        {/* Available Tags Toggle Chips */}
                                        {availableTags.length > 0 && (
                                            <div className="pt-2 border-t border-[#E3E6EB]">
                                                <p className="text-[11px] font-bold text-[#697180] uppercase mb-1.5">Select tags to apply:</p>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {availableTags.map(tag => {
                                                        const isSelected = (selectedTask.tags_details && selectedTask.tags_details.some(t => t.id === tag.id)) ||
                                                            (selectedTask.tags && selectedTask.tags.some(t => (typeof t === 'object' ? t.id : t) === tag.id));

                                                        return (
                                                            <button
                                                                key={tag.id}
                                                                type="button"
                                                                onClick={() => handleToggleTaskTag(selectedTask.id, tag.id)}
                                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition-all border ${
                                                                    isSelected
                                                                        ? 'text-white border-transparent shadow-xs'
                                                                        : 'bg-white text-[#4B5563] border-[#E3E6EB] hover:border-[#3B54D6]'
                                                                }`}
                                                                style={isSelected ? { backgroundColor: tag.color || '#3B54D6' } : {}}
                                                            >
                                                                {isSelected && <Check size={11} />}
                                                                <span>{tag.name}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        {/* Inline Create New Tag Form */}
                                        {showInlineTagCreate && (
                                            <div className="p-3 bg-[#FBFBFC] border border-[#E3E6EB] rounded-md space-y-3 animate-in fade-in slide-in-from-top-1">
                                                <h5 className="text-xs font-bold text-[#1B1F27]">Create New Tag</h5>
                                                <div className="flex gap-2">
                                                    <input
                                                        type="text"
                                                        placeholder="Tag name (e.g. Bug, Frontend, Urgent)..."
                                                        value={newTagName}
                                                        onChange={(e) => setNewTagName(e.target.value)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                handleCreateInlineTag();
                                                            }
                                                        }}
                                                        className="flex-1 px-3 py-1.5 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                        autoFocus
                                                    />
                                                </div>

                                                {/* 8 Preset Colors Swatches */}
                                                <div>
                                                    <label className="block text-[11px] font-bold text-[#697180] uppercase mb-1.5">Choose Color</label>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        {PRESET_TAG_COLORS.map(color => (
                                                            <button
                                                                key={color}
                                                                type="button"
                                                                onClick={() => setNewTagColor(color)}
                                                                className={`w-6 h-6 rounded-full transition-transform flex items-center justify-center text-white ${
                                                                    newTagColor === color ? 'scale-110 ring-2 ring-offset-2 ring-[#3B54D6]' : 'hover:scale-105'
                                                                }`}
                                                                style={{ backgroundColor: color }}
                                                                title={color}
                                                            >
                                                                {newTagColor === color && <Check size={12} />}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>

                                                {/* Preview & Action Buttons */}
                                                <div className="flex items-center justify-between pt-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[11px] text-[#697180]">Preview:</span>
                                                        <span
                                                            className="px-2.5 py-0.5 rounded-full text-xs font-bold text-white shadow-xs"
                                                            style={{ backgroundColor: newTagColor }}
                                                        >
                                                            {newTagName.trim() || 'Preview'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowInlineTagCreate(false)}
                                                            className="px-3 py-1 text-xs text-[#697180] hover:bg-[#EEF0F4] rounded font-bold"
                                                        >
                                                            Cancel
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={isCreatingTag || !newTagName.trim()}
                                                            onClick={handleCreateInlineTag}
                                                            className="px-3 py-1 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-xs font-bold rounded disabled:opacity-50 transition"
                                                        >
                                                            {isCreatingTag ? 'Creating...' : 'Create Tag'}
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Recurring Task Schedule */}
                                    <div className="bg-[#FBFBFC] border border-[#E3E6EB] rounded-md p-3 flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5">
                                            <Repeat size={15} className={selectedTask.is_recurring ? 'text-[#3B54D6]' : 'text-[#697180]'} />
                                            <div>
                                                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#1B1F27]">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(selectedTask.is_recurring)}
                                                        onChange={async (e) => {
                                                            const checked = e.target.checked;
                                                            const rule = selectedTask.recurrence_rule || 'WEEKLY';
                                                            await handleUpdateTask(selectedTask.id, {
                                                                is_recurring: checked,
                                                                recurrence_rule: checked ? rule : null
                                                            });
                                                        }}
                                                        className="rounded border-[#E3E6EB] text-[#3B54D6] focus:ring-0"
                                                    />
                                                    Recurring Task
                                                </label>
                                                <p className="text-[11px] text-[#697180]">
                                                    {selectedTask.is_recurring
                                                        ? 'Creates the next occurrence automatically when marked Done.'
                                                        : 'Enable to repeat this task on a schedule.'}
                                                </p>
                                            </div>
                                        </div>
                                        {selectedTask.is_recurring && (
                                            <select
                                                value={selectedTask.recurrence_rule || 'WEEKLY'}
                                                onChange={async (e) => {
                                                    await handleUpdateTask(selectedTask.id, {
                                                        is_recurring: true,
                                                        recurrence_rule: e.target.value
                                                    });
                                                }}
                                                className="text-xs font-semibold border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            >
                                                <option value="DAILY">Daily</option>
                                                <option value="WEEKLY">Weekly</option>
                                                <option value="MONTHLY">Monthly</option>
                                            </select>
                                        )}
                                    </div>

                                    {/* Custom Fields Section */}
                                    {customFieldDefs && customFieldDefs.length > 0 && (
                                        <div className="bg-[#FBFBFC] border border-[#E3E6EB] rounded-md p-3.5 space-y-3">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider flex items-center gap-1.5">
                                                    <Sliders size={13} className="text-[#3B54D6]" /> Custom Fields
                                                </h4>
                                                <span className="text-[11px] text-[#697180]">{customFieldDefs.length} field{customFieldDefs.length !== 1 ? 's' : ''} defined</span>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                {customFieldDefs.map(def => {
                                                    const currentVal = selectedTask.custom_fields?.[def.name] ?? '';
                                                    return (
                                                        <div key={def.id} className="space-y-1">
                                                            <label className="block text-xs font-semibold text-[#1B1F27]">
                                                                {def.name} {def.is_required && <span className="text-red-500">*</span>}
                                                            </label>
                                                            {def.field_type === 'SELECT' ? (
                                                                <select
                                                                    value={currentVal}
                                                                    onChange={async (e) => {
                                                                        const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.value };
                                                                        await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                    }}
                                                                    className="w-full text-xs border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                                                >
                                                                    <option value="">-- Select option --</option>
                                                                    {(def.options || []).map((opt, i) => (
                                                                        <option key={i} value={opt}>{opt}</option>
                                                                    ))}
                                                                </select>
                                                            ) : def.field_type === 'BOOLEAN' ? (
                                                                <label className="flex items-center gap-2 cursor-pointer pt-1">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={Boolean(currentVal)}
                                                                        onChange={async (e) => {
                                                                            const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.checked };
                                                                            await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                        }}
                                                                        className="rounded border-[#E3E6EB] text-[#3B54D6] focus:ring-0"
                                                                    />
                                                                    <span className="text-xs text-[#1B1F27]">{def.name}</span>
                                                                </label>
                                                            ) : def.field_type === 'NUMBER' ? (
                                                                <input
                                                                    type="number"
                                                                    value={currentVal}
                                                                    placeholder={`Enter ${def.name}...`}
                                                                    onBlur={async (e) => {
                                                                        const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.value ? Number(e.target.value) : null };
                                                                        await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                    }}
                                                                    onChange={(e) => {
                                                                        setSelectedTask(prev => ({
                                                                            ...prev,
                                                                            custom_fields: { ...(prev.custom_fields || {}), [def.name]: e.target.value }
                                                                        }));
                                                                    }}
                                                                    className="w-full text-xs border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                                                />
                                                            ) : def.field_type === 'DATE' ? (
                                                                <input
                                                                    type="date"
                                                                    value={currentVal}
                                                                    onChange={async (e) => {
                                                                        const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.value };
                                                                        await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                    }}
                                                                    className="w-full text-xs border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                                                />
                                                            ) : (
                                                                <input
                                                                    type="text"
                                                                    value={currentVal}
                                                                    placeholder={`Enter ${def.name}...`}
                                                                    onBlur={async (e) => {
                                                                        const nextFields = { ...(selectedTask.custom_fields || {}), [def.name]: e.target.value };
                                                                        await handleUpdateTask(selectedTask.id, { custom_fields: nextFields });
                                                                    }}
                                                                    onChange={(e) => {
                                                                        setSelectedTask(prev => ({
                                                                            ...prev,
                                                                            custom_fields: { ...(prev.custom_fields || {}), [def.name]: e.target.value }
                                                                        }));
                                                                    }}
                                                                    className="w-full text-xs border border-[#E3E6EB] rounded px-2.5 py-1.5 bg-white text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                                                />
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Description */}
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 className="text-xs font-semibold text-[#697180] uppercase">Description</h4>
                                            <button
                                                type="button"
                                                onClick={handleGenerateTaskSummary}
                                                disabled={isSummarizingTask}
                                                className="text-xs text-purple-700 hover:text-purple-900 font-semibold flex items-center gap-1 transition-colors"
                                            >
                                                {isSummarizingTask ? (
                                                    <><Loader2 size={12} className="animate-spin" /> Summarizing...</>
                                                ) : (
                                                    <><Sparkles size={12} /> AI Summarize</>
                                                )}
                                            </button>
                                        </div>
                                        {aiSummary && (
                                            <div className="mb-3 p-3 bg-purple-50 border border-purple-200 rounded-lg text-xs text-purple-900 flex items-start gap-2 shadow-sm animate-in fade-in">
                                                <Sparkles size={16} className="text-purple-600 shrink-0 mt-0.5" />
                                                <div className="flex-1">
                                                    <span className="font-bold block mb-0.5">AI Executive Summary</span>
                                                    <p className="leading-relaxed">{aiSummary}</p>
                                                </div>
                                                <button onClick={() => setAiSummary(null)} className="text-purple-400 hover:text-purple-700">
                                                    <X size={14} />
                                                </button>
                                            </div>
                                        )}
                                        <RichTextEditor
                                            value={selectedTask.description || ''}
                                            onChange={(val) => handleUpdateTask(selectedTask.id, { description: val })}
                                            members={project?.members_details || []}
                                            placeholder="Add a detailed description (Markdown supported)..."
                                        />
                                    </div>

                                    {/* Subtasks / Checklist */}
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 className="text-xs font-semibold text-[#697180] uppercase">Subtasks</h4>
                                            {selectedTask.subtasks?.length > 0 && (
                                                <span className="text-xs text-[#697180]">
                                                    {Math.round((selectedTask.subtasks.filter(t => t.status === 'DONE').length / selectedTask.subtasks.length) * 100)}% Done
                                                </span>
                                            )}
                                        </div>

                                        {/* Progress Bar */}
                                        {selectedTask.subtasks?.length > 0 && (
                                            <div className="h-2 bg-[#EEF0F4] rounded-full mb-3 overflow-hidden">
                                                <div
                                                    className="h-full bg-[#3B54D6] transition-all duration-300"
                                                    style={{ width: `${(selectedTask.subtasks.filter(t => t.status === 'DONE').length / selectedTask.subtasks.length) * 100}%` }}
                                                />
                                            </div>
                                        )}

                                        <div className="space-y-2 mb-3">
                                            {selectedTask.subtasks?.map(sub => (
                                                <div key={sub.id} className="flex items-center gap-3 p-2 hover:bg-[#F6F7F9] rounded group transition-colors">
                                                    <input
                                                        type="checkbox"
                                                        checked={sub.status === 'DONE'}
                                                        onChange={() => handleToggleSubtaskStatus(sub.id, sub.status)}
                                                        className="w-4 h-4 rounded border-gray-300 text-[#3B54D6] focus:ring-[#3B54D6]"
                                                    />
                                                    <span className={`flex-1 text-sm ${sub.status === 'DONE' ? 'line-through text-[#697180]' : 'text-[#1B1F27]'}`}>
                                                        {sub.title}
                                                    </span>
                                                    <button onClick={() => handleDeleteCard(sub.id)} className="opacity-0 group-hover:opacity-100 text-[#697180] hover:text-red-600 transition-opacity">
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>

                                        {showSubtaskInput ? (
                                            <div className="mb-2">
                                                <input
                                                    autoFocus
                                                    type="text"
                                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                                    placeholder="Enter subtask title..."
                                                    value={newSubtaskTitle}
                                                    onChange={e => setNewSubtaskTitle(e.target.value)}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter') handleAddSubtask();
                                                        if (e.key === 'Escape') setShowSubtaskInput(false);
                                                    }}
                                                />
                                                <div className="flex gap-2 mt-2">
                                                    <button onClick={handleAddSubtask} className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-bold hover:bg-[#026AA7]">Add</button>
                                                    <button onClick={() => setShowSubtaskInput(false)} className="px-3 py-1.5 text-[#1B1F27] hover:bg-[#EEF0F4] rounded text-xs font-bold">Cancel</button>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-2">
                                                <button
                                                    onClick={() => setShowSubtaskInput(true)}
                                                    className="px-3 py-1.5 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded text-sm font-medium transition-colors"
                                                >
                                                    Add an item
                                                </button>
                                                <button
                                                    onClick={handleAiBreakdownSubtasks}
                                                    disabled={isAiBreakingDown}
                                                    className="px-3 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded text-sm font-medium transition-all shadow-sm flex items-center gap-1.5"
                                                    title="Automatically generate subtasks with AI"
                                                >
                                                    {isAiBreakingDown ? (
                                                        <>
                                                            <Loader2 size={14} className="animate-spin" />
                                                            <span>Generating Subtasks...</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Sparkles size={14} />
                                                            <span>AI Breakdown</span>
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* In-Task Checklist Items */}
                                    <div className="pt-2">
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 className="text-xs font-semibold text-[#697180] uppercase flex items-center gap-1.5">
                                                <CheckSquare size={13} /> Checklist
                                            </h4>
                                            {checklistItems.length > 0 && (
                                                <span className="text-xs text-[#697180]">
                                                    {checklistItems.filter(i => i.is_completed).length}/{checklistItems.length} ({Math.round((checklistItems.filter(i => i.is_completed).length / checklistItems.length) * 100)}%)
                                                </span>
                                            )}
                                        </div>

                                        {checklistItems.length > 0 && (
                                            <div className="h-1.5 bg-[#EEF0F4] rounded-full mb-3 overflow-hidden">
                                                <div
                                                    className="h-full bg-emerald-500 transition-all duration-300"
                                                    style={{ width: `${(checklistItems.filter(i => i.is_completed).length / checklistItems.length) * 100}%` }}
                                                />
                                            </div>
                                        )}

                                        <div className="space-y-1.5 mb-2">
                                            {checklistItems.map(item => (
                                                <div key={item.id} className="flex items-center gap-3 p-1.5 hover:bg-[#F6F7F9] rounded group transition-colors">
                                                    <input
                                                        type="checkbox"
                                                        checked={item.is_completed}
                                                        onChange={() => handleToggleChecklistItem(item.id)}
                                                        className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                                    />
                                                    <span className={`flex-1 text-sm ${item.is_completed ? 'line-through text-[#697180]' : 'text-[#1B1F27]'}`}>
                                                        {item.text}
                                                    </span>
                                                    <button
                                                        onClick={() => handleDeleteChecklistItem(item.id)}
                                                        className="opacity-0 group-hover:opacity-100 text-[#697180] hover:text-red-600 transition-opacity p-1"
                                                        title="Delete item"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                className="flex-1 px-3 py-1.5 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] bg-white"
                                                placeholder="Add a checklist item..."
                                                value={newChecklistText}
                                                onChange={e => setNewChecklistText(e.target.value)}
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') handleAddChecklistItem();
                                                }}
                                            />
                                            <button
                                                onClick={handleAddChecklistItem}
                                                disabled={!newChecklistText.trim()}
                                                className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-bold hover:bg-[#026AA7] disabled:opacity-50 transition"
                                            >
                                                Add
                                            </button>
                                        </div>
                                    </div>

                                    {/* Dependencies */}
                                    <div>
                                        <h4 className="text-xs font-semibold text-[#697180] uppercase mb-2">Dependencies</h4>
                                        <div className="space-y-2 mb-3">
                                            {selectedTask.dependencies_details?.map(dep => (
                                                <div key={dep.id} className="flex items-center gap-3 p-2 bg-white border border-[#E3E6EB] rounded text-sm group hover:border-[#CF4E42] transition-colors">
                                                    <GitMerge size={14} className="text-[#CF4E42]" />
                                                    <div className="flex-1 min-w-0">
                                                        <p className="font-medium text-[#1B1F27] truncate">{dep.title}</p>
                                                        <p className="text-[10px] text-[#697180] uppercase">{dep.status.replace('_', ' ')}</p>
                                                    </div>
                                                    <button
                                                        onClick={() => handleRemoveDependency(dep.id)}
                                                        className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-50 text-[#697180] hover:text-[#CF4E42] rounded transition-all"
                                                    >
                                                        <X size={14} />
                                                    </button>
                                                </div>
                                            ))}

                                            {selectedTask.dependents_details?.length > 0 && (
                                                <div className="pt-2">
                                                    <p className="text-[10px] font-bold text-[#697180] uppercase mb-2 italic">Blocking these tasks:</p>
                                                    {selectedTask.dependents_details.map(dep => (
                                                        <div key={dep.id} className="flex items-center gap-2 p-1.5 opacity-70">
                                                            <GitMerge size={12} className="text-[#2F9E63] rotate-180" />
                                                            <span className="text-xs text-[#1B1F27] truncate">{dep.title}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        {showDependencyInput ? (
                                            <div className="bg-white border border-[#E3E6EB] rounded p-2 animate-in fade-in slide-in-from-top-1">
                                                <input
                                                    autoFocus
                                                    type="text"
                                                    className="w-full px-3 py-1.5 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] mb-2"
                                                    placeholder="Search tasks in this board..."
                                                    value={dependencySearch}
                                                    onChange={e => setDependencySearch(e.target.value)}
                                                />
                                                <div className="max-h-32 overflow-y-auto mb-2 custom-scrollbar">
                                                    {tasks
                                                        .filter(t =>
                                                            t.id !== selectedTask.id &&
                                                            !selectedTask.dependencies?.includes(t.id) &&
                                                            t.title.toLowerCase().includes(dependencySearch.toLowerCase())
                                                        )
                                                        .map(t => (
                                                            <button
                                                                key={t.id}
                                                                onClick={() => handleAddDependency(t.id)}
                                                                className="w-full text-left px-2 py-1.5 text-xs text-[#1B1F27] hover:bg-[#F6F7F9] rounded flex items-center justify-between"
                                                            >
                                                                <span className="truncate">{t.title}</span>
                                                                <span className="text-[10px] text-[#697180] uppercase shrink-0 ml-2">{t.status}</span>
                                                            </button>
                                                        ))}
                                                </div>
                                                <button onClick={() => setShowDependencyInput(false)} className="text-xs text-[#697180] hover:underline">Cancel</button>
                                            </div>
                                        ) : (
                                            <button
                                                onClick={() => setShowDependencyInput(true)}
                                                className="px-3 py-1.5 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded text-sm font-medium transition-colors flex items-center gap-2"
                                            >
                                                <Plus size={14} /> Add dependency
                                            </button>
                                        )}
                                    </div>

                                    {/* Activity */}
                                    <div>
                                        <h4 className="text-xs font-semibold text-[#697180] uppercase mb-3">Activity</h4>
                                        <div className="flex gap-2 mb-3">
                                            <div className="w-8 h-8 rounded-full bg-[#E3E6EB] flex items-center justify-center text-xs font-semibold shrink-0">
                                                {user.username[0].toUpperCase()}
                                            </div>
                                            <input
                                                type="text"
                                                placeholder="Write a comment... (Type @username to mention a teammate)"
                                                className="flex-1 px-3 py-2 bg-white border border-[#E3E6EB] rounded text-sm outline-none hover:border-[#3B54D6] focus:border-[#3B54D6]"
                                                value={newComment}
                                                onChange={(e) => setNewComment(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && handlePostComment()}
                                            />
                                        </div>
                                        <div className="space-y-4">
                                            {[...comments.filter(c => !c.parent).map(c => ({ ...c, type: 'comment' })), ...auditLogs.map(a => ({ ...a, type: 'audit', created_at: a.timestamp }))]
                                                .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
                                                .map((item, i) => {
                                                    const replies = item.type === 'comment'
                                                        ? comments.filter(r => r.parent === item.id).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
                                                        : [];
                                                    return (
                                                    <div key={item.type === 'comment' ? `c-${item.id}` : `a-${i}`} className="flex gap-2">
                                                        <div className="w-8 h-8 rounded-full bg-[#E3E6EB] flex items-center justify-center text-xs font-semibold shrink-0">
                                                            {item.user_details?.username[0].toUpperCase() || 'S'}
                                                        </div>
                                                        <div className="flex-1">
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <span className="text-sm font-semibold text-[#1B1F27]">{item.user_details?.username || 'System'}</span>
                                                                <span className="text-xs text-[#697180]">
                                                                    {new Date(item.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                                                </span>
                                                            </div>
                                                            {item.type === 'comment' ? (
                                                                <div>
                                                                    <div className="bg-white p-2 rounded text-sm text-[#1B1F27] border border-[#E3E6EB]">{item.text}</div>
                                                                    <div className="mt-1 flex items-center gap-3">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setReplyingTo(replyingTo === item.id ? null : item.id);
                                                                                setReplyText('');
                                                                            }}
                                                                            className="text-[11px] font-semibold text-[#697180] hover:text-[#3B54D6]"
                                                                        >
                                                                            {replyingTo === item.id ? 'Cancel' : `Reply${replies.length > 0 ? ` (${replies.length})` : ''}`}
                                                                        </button>
                                                                    </div>

                                                                    {replies.length > 0 && (
                                                                        <div className="mt-2 pl-3 border-l-2 border-[#E3E6EB] space-y-2">
                                                                            {replies.map(reply => (
                                                                                <div key={reply.id} className="flex gap-2">
                                                                                    <div className="w-6 h-6 rounded-full bg-[#E3E6EB] flex items-center justify-center text-[10px] font-semibold shrink-0">
                                                                                        {reply.user_details?.username?.[0]?.toUpperCase() || 'U'}
                                                                                    </div>
                                                                                    <div className="flex-1">
                                                                                        <div className="flex items-center gap-2 mb-0.5">
                                                                                            <span className="text-xs font-semibold text-[#1B1F27]">{reply.user_details?.username}</span>
                                                                                            <span className="text-[10px] text-[#697180]">
                                                                                                {new Date(reply.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                                                                            </span>
                                                                                        </div>
                                                                                        <div className="bg-[#F6F7F9] p-2 rounded text-xs text-[#1B1F27] border border-[#E3E6EB]">{reply.text}</div>
                                                                                    </div>
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    )}

                                                                    {replyingTo === item.id && (
                                                                        <div className="mt-2 pl-3 border-l-2 border-[#3B54D6] flex gap-2">
                                                                            <input
                                                                                type="text"
                                                                                placeholder={`Reply to ${item.user_details?.username}...`}
                                                                                className="flex-1 px-2.5 py-1.5 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                                                value={replyText}
                                                                                onChange={(e) => setReplyText(e.target.value)}
                                                                                onKeyDown={(e) => e.key === 'Enter' && handlePostComment(item.id)}
                                                                                autoFocus
                                                                            />
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handlePostComment(item.id)}
                                                                                disabled={!replyText.trim()}
                                                                                className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-semibold hover:bg-[#4A62E0] disabled:opacity-50"
                                                                            >
                                                                                Reply
                                                                            </button>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <div className="text-xs text-[#697180]">
                                                                    <span className="font-bold">{item.action.replace('_', ' ')}:</span>
                                                                    <ul className="mt-1 space-y-1">
                                                                        {Object.entries(item.details || {}).map(([field, delta]) => (
                                                                            <li key={field}>
                                                                                Changed <span className="font-medium text-[#1B1F27]">{field}</span> from <span className="italic">"{delta.old}"</span> to <span className="italic">"{delta.new}"</span>
                                                                            </li>
                                                                        ))}
                                                                    </ul>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                    );
                                                })}
                                        </div>
                                    </div>
                                </div>

                                {/* Sidebar */}
                                <div className="w-44 space-y-2 shrink-0">
                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2">Actions</p>
                                    <button
                                        onClick={async () => {
                                            try {
                                                await api.post(`/projects/tasks/${selectedTask.id}/toggle_watch/`);
                                                fetchProjectDetails();
                                            } catch (e) { }
                                        }}
                                        className={`w-full text-left px-3 py-2 ${selectedTask.is_watching ? 'bg-[#F0EDFB] text-[#443B8E]' : 'bg-[#EEF0F4] text-[#1B1F27]'} hover:opacity-80 rounded text-sm font-medium flex items-center gap-2 transition-all`}
                                    >
                                        <Star size={14} className={selectedTask.is_watching ? 'fill-[#443B8E]' : ''} />
                                        {selectedTask.is_watching ? 'Watching' : 'Watch'}
                                    </button>
                                    <div className="h-4" />
                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2">Add to card</p>
                                    <button
                                        onClick={() => setShowMembersModal(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <Users size={14} /> Members
                                    </button>
                                    <button
                                        onClick={() => setShowLabelsModal(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <Tag size={14} /> Labels
                                    </button>
                                    <button
                                        onClick={() => setShowDatesModal(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <Clock size={14} /> Dates
                                    </button>
                                    <button
                                        onClick={() => handleDeleteCard(selectedTask.id)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#CF4E42] hover:text-white rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2 transition-colors mt-4"
                                    >
                                        <X size={14} /> Delete Card
                                    </button>
                                    <button
                                        onClick={() => handleDuplicateTask(selectedTask.id)}
                                        disabled={isDuplicatingTask}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2 transition-colors"
                                    >
                                        <Copy size={14} /> {isDuplicatingTask ? 'Duplicating...' : 'Duplicate Card'}
                                    </button>
                                    <button
                                        onClick={() => setShowAttachmentModal(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <Paperclip size={14} /> Attachment
                                    </button>
                                    <button
                                        onClick={() => setShowSubtaskInput(true)}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                    >
                                        <CheckSquare size={14} /> Checklist
                                    </button>

                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2 pt-4">Milestone</p>
                                    <select
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] outline-none appearance-none cursor-pointer"
                                        value={selectedTask.milestone || ''}
                                        onChange={(e) => handleUpdateTask(selectedTask.id, { milestone: e.target.value || null })}
                                    >
                                        <option value="">No Milestone</option>
                                        {project.milestones?.map(m => (
                                            <option key={m.id} value={m.id}>{m.name}</option>
                                        ))}
                                    </select>

                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2 pt-4">Recurrence</p>
                                    <div className="flex flex-col gap-1">
                                        <div className="flex items-center gap-2 px-3 py-1 bg-[#EEF0F4] rounded text-sm mb-1">
                                            <input
                                                type="checkbox"
                                                checked={selectedTask.is_recurring}
                                                onChange={(e) => handleUpdateTask(selectedTask.id, { is_recurring: e.target.checked })}
                                                className="w-3 h-3 rounded border-gray-300 text-[#3B54D6]"
                                            />
                                            <span className="text-[#1B1F27] text-xs font-medium">Auto-repeat</span>
                                        </div>
                                        {selectedTask.is_recurring && (
                                            <select
                                                className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] outline-none appearance-none cursor-pointer"
                                                value={selectedTask.recurrence_rule || ''}
                                                onChange={(e) => handleUpdateTask(selectedTask.id, { recurrence_rule: e.target.value })}
                                            >
                                                <option value="">Select frequency...</option>
                                                <option value="DAILY">Daily</option>
                                                <option value="WEEKLY">Weekly</option>
                                                <option value="MONTHLY">Monthly</option>
                                            </select>
                                        )}
                                    </div>

                                    <p className="text-xs font-semibold text-[#697180] uppercase mb-2 pt-2">Actions</p>
                                    <button
                                        onClick={async () => {
                                            try {
                                                const res = await api.post('/projects/task-templates/', {
                                                    name: selectedTask.title,
                                                    description: selectedTask.description || '',
                                                    priority: selectedTask.priority || 'MEDIUM',
                                                    issue_type: selectedTask.issue_type || 'TASK',
                                                });
                                                setTaskTemplates(prev => [res.data, ...prev]);
                                                showToast('Saved as Task Template!', 'success');
                                            } catch (e) { showToast('Failed to save template', 'error'); }
                                        }}
                                        className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2 mb-2"
                                    >
                                        <BookmarkPlus size={14} /> Save as Template
                                    </button>
                                    {activeTimer?.task === selectedTask.id && (
                                        <div className="bg-blue-50 p-3 rounded border border-blue-100 flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-2">
                                                <div className="w-2 h-2 rounded-full bg-[#3B54D6] animate-pulse" />
                                                <span className="text-xs font-bold text-[#3B54D6] uppercase">Timer Running</span>
                                            </div>
                                            <span className="text-lg font-mono font-bold text-[#3B54D6]">{formatTime(elapsedTime)}</span>
                                        </div>
                                    )}
                                    {activeTimer?.task === selectedTask.id ? (
                                        <button
                                            onClick={stopTimer}
                                            className="w-full text-left px-3 py-2 bg-[#CF4E42] hover:bg-[#CF513D] text-white rounded text-sm font-medium flex items-center gap-2"
                                        >
                                            <Clock size={14} /> Stop Timer
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => startTimer(selectedTask.id)}
                                            className="w-full text-left px-3 py-2 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] flex items-center gap-2"
                                        >
                                            <Clock size={14} /> Start Timer
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* CSV import modal */}
            {showImportModal && (
                <div className="fixed inset-0 z-50 bg-[#14181D]/50 backdrop-blur-sm flex items-center justify-center p-6" onClick={() => setShowImportModal(false)}>
                    <div className="bg-white rounded-lg w-full max-w-lg shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
                        <form onSubmit={handleImportCsv}>
                            <div className="px-5 h-12 border-b border-[#E3E6EB] flex items-center justify-between">
                                <h3 className="text-[14px] font-semibold flex items-center gap-2"><Upload size={15} /> Import tasks from CSV</h3>
                                <button type="button" onClick={() => setShowImportModal(false)} className="p-1 rounded hover:bg-[#F6F7F9] text-[#697180]">
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="p-5 space-y-4">
                                <p className="text-[12.5px] text-[#4B5563]">
                                    Add tasks to <strong>{project.name}</strong>. The file needs a title column.
                                    Columns named Summary, Card or Name also work, so Jira and Trello exports import as they are.
                                    A row is skipped only when its title, description and due date all match a task already in this project, so the same file is safe to import twice.
                                </p>
                                <p className="text-[11.5px] text-[#697180]">
                                    Optional columns: description, status, priority, issue type, due date, start date, assignee (email or username), story points.
                                </p>

                                <input
                                    type="file"
                                    accept=".csv,text/csv"
                                    onChange={(e) => { setImportFile(e.target.files?.[0] || null); setImportResult(null); }}
                                    className="block w-full text-[12.5px] text-[#4B5563] file:mr-3 file:px-3 file:py-1.5 file:rounded file:border-0 file:bg-[#EEF0F4] file:text-[#1B1F27] file:text-[12px] file:font-medium hover:file:bg-[#E3E6EB]"
                                />

                                {importResult && (
                                    <div className="rounded border border-[#E3E6EB] bg-[#F6F7F9] p-3 text-[12px] text-[#4B5563]">
                                        <p><strong>{importResult.imported}</strong> imported, <strong>{importResult.skipped}</strong> skipped.</p>
                                        {importResult.duplicates?.length > 0 && (
                                            <div className="mt-2">
                                                <p className="font-medium">Already in the project:</p>
                                                <ul className="mt-1 space-y-1 max-h-32 overflow-y-auto text-[11.5px]">
                                                    {importResult.duplicates.map((item) => (
                                                        <li key={item.row}>row {item.row}: {item.title}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                        {importResult.errors?.length > 0 && (
                                            <ul className="mt-2 space-y-1 max-h-32 overflow-y-auto text-[11.5px] text-[#8A3B32]">
                                                {importResult.errors.map((error, index) => <li key={index}>{error}</li>)}
                                            </ul>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="px-5 h-14 border-t border-[#E3E6EB] flex items-center justify-end gap-2">
                                <button type="button" onClick={() => setShowImportModal(false)} className="btn btn-ghost">Close</button>
                                <button type="submit" disabled={!importFile || isImporting} className="btn btn-primary disabled:opacity-50">
                                    {isImporting ? 'Importing…' : 'Import'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Share Modal (Redesigned) */}
            {
                showShareModal && (
                    <div className="fixed inset-0 z-50 bg-[#14181D]/50 backdrop-blur-sm flex items-center justify-center p-6" onClick={() => setShowShareModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-lg shadow-2xl overflow-hidden animate-scale-in" onClick={(e) => e.stopPropagation()}>
                            <div className="bg-gradient-to-r from-[#3B54D6] to-[#026AA7] p-6 text-white">
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="text-[16px] font-semibold flex items-center gap-2"><Share2 size={20} /> Share Board</h3>
                                    <button onClick={() => setShowShareModal(false)} className="p-1 hover:bg-white/20 rounded-full transition-colors"><X size={20} /></button>
                                </div>
                                <p className="text-blue-100 text-sm">Collaborate with your team on <strong>{project.name}</strong></p>
                            </div>

                            <div className="p-6">
                                <form onSubmit={handleShareBoard} className="flex gap-2 mb-6">
                                    <input
                                        type="email"
                                        placeholder="Enter email address"
                                        className="flex-1 px-4 py-2 border-2 border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] transition-colors"
                                        value={shareEmail}
                                        onChange={(e) => setShareEmail(e.target.value)}
                                        required
                                    />
                                    <button
                                        type="submit"
                                        className="px-6 py-2 bg-[#3B54D6] text-white rounded-lg hover:bg-[#026AA7] transition-colors text-sm font-bold shadow-md hover:shadow-lg"
                                    >
                                        Invite
                                    </button>
                                </form>

                                <div className="flex items-center justify-between p-4 bg-[#F6F7F9] rounded-lg mb-6 border border-[#E3E6EB]">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 bg-white rounded-full shadow-sm">
                                            <Share2 size={16} className="text-[#3B54D6]" />
                                        </div>
                                        <div>
                                            <p className="text-xs font-bold text-[#697180] uppercase">Public Link</p>
                                            <p className="text-sm text-[#1B1F27] font-medium truncate max-w-[200px]">{window.location.href}</p>
                                        </div>
                                    </div>
                                    <button onClick={copyShareLink} className="text-[#3B54D6] text-sm font-bold hover:underline">
                                        Copy Link
                                    </button>
                                </div>

                                <div>
                                    <h4 className="text-xs font-bold text-[#697180] uppercase mb-4">Board Members</h4>
                                    <div className="space-y-3 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                                        {project.members_details?.map((member, i) => (
                                            <div key={i} className="flex items-center gap-3 p-2 hover:bg-[#F6F7F9] rounded-lg transition-colors group">
                                                <div className="w-10 h-10 rounded-full bg-[#E3E6EB] flex items-center justify-center text-sm font-bold text-[#1B1F27] group-hover:bg-white group-hover:shadow-sm transition-all border-2 border-white">
                                                    {member.username?.[0]?.toUpperCase()}
                                                </div>
                                                <div className="flex-1">
                                                    <p className="text-sm font-bold text-[#1B1F27]">{member.username}</p>
                                                    <p className="text-xs text-[#697180]">{member.email}</p>
                                                </div>
                                                <span className="px-2 py-1 bg-[#EEF0F4] text-xs font-bold text-[#697180] rounded">
                                                    {memberRoleValue(member.id).charAt(0) + memberRoleValue(member.id).slice(1).toLowerCase()}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* Milestone Modal */}
            {
                isRoadmapModalOpen && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">New Milestone</h3>
                                <button onClick={() => setIsRoadmapModalOpen(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateMilestone} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Title</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newMilestone.name}
                                        onChange={e => setNewMilestone({ ...newMilestone, name: e.target.value })}
                                        placeholder="e.g. Beta Launch"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Due Date</label>
                                    <input
                                        required
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newMilestone.due_date}
                                        onChange={e => setNewMilestone({ ...newMilestone, due_date: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[100px]"
                                        value={newMilestone.description}
                                        onChange={e => setNewMilestone({ ...newMilestone, description: e.target.value })}
                                        placeholder="What does this milestone achieve?"
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#026AA7] transition-colors">
                                        Create Milestone
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            {/* Members Modal */}
            {
                showMembersModal && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6 bg-black/40 backdrop-blur-xs" onClick={() => setShowMembersModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-sm p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-[#697180] uppercase">
                                    {selectedTask ? 'Assign Members' : 'Project Members'}
                                </h3>
                                <button onClick={() => setShowMembersModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded">
                                    <X size={16} className="text-[#697180]" />
                                </button>
                            </div>
                            <input
                                type="text"
                                placeholder="Search members..."
                                value={memberSearchQuery}
                                onChange={(e) => setMemberSearchQuery(e.target.value)}
                                className="w-full px-3 py-2 mb-3 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                            />
                            <div className="space-y-1 max-h-64 overflow-y-auto custom-scrollbar">
                                {allUsers
                                    .filter(u => u.username.toLowerCase().includes(memberSearchQuery.toLowerCase()))
                                    .map((member) => {
                                        const isProjectMember = project.members?.includes(member.id);
                                        const isCreator = String(member.id) === String(project.created_by);
                                        const isAssigned = selectedTask ? (
                                            (selectedTask.assignees_details && selectedTask.assignees_details.some(a => a.id === member.id)) ||
                                            (selectedTask.assignees && selectedTask.assignees.some(a => (typeof a === 'object' ? a.id : a) === member.id)) ||
                                            selectedTask.assigned_to === member.id
                                        ) : false;

                                        return (
                                            <div
                                                key={member.id}
                                                className={`flex items-center gap-2 p-2 rounded transition-colors ${isAssigned ? 'bg-[#EAEDFB]' : 'hover:bg-[#F6F7F9]'
                                                    }`}
                                            >
                                                <div className="w-8 h-8 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-xs font-semibold">
                                                    {member.username?.[0]?.toUpperCase()}
                                                </div>
                                                <div className="flex-1 min-w-0 text-left">
                                                    <p className="text-sm text-[#1B1F27] truncate">{member.username}</p>
                                                    {isProjectMember && !selectedTask && <p className="text-[10px] text-[#00875A] font-bold uppercase">Member</p>}
                                                </div>
                                                {selectedTask ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleAssignee(member.id)}
                                                        className={`px-2 py-1 rounded text-xs font-bold ${isAssigned ? 'text-[#3B54D6]' : 'text-[#697180] hover:bg-[#EEF0F4]'}`}
                                                    >
                                                        {isAssigned ? '✓' : 'Add'}
                                                    </button>
                                                ) : isProjectMember ? (
                                                    canManageProjectMembers && !isCreator ? (
                                                        <div className="flex items-center gap-1">
                                                            <select
                                                                value={memberRoleValue(member.id)}
                                                                onChange={(e) => handleSetMemberRole(member.id, e.target.value)}
                                                                className="px-1.5 py-1 bg-white border border-[#E3E6EB] rounded text-[11px] font-bold text-[#1B1F27] outline-none focus:border-[#3B54D6] cursor-pointer"
                                                                title={`Role for ${member.username}`}
                                                            >
                                                                <option value="VIEWER">Viewer</option>
                                                                <option value="MEMBER">Member</option>
                                                                <option value="MANAGER">Manager</option>
                                                                <option value="ADMIN">Admin</option>
                                                            </select>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRemoveProjectMember(member)}
                                                                className="p-1 text-[#697180] hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                                                title={`Remove ${member.username}`}
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span className="px-2 py-1 bg-[#EEF0F4] text-[10px] font-bold text-[#697180] uppercase rounded">
                                                            {memberRoleValue(member.id)}
                                                        </span>
                                                    )
                                                ) : pendingMemberId === member.id ? (
                                                    <div className="flex items-center gap-1">
                                                        <select
                                                            value={newMemberRole}
                                                            onChange={(e) => setNewMemberRole(e.target.value)}
                                                            className="px-1.5 py-1 bg-white border border-[#E3E6EB] rounded text-[11px] font-bold text-[#1B1F27] outline-none focus:border-[#3B54D6] cursor-pointer"
                                                            title={`Role for ${member.username}`}
                                                        >
                                                            <option value="VIEWER">Viewer</option>
                                                            <option value="MEMBER">Member</option>
                                                            <option value="MANAGER">Manager</option>
                                                            <option value="ADMIN">Admin</option>
                                                        </select>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleAssignMember(member.id, newMemberRole)}
                                                            className="px-2 py-1 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-[11px] font-bold rounded"
                                                        >
                                                            Add
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => { setPendingMemberId(null); setNewMemberRole('MEMBER'); }}
                                                            className="p-1 text-[#697180] hover:bg-[#EEF0F4] rounded"
                                                            title="Cancel"
                                                        >
                                                            <X size={12} />
                                                        </button>
                                                    </div>
                                                ) : canManageProjectMembers ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => { setPendingMemberId(member.id); setNewMemberRole('MEMBER'); }}
                                                        className="px-2 py-1 text-[11px] font-bold text-[#3B54D6] hover:bg-[#EAEDFB] rounded"
                                                    >
                                                        Add
                                                    </button>
                                                ) : null}
                                            </div>
                                        );
                                    })}
                            </div>
                            {selectedTask && (
                                <div className="mt-4 pt-3 border-t border-[#E3E6EB] flex justify-end">
                                    <button
                                        type="button"
                                        onClick={() => setShowMembersModal(false)}
                                        className="px-4 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-xs font-bold rounded transition"
                                    >
                                        Done
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                )
            }

            {/* Labels Modal */}
            {
                showLabelsModal && selectedTask && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6 bg-black/40 backdrop-blur-xs" onClick={() => setShowLabelsModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-sm p-4 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto custom-scrollbar" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-semibold text-[#697180] uppercase">Labels & Tags</h3>
                                <button onClick={() => setShowLabelsModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded">
                                    <X size={16} className="text-[#697180]" />
                                </button>
                            </div>

                            {/* Tags in Labels Modal */}
                            <div>
                                <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-2">Task Tags</h4>
                                {availableTags.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5 mb-3">
                                        {availableTags.map(tag => {
                                            const isSelected = (selectedTask.tags_details && selectedTask.tags_details.some(t => t.id === tag.id)) ||
                                                (selectedTask.tags && selectedTask.tags.some(t => (typeof t === 'object' ? t.id : t) === tag.id));

                                            return (
                                                <button
                                                    key={tag.id}
                                                    type="button"
                                                    onClick={() => handleToggleTaskTag(selectedTask.id, tag.id)}
                                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition-all border ${
                                                        isSelected
                                                            ? 'text-white border-transparent shadow-xs'
                                                            : 'bg-white text-[#4B5563] border-[#E3E6EB] hover:border-[#3B54D6]'
                                                    }`}
                                                    style={isSelected ? { backgroundColor: tag.color || '#3B54D6' } : {}}
                                                >
                                                    {isSelected && <Check size={11} />}
                                                    <span>{tag.name}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p className="text-xs text-[#697180] italic mb-2">No tags available yet.</p>
                                )}

                                {/* Inline Create New Tag in Modal */}
                                <div className="p-2.5 bg-[#FBFBFC] border border-[#E3E6EB] rounded-md space-y-2">
                                    <p className="text-[11px] font-bold text-[#1B1F27]">Create Tag</p>
                                    <input
                                        type="text"
                                        placeholder="New tag name..."
                                        value={newTagName}
                                        onChange={(e) => setNewTagName(e.target.value)}
                                        className="w-full px-2.5 py-1 text-xs bg-white border border-[#E3E6EB] rounded outline-none focus:border-[#3B54D6]"
                                    />
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        {PRESET_TAG_COLORS.map(color => (
                                            <button
                                                key={color}
                                                type="button"
                                                onClick={() => setNewTagColor(color)}
                                                className={`w-5 h-5 rounded-full transition-transform flex items-center justify-center text-white ${
                                                    newTagColor === color ? 'scale-110 ring-2 ring-offset-1 ring-[#3B54D6]' : 'hover:scale-105'
                                                }`}
                                                style={{ backgroundColor: color }}
                                            >
                                                {newTagColor === color && <Check size={10} />}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="flex justify-end pt-1">
                                        <button
                                            type="button"
                                            disabled={isCreatingTag || !newTagName.trim()}
                                            onClick={handleCreateInlineTag}
                                            className="px-2.5 py-1 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-xs font-bold rounded disabled:opacity-50 transition"
                                        >
                                            {isCreatingTag ? 'Creating...' : 'Create'}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Priority in Labels Modal */}
                            <div className="pt-2 border-t border-[#E3E6EB]">
                                <h4 className="text-xs font-bold text-[#697180] uppercase tracking-wider mb-2">Priority</h4>
                                <div className="space-y-1.5">
                                    {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((priority) => (
                                        <button
                                            key={priority}
                                            type="button"
                                            onClick={() => handleUpdatePriority(priority)}
                                            className="w-full flex items-center gap-3 p-2 rounded hover:opacity-90 transition-opacity text-white font-medium text-xs shadow-xs"
                                            style={{ backgroundColor: getPriorityColor(priority) }}
                                        >
                                            <span>{priority}</span>
                                            {selectedTask.priority === priority && <span className="ml-auto">✓</span>}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* Dates Modal */}
            {
                showDatesModal && selectedTask && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" onClick={() => setShowDatesModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-sm p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-[#697180] uppercase">Dates</h3>
                                <button onClick={() => setShowDatesModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded">
                                    <X size={16} className="text-[#697180]" />
                                </button>
                            </div>
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-xs font-semibold text-[#697180] mb-1 uppercase tracking-wider">Start Date</label>
                                    <input
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={tempStartDate || (selectedTask.start_date ? selectedTask.start_date.split('T')[0] : '')}
                                        onChange={(e) => setTempStartDate(e.target.value)}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-[#697180] mb-1 uppercase tracking-wider">Due Date</label>
                                    <input
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={tempDueDate || (selectedTask.due_date ? selectedTask.due_date.split('T')[0] : '')}
                                        onChange={(e) => setTempDueDate(e.target.value)}
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={handleUpdateDates}
                                        className="flex-1 px-4 py-2 bg-[#3B54D6] text-white rounded hover:bg-[#026AA7] transition-colors text-sm font-bold"
                                    >
                                        Save Dates
                                    </button>
                                    {(selectedTask.due_date || selectedTask.start_date) && (
                                        <button
                                            onClick={() => {
                                                handleUpdateTask(selectedTask.id, { due_date: null, start_date: null });
                                                setShowDatesModal(false);
                                                setTempDueDate('');
                                                setTempStartDate('');
                                            }}
                                            className="px-4 py-2 bg-[#EEF0F4] text-[#1B1F27] rounded hover:bg-[#FBEAE7] hover:text-[#9E3523] transition-colors text-sm font-bold"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* Attachment Modal */}
            {
                showAttachmentModal && selectedTask && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" onClick={() => setShowAttachmentModal(false)}>
                        <div className="bg-white rounded-lg w-full max-w-md p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-[#697180] uppercase">Attachments</h3>
                                <button onClick={() => setShowAttachmentModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded">
                                    <X size={16} className="text-[#697180]" />
                                </button>
                            </div>

                            {/* Upload Section */}
                            <div className="mb-4">
                                <label className="block text-xs font-semibold text-[#697180] mb-2">Upload File</label>
                                <div className="border-2 border-dashed border-[#E3E6EB] rounded-lg p-4 text-center hover:border-[#3B54D6] transition-colors">
                                    <input
                                        type="file"
                                        id="fileInput"
                                        className="hidden"
                                        onChange={(e) => setSelectedFile(e.target.files[0])}
                                    />
                                    <label htmlFor="fileInput" className="cursor-pointer">
                                        <Paperclip size={24} className="mx-auto text-[#697180] mb-2" />
                                        {selectedFile ? (
                                            <p className="text-sm text-[#1B1F27] font-medium">{selectedFile.name}</p>
                                        ) : (
                                            <p className="text-sm text-[#697180]">Click to browse or drag and drop</p>
                                        )}
                                    </label>
                                </div>
                                {selectedFile && (
                                    <button
                                        onClick={handleFileUpload}
                                        className="w-full mt-2 px-4 py-2 bg-[#3B54D6] text-white rounded hover:bg-[#026AA7] transition-colors text-sm font-medium"
                                    >
                                        Upload
                                    </button>
                                )}
                            </div>

                            {/* Existing Attachments */}
                            {attachments.length > 0 && (
                                <div>
                                    <label className="block text-xs font-semibold text-[#697180] uppercase mb-2">Current Attachments</label>
                                    <div className="space-y-2 max-h-48 overflow-y-auto">
                                        {attachments.map((att, i) => (
                                            <div key={i} className="flex items-center gap-3 p-2 bg-[#F6F7F9] rounded hover:bg-[#EEF0F4] transition-colors">
                                                <Paperclip size={16} className="text-[#697180]" />
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-sm text-[#1B1F27] truncate">{att.file_name || 'Attachment'}</p>
                                                    <p className="text-xs text-[#697180]">
                                                        {new Date(att.created_at).toLocaleDateString()}
                                                    </p>
                                                </div>
                                                <a
                                                    href={att.file}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[#3B54D6] hover:text-[#026AA7] text-sm"
                                                >
                                                    View
                                                </a>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )
            }

            {/* Background Modal */}
            {
                showBackgroundModal && (
                    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowBackgroundModal(false)}>
                        <div className="bg-white rounded w-full max-w-sm" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center justify-between p-4 border-b border-[#E3E6EB]">
                                <h3 className="font-semibold text-[#1B1F27]">Change Background</h3>
                                <button onClick={() => setShowBackgroundModal(false)} className="text-[#697180] hover:text-[#1B1F27]">
                                    <X size={20} />
                                </button>
                            </div>
                            <div className="p-4 grid grid-cols-3 gap-2">
                                {['#3B54D6', '#D29034', '#26794F', '#B04632', '#6B5285', '#CD5A91', '#00AECC', '#838C91', '#1B1F27'].map(color => (
                                    <button
                                        key={color}
                                        onClick={() => handleUpdateBackground(color)}
                                        className="h-16 rounded hover:opacity-90 transition-opacity relative"
                                        style={{ backgroundColor: color }}
                                    >
                                        {project.background_color === color && (
                                            <div className="absolute inset-0 flex items-center justify-center">
                                                <Check size={24} className="text-white" />
                                            </div>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                )
            }

            {/* Settings Modal */}
            {
                showSettingsModal && (
                    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowSettingsModal(false)}>
                        <div className="bg-white rounded w-full max-w-lg" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center justify-between p-4 border-b border-[#E3E6EB]">
                                <h3 className="font-semibold text-[#1B1F27]">Board Settings</h3>
                                <button onClick={() => setShowSettingsModal(false)} className="text-[#697180] hover:text-[#1B1F27]">
                                    <X size={20} />
                                </button>
                            </div>
                            <form onSubmit={handleUpdateProjectSettings} className="p-6 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Board Name</label>
                                    <input
                                        type="text"
                                        className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                        value={settingsForm.name}
                                        onChange={e => setSettingsForm({ ...settingsForm, name: e.target.value })}
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none h-24 resize-none"
                                        value={settingsForm.description}
                                        onChange={e => setSettingsForm({ ...settingsForm, description: e.target.value })}
                                    />
                                </div>

                                <div className="border-t border-[#E3E6EB] pt-4">
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-3">Board Columns</label>
                                    {project.custom_statuses?.length > 0 ? (
                                        <div className="space-y-2 mb-4">
                                            {project.custom_statuses.map((s, index) => (
                                                <div key={s.id} className="flex items-center gap-2 p-2 bg-[#F6F7F9] rounded">
                                                    <input
                                                        type="color"
                                                        value={s.color}
                                                        onChange={(e) => handleUpdateStatusField(s, { color: e.target.value })}
                                                        className="w-6 h-6 p-0.5 border border-[#E3E6EB] rounded bg-white cursor-pointer shrink-0"
                                                        title="Column colour"
                                                    />
                                                    <input
                                                        type="text"
                                                        key={`${s.id}-${s.name}`}
                                                        defaultValue={s.name}
                                                        onBlur={(e) => handleRenameStatus(s, e.target.value)}
                                                        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                                                        className="flex-1 min-w-0 px-1.5 py-1 border border-transparent hover:border-[#E3E6EB] focus:border-[#3B54D6] bg-transparent focus:bg-white rounded text-sm font-medium text-[#1B1F27] outline-none"
                                                        title="Rename this column"
                                                    />
                                                    <select
                                                        value={s.category}
                                                        onChange={(e) => handleUpdateStatusField(s, { category: e.target.value })}
                                                        className="px-1 py-1 text-[11px] border border-[#E3E6EB] rounded bg-white text-[#4B5563] outline-none focus:border-[#3B54D6]"
                                                        title="What reports count this column as"
                                                    >
                                                        <option value="TODO">To Do</option>
                                                        <option value="IN_PROGRESS">In Progress</option>
                                                        <option value="REVIEW">Review</option>
                                                        <option value="DONE">Done</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleMoveStatus(s, -1)}
                                                        disabled={index === 0}
                                                        className="px-1 text-[#697180] hover:text-[#1B1F27] disabled:opacity-30"
                                                        title="Move left"
                                                    >
                                                        ←
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleMoveStatus(s, 1)}
                                                        disabled={index === project.custom_statuses.length - 1}
                                                        className="px-1 text-[#697180] hover:text-[#1B1F27] disabled:opacity-30"
                                                        title="Move right"
                                                    >
                                                        →
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteStatus(s.id)}
                                                        className="p-1 text-[#697180] hover:text-red-500"
                                                        title="Delete this column"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="p-3 mb-4 bg-[#F6F7F9] border border-[#E3E6EB] rounded">
                                            <p className="text-xs text-[#4B5563] mb-2">
                                                This board uses the four built-in columns: To Do, In Progress, Ready for Review and Done.
                                                Make them editable to rename, recolor or reorder them, and to add your own.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={handleSeedDefaultStatuses}
                                                className="px-3 py-1.5 bg-white border border-[#E3E6EB] rounded text-xs font-bold text-[#3B54D6] hover:border-[#3B54D6]"
                                            >
                                                Make columns editable
                                            </button>
                                        </div>
                                    )}
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            placeholder="Status name..."
                                            className="flex-1 p-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newStatusName}
                                            onChange={e => setNewStatusName(e.target.value)}
                                        />
                                        <input
                                            type="color"
                                            className="w-10 h-10 p-1 border border-[#E3E6EB] rounded cursor-pointer"
                                            value={newStatusColor}
                                            onChange={e => setNewStatusColor(e.target.value)}
                                        />
                                        <select
                                            className="p-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] bg-white"
                                            value={newStatusCategory}
                                            onChange={e => setNewStatusCategory(e.target.value)}
                                            title="What this column means to reports"
                                        >
                                            <option value="TODO">To Do</option>
                                            <option value="IN_PROGRESS">In Progress</option>
                                            <option value="REVIEW">Review</option>
                                            <option value="DONE">Done</option>
                                        </select>
                                        <button
                                            type="button"
                                            onClick={handleCreateStatus}
                                            className="px-3 py-1 bg-[#EEF0F4] hover:bg-[#E3E6EB] rounded text-sm font-bold text-[#4B5563]"
                                        >
                                            Add
                                        </button>
                                    </div>
                                    <p className="text-[10px] text-[#697180] mt-2 italic">
                                        Renaming a column moves its cards with it. A column that still holds cards cannot be deleted.
                                    </p>
                                </div>

                                {/* Save as Template & Archive Actions */}
                                <div className="pt-4 border-t border-[#E3E6EB] flex items-center justify-between">
                                    <button
                                        type="button"
                                        onClick={handleSaveAsTemplate}
                                        disabled={isSavingTemplate}
                                        className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded text-xs font-semibold flex items-center gap-1.5 transition"
                                    >
                                        <Copy size={13} />
                                        <span>{isSavingTemplate ? 'Saving...' : 'Save as Template'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleToggleArchiveProject}
                                        className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition ${project?.is_archived ? 'bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'}`}
                                    >
                                        <Archive size={13} />
                                        <span>{project?.is_archived ? 'Unarchive Project' : 'Archive Project'}</span>
                                    </button>
                                </div>

                                <div className="flex justify-end gap-2 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowSettingsModal(false)}
                                        className="px-4 py-2 text-[#1B1F27] hover:bg-[#F6F7F9] rounded font-medium transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-4 py-2 bg-[#3B54D6] text-white rounded font-medium hover:bg-[#026AA7] transition-colors"
                                    >
                                        Save Changes
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            {/* Goal Modal */}
            {
                showGoalModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">New Project Goal</h3>
                                <button onClick={() => setShowGoalModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateGoal} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Title</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newGoal.title}
                                        onChange={e => setNewGoal({ ...newGoal, title: e.target.value })}
                                        placeholder="e.g. Increase user retention by 20%"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Target Date</label>
                                    <input
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newGoal.target_date}
                                        onChange={e => setNewGoal({ ...newGoal, target_date: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[100px]"
                                        value={newGoal.description}
                                        onChange={e => setNewGoal({ ...newGoal, description: e.target.value })}
                                        placeholder="Describe the desired outcome..."
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#026AA7] transition-colors">
                                        Define Goal
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            {/* Deliverable Modal */}
            {
                showDeliverableModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">New Deliverable</h3>
                                <button onClick={() => setShowDeliverableModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateDeliverable} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Name</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newDeliverable.name}
                                        onChange={e => setNewDeliverable({ ...newDeliverable, name: e.target.value })}
                                        placeholder="e.g. API Documentation"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Link to Milestone</label>
                                    <select
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] appearance-none bg-white"
                                        value={newDeliverable.milestone || ''}
                                        onChange={e => setNewDeliverable({ ...newDeliverable, milestone: e.target.value })}
                                    >
                                        <option value="">No Milestone</option>
                                        {project.milestones?.map(m => (
                                            <option key={m.id} value={m.id}>{m.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Due Date</label>
                                    <input
                                        type="date"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newDeliverable.due_date}
                                        onChange={e => setNewDeliverable({ ...newDeliverable, due_date: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[100px]"
                                        value={newDeliverable.description}
                                        onChange={e => setNewDeliverable({ ...newDeliverable, description: e.target.value })}
                                        placeholder="Describe this output..."
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#026AA7] transition-colors">
                                        Create Deliverable
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }
            {/* Sprint Modal */}
            {
                showSprintModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">Create Sprint</h3>
                                <button onClick={() => setShowSprintModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <div className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Sprint Name</label>
                                    <input
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newSprint.name}
                                        onChange={e => setNewSprint({ ...newSprint, name: e.target.value })}
                                        placeholder="e.g. Sprint 1"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Start Date</label>
                                        <input
                                            type="date"
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newSprint.start_date}
                                            onChange={e => setNewSprint({ ...newSprint, start_date: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">End Date</label>
                                        <input
                                            type="date"
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newSprint.end_date}
                                            onChange={e => setNewSprint({ ...newSprint, end_date: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Sprint Goal</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px]"
                                        value={newSprint.goal}
                                        onChange={e => setNewSprint({ ...newSprint, goal: e.target.value })}
                                        placeholder="What are we aiming for?"
                                    />
                                </div>
                                <button onClick={handleCreateSprint} className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4] transition-colors">
                                    Create
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* Create Task Modal */}
            {
                isTaskModalOpen && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">Create Issue</h3>
                                <button onClick={() => setIsTaskModalOpen(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateTask} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto custom-scrollbar">
                                {taskTemplates.length > 0 && (
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Apply Task Template</label>
                                        <select
                                            defaultValue=""
                                            onChange={(e) => {
                                                const tpl = taskTemplates.find(t => String(t.id) === e.target.value);
                                                if (tpl) {
                                                    setNewTask(prev => ({
                                                        ...prev,
                                                        title: tpl.name,
                                                        description: tpl.description || '',
                                                        priority: tpl.priority || 'MEDIUM',
                                                        issue_type: tpl.issue_type || 'TASK',
                                                    }));
                                                }
                                            }}
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm bg-[#FBFBFC]"
                                        >
                                            <option value="" disabled>Select a template...</option>
                                            {taskTemplates.map(tpl => (
                                                <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Issue Type</label>
                                    <div className="flex gap-2">
                                        {['TASK', 'STORY', 'BUG', 'EPIC'].map(type => (
                                            <button
                                                key={type}
                                                type="button"
                                                onClick={() => setNewTask({ ...newTask, issue_type: type })}
                                                className={`flex-1 flex items-center justify-center gap-2 py-2 border rounded-sm transition-all ${newTask.issue_type === type ? 'border-[#3B54D6] bg-[#EAEDFB] text-[#3B54D6]' : 'border-[#E3E6EB] bg-white text-[#4B5563] hover:bg-[#F6F7F9]'}`}
                                            >
                                                {getIssueTypeIcon(type)}
                                                <span className="text-[11px] font-bold">{type}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Summary <span className="text-red-500">*</span></label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8]"
                                        value={newTask.title}
                                        onChange={e => setNewTask({ ...newTask, title: e.target.value })}
                                        placeholder="What needs to be done?"
                                        autoFocus
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="block text-xs font-bold text-[#697180] uppercase">Priority</label>
                                            <button
                                                type="button"
                                                onClick={handleSuggestPriority}
                                                disabled={isSuggestingPriority}
                                                className="text-[10px] text-purple-600 hover:text-purple-800 font-bold flex items-center gap-1 hover:underline"
                                            >
                                                <Sparkles size={11} className={isSuggestingPriority ? 'animate-spin' : ''} />
                                                {isSuggestingPriority ? 'Analyzing...' : 'AI Suggest'}
                                            </button>
                                        </div>
                                        <select
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8] bg-white"
                                            value={newTask.priority}
                                            onChange={e => setNewTask({ ...newTask, priority: e.target.value })}
                                        >
                                            <option value="LOW">Low</option>
                                            <option value="MEDIUM">Medium</option>
                                            <option value="HIGH">High</option>
                                            <option value="CRITICAL">Critical</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Story Points</label>
                                        <input
                                            type="number"
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8]"
                                            value={newTask.story_points}
                                            onChange={e => setNewTask({ ...newTask, story_points: parseInt(e.target.value) || 0 })}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Parent Task (Optional)</label>
                                    <select
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#7186E8] bg-white"
                                        value={newTask.parent_task || ''}
                                        onChange={e => setNewTask({ ...newTask, parent_task: e.target.value || null })}
                                    >
                                        <option value="">None</option>
                                        {tasks.filter(t => t.issue_type === 'EPIC' || !t.parent_task).map(t => (
                                            <option key={t.id} value={t.id}>{t.title}</option>
                                        ))}
                                    </select>
                                    <p className="text-[10px] text-[#697180] mt-1">Select an Epic or Parent task to link this issue.</p>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description (Markdown Supported)</label>
                                    <RichTextEditor
                                        value={newTask.description || ''}
                                        onChange={val => setNewTask({ ...newTask, description: val })}
                                        members={project?.members_details || []}
                                        placeholder="Add more details about this issue..."
                                        minHeight="90px"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Assignees</label>
                                    <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto custom-scrollbar p-1">
                                        {allUsers.map(member => {
                                            const isSelected = selectedAssigneeIds.includes(member.id);
                                            return (
                                                <button
                                                    key={member.id}
                                                    type="button"
                                                    onClick={() => setSelectedAssigneeIds(prev =>
                                                        prev.includes(member.id) ? prev.filter(id => id !== member.id) : [...prev, member.id]
                                                    )}
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${
                                                        isSelected
                                                            ? 'bg-[#3B54D6] text-white border-[#3B54D6] shadow-xs'
                                                            : 'bg-white text-[#4B5563] border-[#E3E6EB] hover:border-[#3B54D6]'
                                                    }`}
                                                >
                                                    <div className="w-4 h-4 rounded-full bg-white/20 text-current flex items-center justify-center text-[9px]">
                                                        {member.username?.[0]?.toUpperCase()}
                                                    </div>
                                                    <span>{member.username}</span>
                                                    {isSelected && <Check size={11} />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <label className="block text-xs font-bold text-[#697180] uppercase">Labels / Tags</label>
                                        <button
                                            type="button"
                                            onClick={() => setShowInlineTagCreate(!showInlineTagCreate)}
                                            className="text-[11px] text-[#3B54D6] font-bold hover:underline flex items-center gap-1"
                                        >
                                            <Plus size={12} /> {showInlineTagCreate ? 'Cancel' : 'New Tag'}
                                        </button>
                                    </div>
                                    {availableTags.length > 0 && (
                                        <div className="flex flex-wrap gap-2 mb-2">
                                            {availableTags.map(tag => (
                                                <button
                                                    key={tag.id}
                                                    type="button"
                                                    onClick={() => setSelectedTagIds(prev =>
                                                        prev.includes(tag.id) ? prev.filter(t => t !== tag.id) : [...prev, tag.id]
                                                    )}
                                                    className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${selectedTagIds.includes(tag.id) ? 'text-white border-transparent' : 'bg-white text-[#4B5563] border-[#E3E6EB] hover:border-[#3B54D6]'}`}
                                                    style={selectedTagIds.includes(tag.id) ? { backgroundColor: tag.color || '#3B54D6', borderColor: tag.color || '#3B54D6' } : {}}
                                                >
                                                    {tag.name}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {showInlineTagCreate && (
                                        <div className="p-2.5 bg-[#FBFBFC] border border-[#E3E6EB] rounded-md space-y-2">
                                            <input
                                                type="text"
                                                placeholder="New tag name..."
                                                value={newTagName}
                                                onChange={(e) => setNewTagName(e.target.value)}
                                                className="w-full px-2.5 py-1 text-xs bg-white border border-[#E3E6EB] rounded outline-none focus:border-[#3B54D6]"
                                            />
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                {PRESET_TAG_COLORS.map(color => (
                                                    <button
                                                        key={color}
                                                        type="button"
                                                        onClick={() => setNewTagColor(color)}
                                                        className={`w-5 h-5 rounded-full transition-transform flex items-center justify-center text-white ${
                                                            newTagColor === color ? 'scale-110 ring-2 ring-offset-1 ring-[#3B54D6]' : 'hover:scale-105'
                                                        }`}
                                                        style={{ backgroundColor: color }}
                                                    >
                                                        {newTagColor === color && <Check size={10} />}
                                                    </button>
                                                ))}
                                            </div>
                                            <div className="flex justify-end pt-1">
                                                <button
                                                    type="button"
                                                    disabled={isCreatingTag || !newTagName.trim()}
                                                    onClick={handleCreateInlineTag}
                                                    className="px-2.5 py-1 bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-xs font-bold rounded disabled:opacity-50 transition"
                                                >
                                                    {isCreatingTag ? 'Creating...' : 'Create'}
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div className="border-t border-[#E3E6EB] pt-4">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h4 className="text-xs font-bold text-[#1B1F27] uppercase">Project Template</h4>
                                            <p className="text-[11px] text-[#697180]">Save this board's structure and tasks as a reusable organization template.</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleSaveAsTemplate}
                                            disabled={isSavingTemplate}
                                            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-xs font-bold transition flex items-center gap-1.5"
                                        >
                                            <Sparkles size={13} className={isSavingTemplate ? 'animate-spin' : ''} />
                                            {isSavingTemplate ? 'Saving...' : 'Save as Template'}
                                        </button>
                                    </div>
                                </div>

                                <div className="pt-4 flex justify-end gap-2 border-t border-[#E3E6EB]">
                                    <button
                                        type="button"
                                        onClick={() => setIsTaskModalOpen(false)}
                                        className="px-4 py-2 text-sm font-bold text-[#4B5563] hover:bg-[#EEF0F4] rounded transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-4 py-2 bg-[#3B54D6] text-white rounded text-sm font-bold hover:bg-[#2E42B4] transition-colors"
                                    >
                                        Create
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            {/* Release Modal */}
            {
                showReleaseModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">New Release</h3>
                                <button onClick={() => setShowReleaseModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateRelease} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Release Name</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newRelease.name}
                                        onChange={e => setNewRelease({ ...newRelease, name: e.target.value })}
                                        placeholder="e.g. Q4 Platform Update"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Version Tag</label>
                                        <input
                                            type="text"
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newRelease.version}
                                            onChange={e => setNewRelease({ ...newRelease, version: e.target.value })}
                                            placeholder="e.g. v2.1.0"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Release Date</label>
                                        <input
                                            type="date"
                                            required
                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newRelease.release_date}
                                            onChange={e => setNewRelease({ ...newRelease, release_date: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[100px] resize-none"
                                        value={newRelease.description}
                                        onChange={e => setNewRelease({ ...newRelease, description: e.target.value })}
                                        placeholder="What's included in this release?"
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4] transition-colors">
                                        Create Release
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            {/* Sprint Retrospective Modal */}
            {
                showRetroModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <h3 className="font-bold text-[#1B1F27]">Sprint Retrospective: {activeSprintForRetro?.name}</h3>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleAiGenerateRetro}
                                        disabled={isGeneratingAiRetro}
                                        className="px-2.5 py-1 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm hover:from-purple-700 hover:to-indigo-700 transition-all disabled:opacity-50"
                                        title="Generate retrospective based on sprint completion metrics"
                                    >
                                        {isGeneratingAiRetro ? <><Loader2 size={12} className="animate-spin" /> Analyzing...</> : <><Sparkles size={12} /> AI Auto-Fill</>}
                                    </button>
                                    <button onClick={() => setShowRetroModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                                </div>
                            </div>
                            <form onSubmit={handleCreateRetro} className="p-4 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">What went well?</label>
                                    <textarea
                                        required
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px] resize-none"
                                        value={newRetro.what_went_well}
                                        onChange={e => setNewRetro({ ...newRetro, what_went_well: e.target.value })}
                                        placeholder="Successes and wins..."
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">What could be improved?</label>
                                    <textarea
                                        required
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px] resize-none"
                                        value={newRetro.what_could_be_improved}
                                        onChange={e => setNewRetro({ ...newRetro, what_could_be_improved: e.target.value })}
                                        placeholder="Challenges and blockers..."
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Action Items</label>
                                    <textarea
                                        required
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px] resize-none"
                                        value={newRetro.action_items}
                                        onChange={e => setNewRetro({ ...newRetro, action_items: e.target.value })}
                                        placeholder="Tasks for next sprint..."
                                    />
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2 bg-[#00875A] text-white font-bold rounded hover:bg-[#1F6B4A] transition-colors">
                                        Save Retrospective
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            {/* Announcement Modal */}
            {
                showAnnounceModal && (
                    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <div className="flex items-center gap-2">
                                    <Flag size={18} className="text-[#3B54D6]" />
                                    <h3 className="font-bold text-[#1B1F27]">New Project Announcement</h3>
                                </div>
                                <button onClick={() => setShowAnnounceModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded transition-colors"><X size={18} /></button>
                            </div>
                            <form onSubmit={handleCreateAnnouncement} className="p-6 space-y-5">
                                <div>
                                    <label className="block text-[11px] font-bold text-[#697180] uppercase tracking-wider mb-2">Subject</label>
                                    <input
                                        required
                                        type="text"
                                        className="w-full px-4 py-2.5 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] transition-all"
                                        value={newAnnounce.title}
                                        onChange={e => setNewAnnounce({ ...newAnnounce, title: e.target.value })}
                                        placeholder="Summarize your announcement..."
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-[#697180] uppercase tracking-wider mb-2">Message</label>
                                    <textarea
                                        required
                                        className="w-full px-4 py-2.5 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[150px] resize-none transition-all"
                                        value={newAnnounce.content}
                                        onChange={e => setNewAnnounce({ ...newAnnounce, content: e.target.value })}
                                        placeholder="Enter the full message for your team..."
                                    />
                                </div>
                                <div className="flex items-center gap-2 py-1">
                                    <input
                                        type="checkbox"
                                        id="announce-pin"
                                        className="w-4 h-4 rounded text-[#3B54D6] focus:ring-[#3B54D6]"
                                        checked={newAnnounce.is_pinned}
                                        onChange={e => setNewAnnounce({ ...newAnnounce, is_pinned: e.target.checked })}
                                    />
                                    <label htmlFor="announce-pin" className="text-sm font-medium text-[#4B5563] cursor-pointer">Pin to top of list</label>
                                </div>
                                <div className="pt-2 flex gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowAnnounceModal(false)}
                                        className="flex-1 py-1.5 px-4 bg-[#EEF0F4] text-[#4B5563] font-bold rounded hover:bg-[#E3E6EB] transition-colors"
                                    >
                                        Discard
                                    </button>
                                    <button
                                        type="submit"
                                        className="flex-[2] py-2.5 px-4 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4] transition-all shadow-md active:scale-95"
                                    >
                                        Post Announcement
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            {/* Background Customization Modal */}
            {
                showBackgroundModal && (
                    <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4 backdrop-blur-[2px] animate-in fade-in duration-200">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between">
                                <h3 className="font-bold text-[#1B1F27]">Board Background</h3>
                                <button onClick={() => setShowBackgroundModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <div className="p-6">
                                <p className="text-xs text-[#697180] mb-4 font-medium">Choose a color for your board header and atmosphere.</p>
                                <div className="grid grid-cols-4 gap-3">
                                    {[
                                        '#F6F7F9', '#3B54D6', '#00875A', '#C24734',
                                        '#D08A2C', '#00A3BF', '#6B5285', '#253858',
                                        '#2E42B4', '#1F6B4A', '#9E3523', '#FFAB00',
                                        '#FFFFFF', '#344563', '#EAEDFB', '#E6F4EC'
                                    ].map(color => (
                                        <button
                                            key={color}
                                            onClick={() => handleUpdateBackground(color)}
                                            className={`w-full aspect-square rounded-sm border-2 transition-all hover:scale-110 active:scale-95 ${project.background_color === color ? 'border-[#3B54D6] ring-2 ring-[#3B54D6]/20' : 'border-transparent'}`}
                                            style={{ backgroundColor: color }}
                                        />
                                    ))}
                                </div>
                                <div className="mt-6 pt-4 border-t border-[#E3E6EB]">
                                    <button
                                        onClick={() => handleUpdateBackground('#FBFBFC')}
                                        className="w-full py-2 text-sm font-bold text-[#4B5563] hover:bg-[#EEF0F4] rounded transition-colors"
                                    >
                                        Reset to default
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )
            }
            {/* Time Tracking Modal */}
            {
                showTimeModal && (
                    <div className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <div className="flex items-center gap-2">
                                    <Clock size={18} className="text-[#3B54D6]" />
                                    <h3 className="font-bold text-[#1B1F27]">Log Work</h3>
                                </div>
                                <button onClick={() => setShowTimeModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <form onSubmit={(e) => { e.preventDefault(); handleLogTime(); }} className="p-6 space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Issue / Task</label>
                                    <select
                                        required
                                        className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                        value={newTimeEntry.task}
                                        onChange={e => setNewTimeEntry({ ...newTimeEntry, task: e.target.value })}
                                    >
                                        <option value="">Select a task</option>
                                        {tasks.map(t => <option key={t.id} value={t.id}>[{project.key}-{t.id}] {t.title}</option>)}
                                    </select>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Duration (minutes)</label>
                                        <input
                                            required
                                            type="number"
                                            className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newTimeEntry.duration_minutes}
                                            onChange={e => setNewTimeEntry({ ...newTimeEntry, duration_minutes: parseInt(e.target.value) })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Start Time</label>
                                        <input
                                            required
                                            type="datetime-local"
                                            className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                            value={newTimeEntry.start_time}
                                            onChange={e => setNewTimeEntry({ ...newTimeEntry, start_time: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Description</label>
                                    <textarea
                                        className="w-full px-3 py-2 border-2 border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] min-h-[80px] resize-none"
                                        value={newTimeEntry.description}
                                        onChange={e => setNewTimeEntry({ ...newTimeEntry, description: e.target.value })}
                                        placeholder="What did you work on?"
                                    />
                                </div>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        id="is-billable"
                                        checked={newTimeEntry.is_billable}
                                        onChange={e => setNewTimeEntry({ ...newTimeEntry, is_billable: e.target.checked })}
                                    />
                                    <label htmlFor="is-billable" className="text-xs font-bold text-[#4B5563] uppercase">Billable Time</label>
                                </div>
                                <div className="pt-2">
                                    <button type="submit" className="w-full py-2.5 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4] transition-all shadow-md">
                                        Log Time
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }
            {/* Capacity Planning Modal */}
            {
                showCapacityModal && (
                    <div className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                                <div className="flex items-center gap-2">
                                    <PieChart size={18} className="text-[#3B54D6]" />
                                    <h3 className="font-bold text-[#1B1F27]">Resource Capacity</h3>
                                </div>
                                <button onClick={() => setShowCapacityModal(false)} className="p-1 hover:bg-[#EEF0F4] rounded"><X size={18} /></button>
                            </div>
                            <div className="p-6 space-y-4">
                                <p className="text-xs text-[#697180] mb-4">Set the weekly working hours for team members to calculate utilization correctly.</p>
                                <div className="space-y-3">
                                    {project.members_details?.map(member => (
                                        <div key={member.id} className="flex items-center justify-between p-3 bg-[#FBFBFC] border border-[#E3E6EB] rounded">
                                            <div className="flex items-center gap-2">
                                                <div className="w-8 h-8 rounded-full bg-[#3B54D6] text-white flex items-center justify-center text-xs font-bold">
                                                    {member.username?.[0]?.toUpperCase()}
                                                </div>
                                                <span className="text-sm font-bold text-[#1B1F27]">{member.username}</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    className="w-16 px-2 py-1 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                                    value={memberCapacities[member.id] || 40}
                                                    onChange={(e) => setMemberCapacities({ ...memberCapacities, [member.id]: parseInt(e.target.value) })}
                                                />
                                                <span className="text-xs font-bold text-[#697180]">H/WK</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="pt-4 flex gap-3">
                                    <button
                                        onClick={() => setShowCapacityModal(false)}
                                        className="flex-1 py-2 bg-[#EEF0F4] text-[#4B5563] font-bold rounded hover:bg-[#E3E6EB]"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={async () => {
                                            try {
                                                await Promise.all(Object.entries(memberCapacities).map(([userId, hours]) =>
                                                    api.post('/projects/capacities/set_capacity/', { user: userId, capacity_hours: hours })
                                                ));
                                                setShowCapacityModal(false);
                                                fetchProjectDetails();
                                                showToast('Capacities updated', 'success');
                                            } catch (error) { showToast('Update failed', 'error'); }
                                        }}
                                        className="flex-1 py-2 bg-[#3B54D6] text-white font-bold rounded hover:bg-[#2E42B4]"
                                    >
                                        Save Changes
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* AI Sprint & Task Suggester Modal */}
            {showAiSuggestModal && (
                <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-xl overflow-hidden animate-scale-in border border-purple-100">
                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-gradient-to-r from-purple-50 to-indigo-50">
                            <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
                                    <Sparkles size={18} />
                                </div>
                                <div>
                                    <h3 className="font-bold text-[#1B1F27] text-base">AI Sprint Planner & Suggester</h3>
                                    <p className="text-xs text-[#697180]">Intelligently recommend tasks based on your project goals</p>
                                </div>
                            </div>
                            <button onClick={() => setShowAiSuggestModal(false)} className="p-1 hover:bg-black/5 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>

                        <div className="p-5">
                            {isSuggestingTasks ? (
                                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                                    <Loader2 size={32} className="animate-spin text-purple-600" />
                                    <p className="text-sm font-semibold text-[#1B1F27]">Analyzing project context & backlog...</p>
                                    <p className="text-xs text-[#697180]">Synthesizing next high-impact sprint recommendations</p>
                                </div>
                            ) : aiSuggestedTasks.length === 0 ? (
                                <div className="py-8 text-center text-sm text-[#697180]">
                                    No suggestions generated. Click retry to generate again.
                                    <div className="mt-3">
                                        <button onClick={handleOpenAiSuggest} className="px-3 py-1.5 bg-purple-600 text-white rounded text-xs font-bold">
                                            Retry
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                                    <div className="flex items-center justify-between text-xs text-[#697180] px-1 pb-1">
                                        <span>Select recommendations to populate into board:</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (selectedAiTaskIndices.length === aiSuggestedTasks.length) {
                                                    setSelectedAiTaskIndices([]);
                                                } else {
                                                    setSelectedAiTaskIndices(aiSuggestedTasks.map((_, i) => i));
                                                }
                                            }}
                                            className="text-purple-600 hover:underline font-semibold"
                                        >
                                            {selectedAiTaskIndices.length === aiSuggestedTasks.length ? 'Deselect All' : 'Select All'}
                                        </button>
                                    </div>

                                    {aiSuggestedTasks.map((task, idx) => {
                                        const isSelected = selectedAiTaskIndices.includes(idx);
                                        return (
                                            <div
                                                key={idx}
                                                onClick={() => {
                                                    setSelectedAiTaskIndices(prev =>
                                                        prev.includes(idx) ? prev.filter(i => i !== idx) : [...prev, idx]
                                                    );
                                                }}
                                                className={`p-3 rounded-lg border text-left cursor-pointer transition-all flex items-start gap-3 ${
                                                    isSelected ? 'bg-purple-50/60 border-purple-300 ring-1 ring-purple-400' : 'bg-white border-[#E3E6EB] hover:bg-slate-50'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={isSelected}
                                                    onChange={() => {}}
                                                    className="mt-1 w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
                                                />
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-2 mb-1">
                                                        <h4 className="font-bold text-[#1B1F27] text-sm truncate">{task.title}</h4>
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-slate-100 text-slate-700">
                                                                {task.priority || 'MEDIUM'}
                                                            </span>
                                                            {task.estimated_hours && (
                                                                <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-purple-100 text-purple-800">
                                                                    {task.estimated_hours} pts
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <p className="text-xs text-[#697180] leading-relaxed">{task.description}</p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            <div className="pt-5 mt-4 border-t border-[#E3E6EB] flex items-center justify-between">
                                <button
                                    onClick={() => handleOpenAiSuggest()}
                                    disabled={isSuggestingTasks}
                                    className="px-3 py-2 text-xs font-semibold text-purple-700 hover:bg-purple-50 rounded flex items-center gap-1.5"
                                >
                                    <Sparkles size={14} /> Re-generate
                                </button>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowAiSuggestModal(false)}
                                        className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleAddSelectedAiTasks}
                                        disabled={isAddingAiTasks || selectedAiTaskIndices.length === 0}
                                        className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                                    >
                                        {isAddingAiTasks ? (
                                            <><Loader2 size={14} className="animate-spin" /> Adding to Board...</>
                                        ) : (
                                            <>Add {selectedAiTaskIndices.length} Tasks to Board</>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <AiRiskModal
                isOpen={showAiRiskModal}
                onClose={() => setShowAiRiskModal(false)}
                isLoading={isLoadingRisk}
                riskData={projectRiskData}
                onRerun={handleAnalyzeProjectRisk}
            />
        </div >
    );
};

export default ProjectDetails;
