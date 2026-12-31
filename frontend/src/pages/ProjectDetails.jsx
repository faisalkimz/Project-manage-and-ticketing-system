import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Star, MoreHorizontal, X, Users, Share2, Clock, Paperclip, Tag, ChevronDown, GitMerge, CheckSquare, Trash2, Flag, TrendingUp, AlertCircle, Layers, PieChart, Kanban, Check, Loader2, Copy, Archive, Repeat, BookmarkPlus, Upload } from 'lucide-react';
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
import PhasesView from './project-details/PhasesView';
import { BaselinesView } from './project-details/BaselinesView';
import ProjectMainContent from './project-details/ProjectMainContent';
import { ProjectViewProvider } from './project-details/ProjectViewContext';
import ProjectHeader from './project-details/ProjectHeader';
import ProjectSummaryBanner from './project-details/ProjectSummaryBanner';
import BulkActionBar from './project-details/BulkActionBar';
import TaskDetailModal from './project-details/TaskDetailModal';
import ImportTasksModal from './project-details/ImportTasksModal';
import ShareBoardModal from './project-details/ShareBoardModal';
import MilestoneModal from './project-details/MilestoneModal';
import MembersModal from './project-details/MembersModal';
import LabelsModal from './project-details/LabelsModal';
import DatesModal from './project-details/DatesModal';
import AttachmentModal from './project-details/AttachmentModal';
import BackgroundModal from './project-details/BackgroundModal';
import SettingsModal from './project-details/SettingsModal';
import GoalModal from './project-details/GoalModal';
import DeliverableModal from './project-details/DeliverableModal';
import SprintModal from './project-details/SprintModal';
import CreateTaskModal from './project-details/CreateTaskModal';
import ReleaseModal from './project-details/ReleaseModal';
import RetroModal from './project-details/RetroModal';
import AnnounceModal from './project-details/AnnounceModal';
import BackgroundCustomModal from './project-details/BackgroundCustomModal';
import TimeTrackingModal from './project-details/TimeTrackingModal';
import CapacityModal from './project-details/CapacityModal';
import AiSuggestModal from './project-details/AiSuggestModal';
import AiProjectPlanModal from './project-details/AiProjectPlanModal';

const ProjectDetails = () => {
    const { id, taskId } = useParams();
    const navigate = useNavigate();
    const { user } = useAuthStore();
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [project, setProject] = useState(null);
    const [tasks, setTasks] = useState([]);
    const [phases, setPhases] = useState([]);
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
        parent_task: null,
        phase: null
    });
    const [sprints, setSprints] = useState([]);
    const [taskTemplates, setTaskTemplates] = useState([]);
    useEffect(() => {
        api.get('/projects/task-templates/').then(r => setTaskTemplates(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    }, []);
    const [richTextFiles, setRichTextFiles] = useState([]);
    useEffect(() => {
        api.get('/knowledge/documents/')
            .then(r => setRichTextFiles((r.data.results || r.data || []).filter(d => d.file_url)))
            .catch(() => {});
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
    const [dependencyResults, setDependencyResults] = useState([]);
    const [isSearchingDependencies, setIsSearchingDependencies] = useState(false);
    const dependencySearchSeq = useRef(0);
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
    const [settingsForm, setSettingsForm] = useState({ name: '', description: '', budget: '', budget_currency: 'USD', hourly_rate: '', actual_cost: '', portfolio: '', program: '' });
    const [portfolios, setPortfolios] = useState([]);
    const [programs, setPrograms] = useState([]);
    const [newStatusName, setNewStatusName] = useState('');
    const [newStatusColor, setNewStatusColor] = useState('#E3E6EB');
    const [newStatusCategory, setNewStatusCategory] = useState('TODO');

    // Bulk operations
    const [selectedTaskIds, setSelectedTaskIds] = useState([]);
    const [isBulkMode, setIsBulkMode] = useState(false);
    const [archivedTasks, setArchivedTasks] = useState([]);
    const [showArchivedTasks, setShowArchivedTasks] = useState(false);
    const [projectSavedViews, setProjectSavedViews] = useState([]);
    const [activeSavedViewId, setActiveSavedViewId] = useState(null);
    const [tableFilters, setTableFilters] = useState({ search: '', statusFilter: 'ALL', priorityFilter: 'ALL', sortField: 'id', sortAsc: true });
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
    const [showAiPlanModal, setShowAiPlanModal] = useState(false);
    const [aiPlanDescription, setAiPlanDescription] = useState('');
    const [aiProjectPlan, setAiProjectPlan] = useState(null);
    const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
    const [selectedPlanTasks, setSelectedPlanTasks] = useState([]);
    const [isAddingPlanTasks, setIsAddingPlanTasks] = useState(false);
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
    const [isSavingRiskReport, setIsSavingRiskReport] = useState(false);
    const [riskReportSaved, setRiskReportSaved] = useState(false);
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

    const fetchPhases = async () => {
        try {
            const res = await api.get(`/projects/phases/?project_id=${id}`);
            setPhases(Array.isArray(res.data) ? res.data : (res.data?.results || []));
        } catch (_) {}
    };

    const fetchProjectDetails = async () => {
        try {
            const [projectRes, tasksRes, userRes, sprintRes, releaseRes, retrosRes, capacityRes, activityRes, announceRes, notifyRes] = await Promise.all([
                api.get(`/projects/projects/${id}/`),
                api.get(`/projects/tasks/?project_id=${id}&include_archived=1`),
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
            const allProjectTasks = Array.isArray(tasksRes.data) ? tasksRes.data : (tasksRes.data?.results || []);
            setTasks(allProjectTasks.filter(t => !t.is_archived));
            setArchivedTasks(allProjectTasks.filter(t => t.is_archived));
            setAllUsers(userRes.data);
            setSprints(sprintRes.data);
            setReleases(releaseRes.data);
            setRetrospectives(retrosRes.data);
            setCapacities(capacityRes.data);
            setAuditLogs(activityRes.data);
            setAnnouncements(announceRes.data);
            setNotifications(notifyRes.data);
            fetchPhases();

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

            // Fetch portfolios and programs for project settings
            try {
                const [portsRes, progsRes] = await Promise.all([
                    api.get('/projects/portfolios/'),
                    api.get('/projects/programs/'),
                ]);
                setPortfolios(Array.isArray(portsRes.data) ? portsRes.data : (portsRes.data?.results || []));
                setPrograms(Array.isArray(progsRes.data) ? progsRes.data : (progsRes.data?.results || []));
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

    const applyProjectSavedView = (sv, silent = false) => {
        const f = sv.filters || {};
        const boardFilters = f.board || {};
        const savedTable = f.table || {};
        setGroupBy(boardFilters.groupBy || 'none');
        setProjectSearchQuery(boardFilters.searchQuery || '');
        setFilterPriority(boardFilters.priority || 'ALL');
        setFilterAssignee(boardFilters.assignee || 'ALL');
        setFilterType(boardFilters.type || 'ALL');
        setTableFilters({
            search: savedTable.search || '',
            statusFilter: savedTable.statusFilter || 'ALL',
            priorityFilter: savedTable.priorityFilter || 'ALL',
            sortField: savedTable.sortField || 'id',
            sortAsc: savedTable.sortAsc !== undefined ? !!savedTable.sortAsc : true,
        });
        setActiveSavedViewId(sv.id);
        if (f.view) setViewMode(f.view);
        if (!silent) showToast(`Applied view "${sv.name}"`, 'info');
    };

    const fetchProjectSavedViews = async () => {
        try {
            const res = await api.get(`/knowledge/saved-views/?view_type=project_${id}`);
            const views = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            setProjectSavedViews(views);
            setActiveSavedViewId(null);
            const defaultView = views.find(v => v.is_default);
            if (defaultView) applyProjectSavedView(defaultView, true);
        } catch (_) {
            setProjectSavedViews([]);
        }
    };

    useEffect(() => {
        if (id) fetchProjectSavedViews();
    }, [id]);

    const handleSaveProjectView = async ({ name, shared }) => {
        try {
            const res = await api.post('/knowledge/saved-views/', {
                name,
                view_type: `project_${id}`,
                is_shared: shared,
                filters: {
                    project: Number(id),
                    view: viewMode,
                    board: {
                        groupBy,
                        searchQuery: projectSearchQuery,
                        priority: filterPriority,
                        assignee: filterAssignee,
                        type: filterType,
                    },
                    table: tableFilters,
                },
            });
            setProjectSavedViews(prev => [...prev, res.data]);
            setActiveSavedViewId(res.data.id);
            showToast(`Saved view "${res.data.name}"`, 'success');
            return true;
        } catch (error) {
            showToast(error?.response?.data?.detail || 'Failed to save view.', 'error');
            return false;
        }
    };

    const handleDeleteProjectView = async (viewId) => {
        try {
            await api.delete(`/knowledge/saved-views/${viewId}/`);
            setProjectSavedViews(prev => prev.filter(v => v.id !== viewId));
            if (activeSavedViewId === viewId) setActiveSavedViewId(null);
            showToast('Saved view deleted.', 'info');
        } catch (error) {
            showToast(error?.response?.data?.detail || 'Failed to delete saved view.', 'error');
        }
    };

    const handleSetDefaultProjectView = async (viewId) => {
        try {
            await api.post(`/knowledge/saved-views/${viewId}/set_default/`);
            setProjectSavedViews(prev => prev.map(v => ({ ...v, is_default: v.id === viewId })));
            showToast('Default view updated.', 'success');
        } catch (error) {
            showToast(error?.response?.data?.detail || 'Failed to set default view.', 'error');
        }
    };

    const handleResetProjectView = () => {
        setGroupBy('none');
        setProjectSearchQuery('');
        setFilterPriority('ALL');
        setFilterAssignee('ALL');
        setFilterType('ALL');
        setTableFilters({ search: '', statusFilter: 'ALL', priorityFilter: 'ALL', sortField: 'id', sortAsc: true });
        setActiveSavedViewId(null);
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
                description: newTask.description?.trim() || '',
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
                parent_task: null,
        phase: null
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

    const handleBulkOperation = async (operation, value = null, fields = null) => {
        try {
            await api.post('/projects/tasks/bulk_operation/', {
                ids: selectedTaskIds,
                operation,
                value,
                ...(fields ? { fields } : {}),
            });
            showToast(`Bulk ${operation} successful`, 'success');
            setSelectedTaskIds([]);
            setIsBulkMode(false);
            fetchProjectDetails();
        } catch (error) {
            showToast("Bulk operation failed", 'error');
        }
    };

    const handleToggleTaskArchive = async (taskId, archive) => {
        try {
            await api.post(`/projects/tasks/${taskId}/${archive ? 'archive' : 'unarchive'}/`);
            showToast(archive ? 'Task archived.' : 'Task unarchived.', 'success');
            setSelectedTaskIds(prev => prev.filter(id => id !== taskId));
            setSelectedTask(prev => (prev && prev.id === taskId ? { ...prev, is_archived: archive } : prev));
            if (archive) setSelectedTask(null);
            await fetchProjectDetails();
        } catch (error) {
            showToast(error.response?.data?.error || error.response?.data?.detail || 'Could not change archive state.', 'error');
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
        setRiskReportSaved(false);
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

    const handleSaveRiskReport = async () => {
        if (!projectRiskData || isSavingRiskReport) return;
        setIsSavingRiskReport(true);
        try {
            await api.post('/ai/reports/', {
                title: `${project?.name || 'Project'} risk review`.slice(0, 200),
                report_type: 'RISK',
                project: project?.id || id,
                summary: projectRiskData.summary || '',
                content: projectRiskData,
            });
            setRiskReportSaved(true);
            showToast('Risk report saved.', 'success');
        } catch (err) {
            showToast('Could not save the risk report.', 'error');
        } finally {
            setIsSavingRiskReport(false);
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

    const handleOpenAiPlan = () => {
        setAiPlanDescription(project?.description || '');
        setAiProjectPlan(null);
        setSelectedPlanTasks([]);
        setShowAiPlanModal(true);
    };

    const handleGenerateProjectPlan = async () => {
        const description = aiPlanDescription.trim();
        if (!description) {
            showToast('Describe the project first', 'info');
            return;
        }
        setIsGeneratingPlan(true);
        try {
            const res = await api.post('/ai/project-plan/', {
                description,
                project_id: id,
                project_name: project?.name || '',
            });
            setAiProjectPlan(res.data);
            const keys = (res.data.phases || []).flatMap((phase, pi) =>
                (phase.tasks || []).map((_, ti) => `${pi}-${ti}`)
            );
            setSelectedPlanTasks(keys);
        } catch (err) {
            console.error('Failed to generate project plan:', err);
            showToast(err.response?.data?.error || 'Failed to generate project plan', 'error');
        } finally {
            setIsGeneratingPlan(false);
        }
    };

    const handleAddPlanTasks = async () => {
        const planPhases = aiProjectPlan?.phases || [];
        const selectedRows = [];
        planPhases.forEach((phase, pi) => {
            (phase.tasks || []).forEach((task, ti) => {
                if (selectedPlanTasks.includes(`${pi}-${ti}`)) {
                    selectedRows.push({ pi, phase, task });
                }
            });
        });
        if (selectedRows.length === 0) {
            showToast('Select at least one task to add', 'info');
            return;
        }
        setIsAddingPlanTasks(true);
        const boardStatus = project?.custom_statuses?.[0]?.name || 'TODO';
        try {
            const phaseIds = {};
            planPhases.forEach((phase, pi) => {
                const existing = (phases || []).find(
                    row => (row.name || '').toLowerCase() === (phase.name || '').toLowerCase()
                );
                if (existing) phaseIds[pi] = existing.id;
            });
            let nextOrder = (phases || []).length;
            let added = 0;
            for (const { pi, phase, task } of selectedRows) {
                if (!phaseIds[pi]) {
                    const phaseRes = await api.post('/projects/phases/', {
                        project: id,
                        name: phase.name,
                        description: phase.description || '',
                        order: nextOrder,
                    });
                    phaseIds[pi] = phaseRes.data.id;
                    nextOrder += 1;
                }
                await api.post('/projects/tasks/', {
                    title: task.title,
                    description: task.description || '',
                    priority: task.priority || 'MEDIUM',
                    project: id,
                    status: boardStatus,
                    phase: phaseIds[pi],
                    story_points: Math.round(Number(task.estimated_hours) || 2),
                    estimated_hours: Number(task.estimated_hours) || 0,
                });
                added += 1;
            }
            setShowAiPlanModal(false);
            setAiProjectPlan(null);
            setSelectedPlanTasks([]);
            fetchProjectDetails();
            fetchPhases();
            showToast(`Added ${added} plan task${added === 1 ? '' : 's'} to the board!`, 'success');
        } catch (err) {
            console.error('Failed to add project plan tasks:', err);
            showToast(err.response?.data?.error || err.response?.data?.detail || 'Failed to add plan tasks to board', 'error');
        } finally {
            setIsAddingPlanTasks(false);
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

    const [isDuplicatingProject, setIsDuplicatingProject] = useState(false);
    const handleDuplicateProject = async () => {
        if (!project) return;
        const ok = await confirm({
            title: 'Duplicate project?',
            message: `This creates a new project with a copy of the tasks, columns, phases and other content from "${project.name}".`,
            confirmText: 'Duplicate project',
            isDanger: false,
        });
        if (!ok) return;
        setIsDuplicatingProject(true);
        try {
            const res = await api.post(`/projects/projects/${id}/duplicate/`);
            setShowSettingsModal(false);
            showToast('Project duplicated!', 'success');
            navigate(`/projects/${res.data.id}`);
        } catch (err) {
            console.error('Failed to duplicate project', err);
            showToast(err.response?.data?.error || 'Failed to duplicate project', 'error');
        } finally {
            setIsDuplicatingProject(false);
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

    const searchDependencyTasks = async (query) => {
        if (!selectedTask) return;
        const seq = ++dependencySearchSeq.current;
        setIsSearchingDependencies(true);
        try {
            const params = { task_id: selectedTask.id };
            if (query.trim()) params.search = query.trim();
            const res = await api.get('/projects/tasks/linkable/', { params });
            if (seq === dependencySearchSeq.current) {
                setDependencyResults(Array.isArray(res.data) ? res.data : (res.data?.results || []));
            }
        } catch (error) {
            if (seq === dependencySearchSeq.current) setDependencyResults([]);
        } finally {
            if (seq === dependencySearchSeq.current) setIsSearchingDependencies(false);
        }
    };

    const handleDependencySearchChange = (value) => {
        setDependencySearch(value);
        searchDependencyTasks(value);
    };

    const handleOpenDependencyLinker = () => {
        setShowDependencyInput(true);
        setDependencySearch('');
        setDependencyResults([]);
        searchDependencyTasks('');
    };

    const handleAddDependency = async (depId) => {
        const currentDeps = selectedTask.dependencies || [];
        if (currentDeps.includes(depId)) return;
        try {
            await api.patch(`/projects/tasks/${selectedTask.id}/`, {
                dependencies: [...currentDeps, depId]
            });
            fetchProjectDetails();
            showToast('Task linked', 'success');
            setShowDependencyInput(false);
            setDependencySearch('');
            setDependencyResults([]);
            setIsSearchingDependencies(false);
            dependencySearchSeq.current += 1;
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
            showToast('Task link removed', 'success');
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
            portfolio: project.portfolio ?? '',
            program: project.program ?? '',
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
                portfolio: settingsForm.portfolio || null,
                program: settingsForm.program || null,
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
            <ProjectHeader
                AlertCircle={AlertCircle}
                Kanban={Kanban}
                MoreHorizontal={MoreHorizontal}
                Plus={Plus}
                Share2={Share2}
                Star={Star}
                changeBackground={changeBackground}
                columns={columns}
                copyBoardLink={copyBoardLink}
                handleAnalyzeProjectRisk={handleAnalyzeProjectRisk}
                handleGenerateProjectSummary={handleGenerateProjectSummary}
                handleOpenAiSuggest={handleOpenAiSuggest}
                handleOpenAiPlan={handleOpenAiPlan}
                handleToggleStar={handleToggleStar}
                id={id}
                isGeneratingProjectSummary={isGeneratingProjectSummary}
                openSettings={openSettings}
                printBoard={printBoard}
                project={project}
                setImportFile={setImportFile}
                setImportResult={setImportResult}
                setIsTaskModalOpen={setIsTaskModalOpen}
                setShowImportModal={setShowImportModal}
                setShowMembersModal={setShowMembersModal}
                setShowMoreMenu={setShowMoreMenu}
                setShowShareModal={setShowShareModal}
                setViewMode={setViewMode}
                showMoreMenu={showMoreMenu}
                tasks={tasks}
                user={user}
                viewMode={viewMode}
            />

            {/* AI Executive Project Summary Banner (US-005) */}
            <ProjectSummaryBanner
                Copy={Copy}
                X={X}
                projectExecutiveSummary={projectExecutiveSummary}
                setProjectExecutiveSummary={setProjectExecutiveSummary}
                showToast={showToast}
            />

            <ProjectViewProvider
                value={{
                    BaselinesView, BoardFilters, BoardView, CalendarTab, CollaborationView, GridView,
                    ListView, MindMapView, OverviewView, PhasesView, ReleasesView,
                    ReportsView, RisksView, RoadmapView, TableView, TimelineTab,
                    TimesheetsView, WhiteboardView, WorkloadAIBalance, WorkloadResources,
                    allProjectsList, allUsers, announcements, archivedTasks, auditLogs, availableTags,
                    capacities, chatFile, chatMessages, collaborateMode, columns, confirm,
                    editingTimeEntry, fetchProjectDetails, fetchReportData, filterAssignee,
                    filterPriority, filterType, filteredProjectTasks, getIssueTypeIcon,
                    activeSavedViewId, groupBy, handleApplyProjectView: applyProjectSavedView,
                    handleDeleteCard, handleDeleteProjectView, handleDuplicateTask, handleQuickAddCard,
                    handleResetProjectView, handleSaveProjectView, handleSetDefaultProjectView,
                    projectSavedViews, tableFilters, setTableFilters,
                    handleSendChat, handleToggleDeliverable, handleToggleGoal,
                    handleToggleReaction, handleToggleRelease, handleToggleTaskArchive, handleUpdateTask, id,
                    isAddingCard, isBalancingWorkload, isBulkMode, isLoadingReports,
                    navigate, newChatText, newSubName, notifications, onDragOver,
                    onDragStart, onDrop, openSettings, project, projectSearchQuery, releases,
                    reportData, reportType, retrospectives, rootTasks, selectedDepId,
                    selectedReportSprint, selectedTaskIds, setActiveSprintForRetro,
                    setChatFile, setCollaborateMode, setEditingTimeEntry, setFilterAssignee,
                    setFilterPriority, setFilterType, setGroupBy, setIsAddingCard,
                    setIsBalancingWorkload, setIsBulkMode, setIsRoadmapModalOpen,
                    setIsTaskModalOpen, setNewChatText, setNewSubName, setProject,
                    setProjectSearchQuery, setReportType, setSelectedDepId, setShowArchivedTasks, showArchivedTasks,
                    setSelectedReportSprint, setSelectedTask, setSelectedTaskIds,
                    setShowAnnounceModal, setShowCapacityModal, setShowDeliverableModal,
                    setShowGoalModal, setShowManageDeps, setShowNewSubForm,
                    setShowReleaseModal, setShowRetroModal, setShowSprintModal,
                    setShowTimeModal, setViewMode, setWorkloadRecs, showManageDeps,
                    showNewSubForm, showToast, sprints, swimlanes, tasks, timeEntries,
                    timeStats, user, viewMode, workloadRecs,
                    onPhasesChange: fetchPhases,
                }}
            >
                <ProjectMainContent />
            </ProjectViewProvider>

            {/* Floating Bulk Action Bar */}
            <BulkActionBar
                Layers={Layers}
                Trash2={Trash2}
                X={X}
                columns={columns}
                confirm={confirm}
                handleBulkOperation={handleBulkOperation}
                selectedTaskIds={selectedTaskIds}
                setIsBulkMode={setIsBulkMode}
                setSelectedTaskIds={setSelectedTaskIds}
                allUsers={allUsers}
                availableTags={availableTags}
            />

            {/* Card Detail Modal */}
            <TaskDetailModal
                BookmarkPlus={BookmarkPlus}
                Check={Check}
                CheckSquare={CheckSquare}
                Clock={Clock}
                Copy={Copy}
                Flag={Flag}
                GitMerge={GitMerge}
                Loader2={Loader2}
                PRESET_TAG_COLORS={PRESET_TAG_COLORS}
                Paperclip={Paperclip}
                Plus={Plus}
                Repeat={Repeat}
                RichTextEditor={RichTextEditor}
                richTextFiles={richTextFiles}
                Star={Star}
                Tag={Tag}
                Trash2={Trash2}
                TrendingUp={TrendingUp}
                Users={Users}
                X={X}
                activeTimer={activeTimer}
                aiSummary={aiSummary}
                allUsers={allUsers}
                api={api}
                assigneeSearchQuery={assigneeSearchQuery}
                auditLogs={auditLogs}
                availableTags={availableTags}
                checklistItems={checklistItems}
                columns={columns}
                comments={comments}
                customFieldDefs={customFieldDefs}
                dependencyResults={dependencyResults}
                dependencySearch={dependencySearch}
                elapsedTime={elapsedTime}
                fetchProjectDetails={fetchProjectDetails}
                formatTime={formatTime}
                getPriorityColor={getPriorityColor}
                handleAddChecklistItem={handleAddChecklistItem}
                handleAddDependency={handleAddDependency}
                handleAddSubtask={handleAddSubtask}
                handleDependencySearchChange={handleDependencySearchChange}
                handleOpenDependencyLinker={handleOpenDependencyLinker}
                isSearchingDependencies={isSearchingDependencies}
                handleAiBreakdownSubtasks={handleAiBreakdownSubtasks}
                handleCreateInlineTag={handleCreateInlineTag}
                handleDeleteCard={handleDeleteCard}
                handleDeleteChecklistItem={handleDeleteChecklistItem}
                handleDuplicateTask={handleDuplicateTask}
                handleGenerateTaskSummary={handleGenerateTaskSummary}
                handleMoveCard={handleMoveCard}
                handlePostComment={handlePostComment}
                handleRemoveDependency={handleRemoveDependency}
                handleToggleAssignee={handleToggleAssignee}
                handleToggleChecklistItem={handleToggleChecklistItem}
                handleToggleSubtaskStatus={handleToggleSubtaskStatus}
                handleToggleTaskTag={handleToggleTaskTag}
                handleToggleTaskArchive={handleToggleTaskArchive}
                handleUpdateTask={handleUpdateTask}
                isAiBreakingDown={isAiBreakingDown}
                isCreatingTag={isCreatingTag}
                isDuplicatingTask={isDuplicatingTask}
                isSummarizingTask={isSummarizingTask}
                navigate={navigate}
                newChecklistText={newChecklistText}
                newComment={newComment}
                newSubtaskTitle={newSubtaskTitle}
                newTagColor={newTagColor}
                newTagName={newTagName}
                project={project}
                phases={phases}
                replyText={replyText}
                replyingTo={replyingTo}
                selectedTask={selectedTask}
                setAiSummary={setAiSummary}
                setAssigneeSearchQuery={setAssigneeSearchQuery}
                setDependencySearch={setDependencySearch}
                setNewChecklistText={setNewChecklistText}
                setNewComment={setNewComment}
                setNewSubtaskTitle={setNewSubtaskTitle}
                setNewTagColor={setNewTagColor}
                setNewTagName={setNewTagName}
                setReplyText={setReplyText}
                setReplyingTo={setReplyingTo}
                setSelectedTask={setSelectedTask}
                setShowAssigneeDropdown={setShowAssigneeDropdown}
                setShowAttachmentModal={setShowAttachmentModal}
                setShowDatesModal={setShowDatesModal}
                setShowDependencyInput={setShowDependencyInput}
                setShowInlineTagCreate={setShowInlineTagCreate}
                setShowLabelsModal={setShowLabelsModal}
                setShowMembersModal={setShowMembersModal}
                setShowSubtaskInput={setShowSubtaskInput}
                setTaskTemplates={setTaskTemplates}
                showAssigneeDropdown={showAssigneeDropdown}
                showDependencyInput={showDependencyInput}
                showInlineTagCreate={showInlineTagCreate}
                showSubtaskInput={showSubtaskInput}
                showToast={showToast}
                startTimer={startTimer}
                stopTimer={stopTimer}
                tasks={tasks}
                user={user}
            />

            {/* CSV import modal */}
            <ImportTasksModal
                Upload={Upload}
                X={X}
                handleImportCsv={handleImportCsv}
                importFile={importFile}
                importResult={importResult}
                isImporting={isImporting}
                project={project}
                setImportFile={setImportFile}
                setImportResult={setImportResult}
                setShowImportModal={setShowImportModal}
                showImportModal={showImportModal}
            />

            {/* Share Modal (Redesigned) */}
            <ShareBoardModal
                Share2={Share2}
                Trash2={Trash2}
                X={X}
                canManageProjectMembers={canManageProjectMembers}
                copyShareLink={copyShareLink}
                handleRemoveProjectMember={handleRemoveProjectMember}
                handleSetMemberRole={handleSetMemberRole}
                handleShareBoard={handleShareBoard}
                memberRoleValue={memberRoleValue}
                project={project}
                setShareEmail={setShareEmail}
                setShowShareModal={setShowShareModal}
                shareEmail={shareEmail}
                showShareModal={showShareModal}
            />

            {/* Milestone Modal */}
            <MilestoneModal
                X={X}
                handleCreateMilestone={handleCreateMilestone}
                isRoadmapModalOpen={isRoadmapModalOpen}
                newMilestone={newMilestone}
                setIsRoadmapModalOpen={setIsRoadmapModalOpen}
                setNewMilestone={setNewMilestone}
            />

            {/* Members Modal */}
            <MembersModal
                Trash2={Trash2}
                X={X}
                allUsers={allUsers}
                canManageProjectMembers={canManageProjectMembers}
                handleAssignMember={handleAssignMember}
                handleRemoveProjectMember={handleRemoveProjectMember}
                handleSetMemberRole={handleSetMemberRole}
                handleToggleAssignee={handleToggleAssignee}
                memberRoleValue={memberRoleValue}
                memberSearchQuery={memberSearchQuery}
                newMemberRole={newMemberRole}
                pendingMemberId={pendingMemberId}
                project={project}
                selectedTask={selectedTask}
                setMemberSearchQuery={setMemberSearchQuery}
                setNewMemberRole={setNewMemberRole}
                setPendingMemberId={setPendingMemberId}
                setShowMembersModal={setShowMembersModal}
                showMembersModal={showMembersModal}
            />

            {/* Labels Modal */}
            <LabelsModal
                Check={Check}
                PRESET_TAG_COLORS={PRESET_TAG_COLORS}
                X={X}
                availableTags={availableTags}
                getPriorityColor={getPriorityColor}
                handleCreateInlineTag={handleCreateInlineTag}
                handleToggleTaskTag={handleToggleTaskTag}
                handleUpdatePriority={handleUpdatePriority}
                isCreatingTag={isCreatingTag}
                newTagColor={newTagColor}
                newTagName={newTagName}
                selectedTask={selectedTask}
                setNewTagColor={setNewTagColor}
                setNewTagName={setNewTagName}
                setShowLabelsModal={setShowLabelsModal}
                showLabelsModal={showLabelsModal}
            />

            {/* Dates Modal */}
            <DatesModal
                X={X}
                handleUpdateDates={handleUpdateDates}
                handleUpdateTask={handleUpdateTask}
                selectedTask={selectedTask}
                setShowDatesModal={setShowDatesModal}
                setTempDueDate={setTempDueDate}
                setTempStartDate={setTempStartDate}
                showDatesModal={showDatesModal}
                tempDueDate={tempDueDate}
                tempStartDate={tempStartDate}
            />

            {/* Attachment Modal */}
            <AttachmentModal
                Paperclip={Paperclip}
                X={X}
                attachments={attachments}
                handleFileUpload={handleFileUpload}
                selectedFile={selectedFile}
                selectedTask={selectedTask}
                setSelectedFile={setSelectedFile}
                setShowAttachmentModal={setShowAttachmentModal}
                showAttachmentModal={showAttachmentModal}
            />

            {/* Background Modal */}
            <BackgroundModal
                Check={Check}
                X={X}
                handleUpdateBackground={handleUpdateBackground}
                project={project}
                setShowBackgroundModal={setShowBackgroundModal}
                showBackgroundModal={showBackgroundModal}
            />

            {/* Settings Modal */}
            <SettingsModal
                Archive={Archive}
                Copy={Copy}
                Trash2={Trash2}
                X={X}
                handleCreateStatus={handleCreateStatus}
                handleDeleteStatus={handleDeleteStatus}
                handleDuplicateProject={handleDuplicateProject}
                handleMoveStatus={handleMoveStatus}
                handleRenameStatus={handleRenameStatus}
                handleSaveAsTemplate={handleSaveAsTemplate}
                handleSeedDefaultStatuses={handleSeedDefaultStatuses}
                handleToggleArchiveProject={handleToggleArchiveProject}
                handleUpdateProjectSettings={handleUpdateProjectSettings}
                handleUpdateStatusField={handleUpdateStatusField}
                isDuplicatingProject={isDuplicatingProject}
                isSavingTemplate={isSavingTemplate}
                newStatusCategory={newStatusCategory}
                newStatusColor={newStatusColor}
                newStatusName={newStatusName}
                portfolios={portfolios}
                programs={programs}
                project={project}
                setNewStatusCategory={setNewStatusCategory}
                setNewStatusColor={setNewStatusColor}
                setNewStatusName={setNewStatusName}
                setSettingsForm={setSettingsForm}
                setShowSettingsModal={setShowSettingsModal}
                settingsForm={settingsForm}
                showSettingsModal={showSettingsModal}
            />

            {/* Goal Modal */}
            <GoalModal
                X={X}
                handleCreateGoal={handleCreateGoal}
                newGoal={newGoal}
                setNewGoal={setNewGoal}
                setShowGoalModal={setShowGoalModal}
                showGoalModal={showGoalModal}
            />

            {/* Deliverable Modal */}
            <DeliverableModal
                X={X}
                handleCreateDeliverable={handleCreateDeliverable}
                newDeliverable={newDeliverable}
                project={project}
                setNewDeliverable={setNewDeliverable}
                setShowDeliverableModal={setShowDeliverableModal}
                showDeliverableModal={showDeliverableModal}
            />
            {/* Sprint Modal */}
            <SprintModal
                X={X}
                handleCreateSprint={handleCreateSprint}
                newSprint={newSprint}
                setNewSprint={setNewSprint}
                setShowSprintModal={setShowSprintModal}
                showSprintModal={showSprintModal}
            />

            {/* Create Task Modal */}
            <CreateTaskModal
                Check={Check}
                PRESET_TAG_COLORS={PRESET_TAG_COLORS}
                Plus={Plus}
                RichTextEditor={RichTextEditor}
                richTextFiles={richTextFiles}
                X={X}
                allUsers={allUsers}
                availableTags={availableTags}
                getIssueTypeIcon={getIssueTypeIcon}
                handleCreateInlineTag={handleCreateInlineTag}
                handleCreateTask={handleCreateTask}
                handleSaveAsTemplate={handleSaveAsTemplate}
                handleSuggestPriority={handleSuggestPriority}
                isCreatingTag={isCreatingTag}
                isSavingTemplate={isSavingTemplate}
                isSuggestingPriority={isSuggestingPriority}
                isTaskModalOpen={isTaskModalOpen}
                newTagColor={newTagColor}
                newTagName={newTagName}
                newTask={newTask}
                phases={phases}
                project={project}
                selectedAssigneeIds={selectedAssigneeIds}
                selectedTagIds={selectedTagIds}
                setIsTaskModalOpen={setIsTaskModalOpen}
                setNewTagColor={setNewTagColor}
                setNewTagName={setNewTagName}
                setNewTask={setNewTask}
                setSelectedAssigneeIds={setSelectedAssigneeIds}
                setSelectedTagIds={setSelectedTagIds}
                setShowInlineTagCreate={setShowInlineTagCreate}
                showInlineTagCreate={showInlineTagCreate}
                taskTemplates={taskTemplates}
                tasks={tasks}
            />

            {/* Release Modal */}
            <ReleaseModal
                X={X}
                handleCreateRelease={handleCreateRelease}
                newRelease={newRelease}
                setNewRelease={setNewRelease}
                setShowReleaseModal={setShowReleaseModal}
                showReleaseModal={showReleaseModal}
            />

            {/* Sprint Retrospective Modal */}
            <RetroModal
                Loader2={Loader2}
                X={X}
                activeSprintForRetro={activeSprintForRetro}
                handleAiGenerateRetro={handleAiGenerateRetro}
                handleCreateRetro={handleCreateRetro}
                isGeneratingAiRetro={isGeneratingAiRetro}
                newRetro={newRetro}
                setNewRetro={setNewRetro}
                setShowRetroModal={setShowRetroModal}
                showRetroModal={showRetroModal}
            />

            {/* Announcement Modal */}
            <AnnounceModal
                Flag={Flag}
                X={X}
                handleCreateAnnouncement={handleCreateAnnouncement}
                newAnnounce={newAnnounce}
                setNewAnnounce={setNewAnnounce}
                setShowAnnounceModal={setShowAnnounceModal}
                showAnnounceModal={showAnnounceModal}
            />

            {/* Background Customization Modal */}
            <BackgroundCustomModal
                X={X}
                handleUpdateBackground={handleUpdateBackground}
                project={project}
                setShowBackgroundModal={setShowBackgroundModal}
                showBackgroundModal={showBackgroundModal}
            />
            {/* Time Tracking Modal */}
            <TimeTrackingModal
                Clock={Clock}
                X={X}
                handleLogTime={handleLogTime}
                newTimeEntry={newTimeEntry}
                project={project}
                setNewTimeEntry={setNewTimeEntry}
                setShowTimeModal={setShowTimeModal}
                showTimeModal={showTimeModal}
                tasks={tasks}
            />
            {/* Capacity Planning Modal */}
            <CapacityModal
                PieChart={PieChart}
                X={X}
                api={api}
                fetchProjectDetails={fetchProjectDetails}
                memberCapacities={memberCapacities}
                project={project}
                setMemberCapacities={setMemberCapacities}
                setShowCapacityModal={setShowCapacityModal}
                showCapacityModal={showCapacityModal}
                showToast={showToast}
            />

            {/* AI Sprint & Task Suggester Modal */}
            <AiSuggestModal
                Loader2={Loader2}
                SkeletonList={SkeletonList}
                X={X}
                aiSuggestedTasks={aiSuggestedTasks}
                handleAddSelectedAiTasks={handleAddSelectedAiTasks}
                handleOpenAiSuggest={handleOpenAiSuggest}
                isAddingAiTasks={isAddingAiTasks}
                isSuggestingTasks={isSuggestingTasks}
                selectedAiTaskIndices={selectedAiTaskIndices}
                setSelectedAiTaskIndices={setSelectedAiTaskIndices}
                setShowAiSuggestModal={setShowAiSuggestModal}
                showAiSuggestModal={showAiSuggestModal}
            />

            <AiProjectPlanModal
                Loader2={Loader2}
                SkeletonList={SkeletonList}
                X={X}
                aiPlanDescription={aiPlanDescription}
                aiProjectPlan={aiProjectPlan}
                generateProjectPlan={handleGenerateProjectPlan}
                handleAddPlanTasks={handleAddPlanTasks}
                isAddingPlanTasks={isAddingPlanTasks}
                isGeneratingPlan={isGeneratingPlan}
                selectedPlanTasks={selectedPlanTasks}
                setAiPlanDescription={setAiPlanDescription}
                setSelectedPlanTasks={setSelectedPlanTasks}
                setShowAiPlanModal={setShowAiPlanModal}
                showAiPlanModal={showAiPlanModal}
            />

            <AiRiskModal
                isOpen={showAiRiskModal}
                onClose={() => setShowAiRiskModal(false)}
                isLoading={isLoadingRisk}
                riskData={projectRiskData}
                onRerun={handleAnalyzeProjectRisk}
                onSave={handleSaveRiskReport}
                isSaving={isSavingRiskReport}
                saved={riskReportSaved}
            />
        </div >
    );
};

export default ProjectDetails;
