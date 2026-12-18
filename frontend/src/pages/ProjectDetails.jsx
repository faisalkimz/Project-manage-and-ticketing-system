import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Star, MoreHorizontal, X, Users, Share2, Clock, Paperclip, Tag, ChevronDown, GitMerge, CheckSquare, Trash2, Flag, TrendingUp, AlertCircle, Layers, PieChart, Kanban, Check, Sparkles, Loader2, Copy, Archive, Repeat, BookmarkPlus, Upload } from 'lucide-react';
import api from '../services/api';
import { recordRecent } from '../services/recent';
import { SkeletonBoard, SkeletonList } from '../components/Skeleton';
import useAuthStore from '../store/authStore';

import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';

import AiRiskModal from '../components/AiRiskModal';
import RichTextEditor from '../components/RichTextEditor';

import { BoardFilters, BoardView } from './project-details/BoardView';
import { ListView } from './project-details/ListView';
import { CalendarTab } from './project-details/CalendarTab';
import { TimelineTab } from './project-details/TimelineTab';
import { MindMapView } from './project-details/MindMapView';
import { WhiteboardView } from './project-details/WhiteboardView';
import { WorkloadAIBalance, WorkloadResources } from './project-details/WorkloadView';
import { GridView } from './project-details/GridView';
import { TableView } from './project-details/TableView';
import { RoadmapView } from './project-details/RoadmapView';
import { ReleasesView } from './project-details/ReleasesView';
import { ReportsView } from './project-details/ReportsView';
import { CollaborationView } from './project-details/CollaborationView';
import { TimesheetsView } from './project-details/TimesheetsView';
import { OverviewView } from './project-details/OverviewView';
import { RisksView } from './project-details/RisksView';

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
    const [settingsForm, setSettingsForm] = useState({ name: '', description: '', budget: '', budget_currency: 'USD', hourly_rate: '', actual_cost: '' });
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

    useEffect(() => {
        if (project?.id) recordRecent('PROJECT', project.id);
    }, [project?.id]);

    useEffect(() => {
        if (selectedTask?.id) recordRecent('TASK', selectedTask.id);
    }, [selectedTask?.id]);

    // Deep links (/projects/:id/tasks/:taskId and ?task=) open that task once,
    // so later renders (task edits) do not pull focus back to the linked task.
    // The link accepts the numeric id or the task key, such as PRJ-12.
    const linkedTaskId = taskId || searchParams.get('task');
    const openedLinkRef = useRef(null);
    useEffect(() => {
        if (!linkedTaskId || tasks.length === 0) return;
        if (openedLinkRef.current === String(linkedTaskId)) return;
        const wanted = String(linkedTaskId).trim().toLowerCase();
        const target = tasks.find(t =>
            String(t.id) === String(linkedTaskId) ||
            (t.key && t.key.toLowerCase() === wanted)
        );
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
            const confirmed = await confirm({
                title: 'Create AI subtasks?',
                message: `Create ${subtasks.length} subtask(s) under "${selectedTask.title}"?\n\n${subtasks.map(s => `- ${s.title}`).join('\n')}`,
                confirmText: 'Create subtasks',
                cancelText: 'Cancel',
                isDanger: false,
            });
            if (!confirmed) return;
            const proposal = await api.post('/ai/actions/propose/', {
                action: 'CREATE_SUBTASKS',
                payload: {
                    task_id: selectedTask.id,
                    subtasks: subtasks.map(s => ({
                        title: s.title,
                        priority: s.priority || 'MEDIUM',
                    })),
                },
            });
            await api.post(`/ai/actions/${proposal.data.id}/confirm/`);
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
            const completed = tasks.filter(t => t.status === 'DONE' || (project?.custom_statuses || []).some(s => s.category === 'DONE' && s.name === t.status)).length;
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
        } catch (error) {
            const message = error?.response?.data?.dependencies?.[0] || error?.response?.data?.detail;
            showToast(message || 'Failed to add dependency', 'error');
        }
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
        setSettingsForm({
            name: project.name,
            description: project.description,
            budget: project.budget ?? '',
            budget_currency: project.budget_currency || 'USD',
            hourly_rate: project.hourly_rate ?? '',
            actual_cost: project.actual_cost ?? '',
        });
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
            const data = error?.response?.data || {};
            showToast(data.detail || data.error || (Array.isArray(data.email) ? data.email[0] : null) || 'Failed to send invitation. Please try again.', 'error');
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
            const payload = {
                ...settingsForm,
                budget: settingsForm.budget === '' ? null : settingsForm.budget,
                hourly_rate: settingsForm.hourly_rate === '' ? null : settingsForm.hourly_rate,
                actual_cost: settingsForm.actual_cost === '' ? null : settingsForm.actual_cost,
                budget_currency: (settingsForm.budget_currency || 'USD').toUpperCase(),
            };
            const res = await api.patch(`/projects/projects/${id}/`, payload);
            setProject({ ...project, ...(res.data || payload) });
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

    if (!project) return <div className="p-8 bg-[#FBFBFC] min-h-screen"><SkeletonBoard columns={4} cardsPerColumn={3} /></div>;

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
            <div className="p-8 bg-[#FBFBFC] min-h-screen">
                <SkeletonBoard columns={4} cardsPerColumn={3} />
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
                        <button onClick={() => setViewMode('risks')} className={`px-2.5 h-9 flex items-center border-b-2 text-[13px] font-medium transition-colors ${viewMode === 'risks' ? 'border-[#1B1F27] text-[#1B1F27]' : 'border-transparent text-[#697180] hover:text-[#1B1F27]'}`}>
                            Risks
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
                )}

                {viewMode === 'board' && (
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
                )}

                {viewMode === 'list' && (
                    <ListView
                        showToast={showToast}
                        confirm={confirm}
                        tasks={tasks}
                        setSelectedTask={setSelectedTask}
                        sprints={sprints}
                        setShowSprintModal={setShowSprintModal}
                        fetchProjectDetails={fetchProjectDetails}
                        handleUpdateTask={handleUpdateTask}
                        getIssueTypeIcon={getIssueTypeIcon}
                    />
                )}

                {viewMode === 'calendar' && (
                    <CalendarTab
                        tasks={tasks}
                        setSelectedTask={setSelectedTask}
                    />
                )}

                {viewMode === 'timeline' && (
                    <TimelineTab
                        tasks={tasks}
                        setSelectedTask={setSelectedTask}
                        handleUpdateTask={handleUpdateTask}
                    />
                )}

                {viewMode === 'mindmap' && (
                    <MindMapView
                        project={project}
                        tasks={tasks}
                        setSelectedTask={setSelectedTask}
                    />
                )}

                {viewMode === 'whiteboard' && <WhiteboardView />}

                {viewMode === 'workload' && (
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
                )}

                {viewMode === 'grid' && (
                    <GridView
                        project={project}
                        tasks={tasks}
                        setSelectedTask={setSelectedTask}
                        setIsTaskModalOpen={setIsTaskModalOpen}
                        availableTags={availableTags}
                        rootTasks={rootTasks}
                        getIssueTypeIcon={getIssueTypeIcon}
                    />
                )}

                {viewMode === 'table' && (
                    <TableView
                        showToast={showToast}
                        project={project}
                        tasks={tasks}
                        setSelectedTask={setSelectedTask}
                        setIsTaskModalOpen={setIsTaskModalOpen}
                        allUsers={allUsers}
                        handleUpdateTask={handleUpdateTask}
                        handleDeleteCard={handleDeleteCard}
                        handleDuplicateTask={handleDuplicateTask}
                        columns={columns}
                    />
                )}

                {viewMode === 'roadmap' && (
                    <RoadmapView
                        project={project}
                        tasks={tasks}
                        setViewMode={setViewMode}
                        setShowDeliverableModal={setShowDeliverableModal}
                        setIsRoadmapModalOpen={setIsRoadmapModalOpen}
                        handleToggleDeliverable={handleToggleDeliverable}
                    />
                )}

                {viewMode === 'releases' && (
                    <ReleasesView
                        releases={releases}
                        setShowReleaseModal={setShowReleaseModal}
                        handleToggleRelease={handleToggleRelease}
                    />
                )}

                {viewMode === 'reports' && (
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
                )}

                {viewMode === 'collaboration' && (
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
                )}

                {viewMode === 'timesheets' && (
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
                )}

                {viewMode === 'workload' && (
                    <WorkloadResources
                        project={project}
                        tasks={tasks}
                        capacities={capacities}
                        setShowCapacityModal={setShowCapacityModal}
                        timeEntries={timeEntries}
                    />
                )}

                {viewMode === 'risks' && (
                    <RisksView
                        project={project}
                        openSettings={openSettings}
                        showToast={showToast}
                    />
                )}

                {viewMode === 'overview' && (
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
                )}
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
                                    <span className="mt-2 text-xs font-bold text-[#3B54D6] tabular whitespace-nowrap">
                                        {selectedTask.key || `${project?.key || 'TASK'}-${selectedTask.id}`}
                                    </span>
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
                                            {selectedTask.is_blocked && (
                                                <span
                                                    className="px-1.5 py-0.5 bg-[#FBEAE7] text-[#9E3523] border border-[#FFBDAD] rounded text-[10px] font-bold uppercase"
                                                    title="This task waits for another task"
                                                >
                                                    Blocked
                                                </span>
                                            )}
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
                                                    {Math.round((selectedTask.subtasks.filter(t => t.status === 'DONE' || (project?.custom_statuses || []).some(s => s.category === 'DONE' && s.name === t.status)).length / selectedTask.subtasks.length) * 100)}% Done
                                                </span>
                                            )}
                                        </div>

                                        {/* Progress Bar */}
                                        {selectedTask.subtasks?.length > 0 && (
                                            <div className="h-2 bg-[#EEF0F4] rounded-full mb-3 overflow-hidden">
                                                <div
                                                    className="h-full bg-[#3B54D6] transition-all duration-300"
                                                    style={{ width: `${(selectedTask.subtasks.filter(t => t.status === 'DONE' || (project?.custom_statuses || []).some(s => s.category === 'DONE' && s.name === t.status)).length / selectedTask.subtasks.length) * 100}%` }}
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
                                                {canManageProjectMembers && String(member.id) !== String(project?.created_by) ? (
                                                    <div className="flex items-center gap-2">
                                                        <select
                                                            value={memberRoleValue(member.id)}
                                                            onChange={e => handleSetMemberRole(member.id, e.target.value)}
                                                            className="px-2 py-1 border border-[#E3E6EB] rounded text-xs font-bold text-[#697180] bg-white"
                                                        >
                                                            <option value="VIEWER">Viewer</option>
                                                            <option value="MEMBER">Member</option>
                                                            <option value="MANAGER">Manager</option>
                                                            <option value="ADMIN">Admin</option>
                                                        </select>
                                                        <button
                                                            onClick={() => handleRemoveProjectMember(member)}
                                                            className="p-1 text-[#697180] hover:text-[#C24734]"
                                                            title="Remove member"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="px-2 py-1 bg-[#EEF0F4] text-xs font-bold text-[#697180] rounded">
                                                        {memberRoleValue(member.id).charAt(0) + memberRoleValue(member.id).slice(1).toLowerCase()}
                                                    </span>
                                                )}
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
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Budget</label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder="0.00"
                                            className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            value={settingsForm.budget}
                                            onChange={e => setSettingsForm({ ...settingsForm, budget: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Currency</label>
                                        <input
                                            type="text"
                                            maxLength={3}
                                            className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none uppercase"
                                            value={settingsForm.budget_currency}
                                            onChange={e => setSettingsForm({ ...settingsForm, budget_currency: e.target.value.toUpperCase() })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Hourly rate</label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder="0.00"
                                            className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            value={settingsForm.hourly_rate}
                                            onChange={e => setSettingsForm({ ...settingsForm, hourly_rate: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-[#697180] uppercase mb-1">Other costs</label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder="0.00"
                                            className="w-full p-2 border border-[#E3E6EB] rounded text-[#1B1F27] focus:border-[#3B54D6] outline-none"
                                            value={settingsForm.actual_cost}
                                            onChange={e => setSettingsForm({ ...settingsForm, actual_cost: e.target.value })}
                                        />
                                        <p className="text-[10px] text-[#697180] mt-1">Costs not from time entries, such as tools or travel.</p>
                                    </div>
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
                                        {tasks.map(t => <option key={t.id} value={t.id}>[{t.key || `${project.key}-${t.id}`}] {t.title}</option>)}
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
                                <div className="py-6"><SkeletonList items={3} /></div>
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
