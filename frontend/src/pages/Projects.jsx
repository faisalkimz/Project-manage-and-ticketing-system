import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
    Plus, Search, Star, Users, X, Tag, Copy, Archive, Shield, RotateCcw,
    Bell, GitBranch, Globe, LayoutGrid
} from 'lucide-react';
import api from '../services/api';
import useAuthStore from '../store/authStore';
import useWorkspaceStore from '../store/workspaceStore';
import { useToast } from '../components/Toast';
import Breadcrumbs from '../components/Breadcrumbs';

const VISIBILITY = {
    PRIVATE: { icon: Shield, label: 'Private' },
    TEAM_ONLY: { icon: Users, label: 'Team only' },
    PUBLIC: { icon: Globe, label: 'Public' },
};

const HEALTH = {
    HEALTHY: { label: 'On track', dot: 'bg-[#2F9E63]' },
    AT_RISK: { label: 'At risk', dot: 'bg-[#D08A2C]' },
    OFF_TRACK: { label: 'Off track', dot: 'bg-[#CF4E42]' },
};

const ProjectCard = ({ project, muted = false, allProjects, onToggleStar, onToggleWatch, onRestore, onDuplicate, canDuplicate = true }) => {
    const visible = VISIBILITY[project.visibility] || VISIBILITY.TEAM_ONLY;
    const VisIcon = visible.icon;
    const health = HEALTH[project.health_status] || HEALTH.HEALTHY;
    const stats = project.task_stats || {};
    const pct = Math.round(stats.percentage || 0);
    const subCount = allProjects.filter(p => p.parent_project === project.id).length;
    const endDate = project.end_date
        ? new Date(project.end_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : null;

    return (
        <Link
            to={`/projects/${project.id}`}
            className={`group panel p-4 flex flex-col transition-colors hover:border-[#D5D9E0] ${muted ? 'opacity-70 hover:opacity-100' : ''}`}
        >
            <div className="flex items-start gap-2.5">
                <span className="w-7 h-7 rounded bg-[#F6F7F9] border border-[#E3E6EB] text-[10px] font-semibold text-[#4B5563] flex items-center justify-center shrink-0">
                    {(project.key || project.name?.[0] || '?').slice(0, 3).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                    <h3 className="text-[13.5px] font-semibold text-[#1B1F27] truncate leading-tight group-hover:text-[#3B54D6] transition-colors">
                        {project.name}
                    </h3>
                    <p className="text-[11.5px] text-[#697180] truncate mt-0.5 flex items-center gap-1">
                        <VisIcon size={10} className="shrink-0" />
                        <span>{visible.label}</span>
                        {project.category_details && <><span>·</span><span className="truncate">{project.category_details.name}</span></>}
                        {subCount > 0 && <><span>·</span><span className="flex items-center gap-0.5"><GitBranch size={9} />{subCount}</span></>}
                    </p>
                </div>
                <div className="flex items-center -mr-1 shrink-0">
                    {canDuplicate && (
                        <button
                            onClick={(e) => onDuplicate(e, project.id)}
                            className="p-1 rounded transition-colors text-[#C9CFD9] opacity-0 group-hover:opacity-100 hover:bg-[#F6F7F9] hover:text-[#3B54D6]"
                            title="Duplicate project"
                            aria-label={`Duplicate ${project.name}`}
                        >
                            <Copy size={12} />
                        </button>
                    )}
                    <button
                        onClick={(e) => onToggleWatch(e, project.id)}
                        className={`p-1 rounded transition-colors hover:bg-[#F6F7F9] ${project.is_watching ? 'text-[#D08A2C]' : 'text-[#C9CFD9] opacity-0 group-hover:opacity-100'}`}
                        title={project.is_watching ? 'Stop watching' : 'Watch project'}
                    >
                        <Bell size={12} fill={project.is_watching ? 'currentColor' : 'none'} />
                    </button>
                    <button
                        onClick={(e) => onToggleStar(e, project.id)}
                        className={`p-1 rounded hover:bg-[#F6F7F9] transition-colors ${project.is_starred ? 'text-[#E8B33A]' : 'text-[#C9CFD9] opacity-0 group-hover:opacity-100'}`}
                        title={project.is_starred ? 'Remove from starred' : 'Star project'}
                    >
                        <Star size={12} fill={project.is_starred ? 'currentColor' : 'none'} />
                    </button>
                </div>
            </div>

            {project.description && (
                <p className="text-[12px] text-[#697180] line-clamp-2 mt-2">{project.description}</p>
            )}

            <div className="mt-3">
                <div className="flex items-center justify-between mb-1.5 text-[11px] text-[#697180] tabular">
                    <span>{stats.done || 0} of {stats.total || 0} tasks</span>
                    <span>{pct}%</span>
                </div>
                <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-[#E3E6EB] flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] text-[#697180]">
                    <span className={`w-1.5 h-1.5 rounded-full ${health.dot}`} />
                    {health.label}
                    {endDate && <><span className="text-[#C9CFD9]">·</span>{endDate}</>}
                </span>
                <span className="flex -space-x-1">
                    {(project.members_details || []).slice(0, 3).map((m, i) => (
                        <span key={i}
                            className="w-5 h-5 rounded-full bg-[#EEF0F4] border-2 border-white text-[8px] font-semibold text-[#4B5563] flex items-center justify-center"
                            title={m.username}>
                            {m.username?.[0]?.toUpperCase()}
                        </span>
                    ))}
                    {(project.members_details?.length || 0) > 3 && (
                        <span className="w-5 h-5 rounded-full bg-[#F6F7F9] border-2 border-white text-[8px] font-semibold text-[#697180] flex items-center justify-center tabular">
                            +{project.members_details.length - 3}
                        </span>
                    )}
                </span>
            </div>

            {muted && project.is_archived && (
                <div className="mt-2 flex items-center justify-between">
                    <span className="badge bg-[#FBF6E7] text-[#8A6218]">Archived</span>
                    <button
                        type="button"
                        onClick={(e) => onRestore(e, project.id)}
                        className="text-[11px] font-medium text-[#3B54D6] hover:underline flex items-center gap-1"
                    >
                        <RotateCcw size={10} /> Restore
                    </button>
                </div>
            )}
        </Link>
    );
};

const EmptyProjects = ({ title, hint }) => (
    <div className="panel empty-state col-span-full">
        <LayoutGrid size={20} className="text-[#C9CFD9] mb-2" />
        <p className="text-[13px] font-medium text-[#1B1F27]">{title}</p>
        <p className="meta mt-0.5">{hint}</p>
    </div>
);

const Projects = () => {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { showToast } = useToast();
    const { user } = useAuthStore();
    const {
        workspaces, activeWorkspaceId, loaded: workspacesLoaded,
        fetchWorkspaces, setActiveWorkspace,
    } = useWorkspaceStore();
    const activeWorkspace = workspaces.find(ws => ws.id === activeWorkspaceId) || null;

    const [projects, setProjects] = useState([]);
    const [categories, setCategories] = useState([]);
    const [search, setSearch] = useState('');
    const [filterCategory, setFilterCategory] = useState('');
    const [filterVisibility, setFilterVisibility] = useState('');
    const [watchedOnly, setWatchedOnly] = useState(false);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(() => searchParams.get('create') === '1');
    const [newProject, setNewProject] = useState({
        name: '', description: '', start_date: '', end_date: '',
        category: '', visibility: 'TEAM_ONLY', is_template: false, parent_project: ''
    });
    const [selectedTemplateId, setSelectedTemplateId] = useState('');

    const projectsUrl = activeWorkspaceId
        ? `/projects/projects/?workspace=${activeWorkspaceId}`
        : '/projects/projects/';

    const fetchData = async () => {
        try {
            const [projRes, catRes] = await Promise.all([
                api.get(projectsUrl),
                api.get('/projects/categories/')
            ]);
            setProjects(Array.isArray(projRes.data) ? projRes.data : (projRes.data?.results || []));
            setCategories(Array.isArray(catRes.data) ? catRes.data : (catRes.data?.results || []));
        } catch (err) { console.error(err); }
    };

    useEffect(() => {
        if (!workspacesLoaded) fetchWorkspaces().catch(() => {});
    }, [workspacesLoaded, fetchWorkspaces]);

    useEffect(() => {
        let active = true;
        Promise.allSettled([
            api.get(projectsUrl),
            api.get('/projects/categories/'),
        ]).then(([projRes, catRes]) => {
            if (!active) return;
            const unwrap = (res) => {
                if (res.status !== 'fulfilled') return [];
                const data = res.value.data;
                return Array.isArray(data) ? data : (data?.results || []);
            };
            setProjects(unwrap(projRes));
            setCategories(unwrap(catRes));
        });
        return () => { active = false; };
    }, [projectsUrl]);

    const closeCreateModal = () => {
        setIsCreateModalOpen(false);
        if (searchParams.has('create')) {
            const next = new URLSearchParams(searchParams);
            next.delete('create');
            setSearchParams(next, { replace: true });
        }
    };

    const handleCreateProject = async (e) => {
        e.preventDefault();
        if (selectedTemplateId) {
            try {
                const res = await api.post(`/projects/projects/${selectedTemplateId}/create_from_template/`, {
                    name: newProject.name,
                    workspace: activeWorkspaceId || undefined,
                });
                closeCreateModal();
                setSelectedTemplateId('');
                showToast('Project created from template', 'success');
                navigate(`/projects/${res.data.id}`);
                return;
            } catch (err) {
                console.error(err);
                showToast('Failed to create project from template', 'error');
                return;
            }
        }
        try {
            const res = await api.post('/projects/projects/', {
                ...newProject,
                workspace: activeWorkspaceId || undefined,
            });
            closeCreateModal();
            setNewProject({
                name: '', description: '', start_date: '', end_date: '',
                category: '', visibility: 'TEAM_ONLY', is_template: false, parent_project: ''
            });
            showToast('Project created', 'success');
            navigate(`/projects/${res.data.id}`);
        } catch (err) {
            console.error(err);
            showToast('Failed to create project', 'error');
        }
    };

    const handleToggleStar = async (e, projectId) => {
        e.preventDefault();
        e.stopPropagation();
        try {
            const res = await api.post(`/projects/projects/${projectId}/toggle_star/`);
            setProjects(prev => prev.map(p => p.id === projectId ? { ...p, is_starred: res.data.is_starred } : p));
            window.dispatchEvent(new Event('projectStarred'));
        } catch (err) { console.error('Failed to toggle star', err); }
    };

    const handleToggleWatch = async (e, projectId) => {
        e.preventDefault();
        e.stopPropagation();
        try {
            const res = await api.post(`/projects/projects/${projectId}/toggle_watch/`);
            setProjects(prev => prev.map(p => p.id === projectId ? { ...p, is_watching: res.data.is_watching } : p));
            showToast(res.data.is_watching ? 'Watching project' : 'Stopped watching', 'info');
        } catch (err) { console.error('Failed to toggle watch', err); }
    };

    const handleDuplicateProject = async (e, projectId) => {
        e.preventDefault();
        e.stopPropagation();
        try {
            const res = await api.post(`/projects/projects/${projectId}/duplicate/`);
            showToast('Project duplicated!', 'success');
            navigate(`/projects/${res.data.id}`);
        } catch (err) {
            console.error('Failed to duplicate project', err);
            showToast(err.response?.data?.error || 'Failed to duplicate project', 'error');
        }
    };

    const handleUnarchiveProject = async (e, projectId) => {
        e.preventDefault();
        e.stopPropagation();
        try {
            await api.post(`/projects/projects/${projectId}/unarchive/`);
            showToast('Project restored', 'success');
            fetchData();
        } catch (err) {
            console.error(err);
            showToast('Failed to restore project', 'error');
        }
    };

    const filteredProjects = projects.filter(p => {
        if (p.is_template || p.is_archived || p.status === 'COMPLETED') return false;
        const matchSearch = !search || p.name.toLowerCase().includes(search.toLowerCase()) || (p.key && p.key.toLowerCase().includes(search.toLowerCase()));
        const matchCategory = !filterCategory || String(p.category) === filterCategory;
        const matchVisibility = !filterVisibility || p.visibility === filterVisibility;
        const matchWatched = !watchedOnly || p.is_watching;
        return matchSearch && matchCategory && matchVisibility && matchWatched;
    });

    const templates = projects.filter(p => p.is_template);
    const archived = projects.filter(p => p.is_archived || p.status === 'COMPLETED');

    return (
        <div className="page">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Projects' }]} />
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                <div>
                    <h1 className="page-title">Projects</h1>
                    <p className="meta mt-0.5">
                        {filteredProjects.length} active
                        {activeWorkspace && ` · in ${activeWorkspace.name}`}
                        {templates.length > 0 && ` · ${templates.length} template${templates.length > 1 ? 's' : ''}`}
                        {archived.length > 0 && ` · ${archived.length} archived`}
                    </p>
                </div>
                {user?.role !== 'GUEST' && (
                    <button onClick={() => setIsCreateModalOpen(true)} className="btn btn-primary">
                        <Plus size={15} />
                        New project
                    </button>
                )}
            </header>

            {/* Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-6">
                <div className="relative w-full lg:max-w-xs">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#697180]" />
                    <input
                        type="text"
                        placeholder="Filter by name or key"
                        className="field pl-8"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                    <button
                        onClick={() => setFilterCategory('')}
                        className="chip shrink-0"
                        data-active={!filterCategory}
                    >
                        All
                    </button>
                    {categories.map(c => (
                        <button
                            key={c.id}
                            onClick={() => setFilterCategory(filterCategory === String(c.id) ? '' : String(c.id))}
                            className="chip shrink-0"
                            data-active={filterCategory === String(c.id)}
                        >
                            {c.name}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-1.5 lg:ml-auto">
                    {workspaces.length > 0 && (
                        <select
                            aria-label="Workspace scope"
                            value={activeWorkspaceId || ''}
                            onChange={e => setActiveWorkspace(Number(e.target.value))}
                            className="h-6 pl-2 pr-6 text-[12px] font-medium text-[#4B5563] border border-[#E3E6EB] rounded bg-white focus:border-[#3B54D6]"
                        >
                            {workspaces.map(ws => (
                                <option key={ws.id} value={ws.id}>{ws.name}</option>
                            ))}
                        </select>
                    )}
                    <select
                        aria-label="Filter by visibility"
                        value={filterVisibility}
                        onChange={e => setFilterVisibility(e.target.value)}
                        className="h-6 pl-2 pr-6 text-[12px] font-medium text-[#4B5563] border border-[#E3E6EB] rounded bg-white focus:border-[#3B54D6]"
                    >
                        <option value="">Any visibility</option>
                        <option value="PRIVATE">Private</option>
                        <option value="TEAM_ONLY">Team only</option>
                        <option value="PUBLIC">Public</option>
                    </select>
                    <button
                        onClick={() => setWatchedOnly(w => !w)}
                        className="chip shrink-0"
                        data-active={watchedOnly}
                    >
                        <Bell size={11} /> Watching
                    </button>
                </div>
            </div>

            <section className="mb-8">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {filteredProjects.map(project => (
                        <ProjectCard
                            key={project.id}
                            project={project}
                            allProjects={projects}
                            onToggleStar={handleToggleStar}
                            onToggleWatch={handleToggleWatch}
                            onRestore={handleUnarchiveProject}
                            onDuplicate={handleDuplicateProject}
                            canDuplicate={user?.role !== 'GUEST'}
                        />
                    ))}
                    {filteredProjects.length === 0 && (
                        <EmptyProjects
                            title={search || filterCategory || filterVisibility || watchedOnly
                                ? 'No projects match these filters'
                                : 'No active projects yet'}
                            hint={search || filterCategory || filterVisibility || watchedOnly
                                ? 'Clear a filter to see more of the workspace.'
                                : 'Create a project to start planning work.'}
                        />
                    )}
                </div>
            </section>

            {templates.length > 0 && (
                <section className="mb-8">
                    <div className="flex items-center gap-2 mb-3">
                        <h2 className="text-[13px] font-semibold text-[#4B5563]">Templates</h2>
                        <span className="text-[11px] text-[#697180] tabular">{templates.length}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                        {templates.map(tpl => (
                            <ProjectCard
                                key={tpl.id}
                                project={tpl}
                                allProjects={projects}
                                onToggleStar={handleToggleStar}
                                onToggleWatch={handleToggleWatch}
                                onRestore={handleUnarchiveProject}
                                onDuplicate={handleDuplicateProject}
                                canDuplicate={user?.role !== 'GUEST'}
                            />
                        ))}
                    </div>
                </section>
            )}

            {archived.length > 0 && (
                <section>
                    <div className="flex items-center gap-2 mb-3">
                        <Archive size={13} className="text-[#697180]" />
                        <h2 className="text-[13px] font-semibold text-[#4B5563]">Archived</h2>
                        <span className="text-[11px] text-[#697180] tabular">{archived.length}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                        {archived.map(project => (
                            <ProjectCard
                                key={project.id}
                                project={project}
                                allProjects={projects}
                                onToggleStar={handleToggleStar}
                                onToggleWatch={handleToggleWatch}
                                onRestore={handleUnarchiveProject}
                                onDuplicate={handleDuplicateProject}
                                canDuplicate={user?.role !== 'GUEST'}
                                muted
                            />
                        ))}
                    </div>
                </section>
            )}

            {isCreateModalOpen && (
                <div className="fixed inset-0 z-50 bg-[#14181D]/40 flex items-center justify-center p-4" onClick={closeCreateModal}>
                    <div className="trello-modal w-full max-w-xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <form onSubmit={handleCreateProject}>
                            <div className="px-5 h-12 border-b border-[#E3E6EB] flex items-center justify-between">
                                <div>
                                    <h3 className="text-[14px] font-semibold">New project</h3>
                                    <p className="text-[11px] text-[#697180] -mt-0.5">You can change everything later in settings.</p>
                                </div>
                                <button type="button" onClick={closeCreateModal}
                                    className="p-1 rounded hover:bg-[#F6F7F9] text-[#697180]">
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="field-label" htmlFor="project-name">Name</label>
                                    <input
                                        id="project-name"
                                        type="text" required autoFocus className="field"
                                        placeholder="e.g. Mobile app relaunch"
                                        value={newProject.name}
                                        onChange={(e) => setNewProject({ ...newProject, name: e.target.value })}
                                    />
                                </div>

                                <div>
                                    <label className="field-label" htmlFor="project-description">Description</label>
                                    <textarea
                                        id="project-description"
                                        className="field min-h-[76px]"
                                        placeholder="What is this project for?"
                                        value={newProject.description}
                                        onChange={(e) => setNewProject({ ...newProject, description: e.target.value })}
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="field-label" htmlFor="project-category">Category</label>
                                        <select
                                            id="project-category" className="field"
                                            value={newProject.category}
                                            onChange={e => setNewProject({ ...newProject, category: e.target.value })}
                                        >
                                            <option value="">No category</option>
                                            {categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="field-label" htmlFor="project-visibility">Visibility</label>
                                        <select
                                            id="project-visibility" className="field"
                                            value={newProject.visibility}
                                            onChange={e => setNewProject({ ...newProject, visibility: e.target.value })}
                                        >
                                            <option value="TEAM_ONLY">Team only</option>
                                            <option value="PUBLIC">Public</option>
                                            <option value="PRIVATE">Private</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="field-label" htmlFor="project-start">Start date</label>
                                        <input
                                            id="project-start" type="date" className="field"
                                            value={newProject.start_date}
                                            onChange={(e) => setNewProject({ ...newProject, start_date: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="field-label" htmlFor="project-end">Target date</label>
                                        <input
                                            id="project-end" type="date" className="field"
                                            value={newProject.end_date}
                                            onChange={(e) => setNewProject({ ...newProject, end_date: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="field-label" htmlFor="project-template">Start from</label>
                                        <select
                                            id="project-template" className="field"
                                            value={selectedTemplateId}
                                            onChange={e => setSelectedTemplateId(e.target.value)}
                                        >
                                            <option value="">Blank project</option>
                                            {templates.map(t => (
                                                <option key={t.id} value={t.id}>{t.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="field-label" htmlFor="project-parent">Parent project</label>
                                        <select
                                            id="project-parent" className="field"
                                            value={newProject.parent_project}
                                            onChange={e => setNewProject({ ...newProject, parent_project: e.target.value })}
                                        >
                                            <option value="">None</option>
                                            {projects.filter(p => !p.is_template).map(p => (
                                                <option key={p.id} value={p.id}>{p.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <label className="flex items-center gap-2 text-[12.5px] text-[#4B5563] cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={newProject.is_template}
                                        onChange={e => setNewProject({ ...newProject, is_template: e.target.checked })}
                                        className="w-3.5 h-3.5 rounded border-[#D5D9E0] text-[#3B54D6] focus:ring-[#3B54D6]"
                                    />
                                    Save as a template
                                </label>
                            </div>

                            <div className="px-5 h-14 border-t border-[#E3E6EB] flex items-center justify-end gap-2">
                                <button type="button" onClick={closeCreateModal} className="btn btn-ghost">Cancel</button>
                                <button type="submit" className="btn btn-primary">Create project</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Projects;
