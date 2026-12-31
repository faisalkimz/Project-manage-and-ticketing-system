import { useEffect, useState } from 'react';
import {
    Home, Inbox, Briefcase, Layers, MessageSquare, Activity, BarChart, Users,
    PieChart, BookOpen, MessagesSquare, Zap, Cpu, Clock, Settings, Star,
    Menu, X, LogOut, Search, LayoutDashboard, ChevronRight, ClipboardList, CheckSquare,
    CalendarClock, Trash2, Building2
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import api from '../services/api';
import { API_BASE, mediaUrl } from '../services/urls';

/**
 * Application navigation.
 * Grouped by what people actually do (their queue, their projects, then the
 * workspace), rather than one long alphabetical list. Every existing route is
 * still reachable.
 */
// The stream sends a few pulses and then ends, so reopen it this often.
const STREAM_RETRY_MS = 2000;

const Sidebar = ({ isOpen, onClose, isMobile, onOpenSearch }) => {
    const location = useLocation();
    const { user, logout } = useAuthStore();
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [teams, setTeams] = useState([]);
    const [starredProjects, setStarredProjects] = useState([]);
    const [notifications, setNotifications] = useState([]);

    const projectId = location.pathname.match(/\/projects\/(\d+)/)?.[1];
    const projectTab = new URLSearchParams(location.search).get('tab') || 'board';
    const collapsed = !isMobile && isCollapsed;

    useEffect(() => {
        document.documentElement.style.setProperty('--sidebar-width', collapsed ? '3.5rem' : '15rem');
    }, [collapsed]);

    useEffect(() => {
        if (!isMobile || !isOpen) return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isMobile, isOpen, onClose]);

    const groups = [
        {
            label: null,
            items: [
                { name: 'Home', path: '/', icon: Home },
                { name: 'My Tasks', path: '/my-tasks', icon: CheckSquare },
                { name: 'Favourites', path: '/favourites', icon: Star },
                { name: 'Inbox', path: '/notifications', icon: Inbox, badge: notifications.filter(n => !n.is_read).length },
                { name: 'Projects', path: '/projects', icon: Briefcase },
                { name: 'Tickets', path: '/tickets', icon: MessageSquare },
                { name: 'Timeline', path: '/timeline', icon: Activity },
                { name: 'Reports', path: '/reports', icon: BarChart },
            ],
        },
        {
            label: 'Dashboards',
            items: [
                { name: 'Personal dashboard', path: '/dashboard/personal', icon: Home },
                { name: 'Team dashboard', path: '/dashboard/team', icon: Users },
                { name: 'Executive dashboard', path: '/dashboard/executive', icon: BarChart, roles: ['ADMIN', 'MANAGER', 'PROJECT_MANAGER'] },
                { name: 'Dashboard builder', path: '/dashboard/custom', icon: LayoutDashboard },
            ],
        },
        {
            label: 'Planning',
            items: [
                { name: 'Epics', path: '/epics', icon: Layers },
                { name: 'Portfolios', path: '/portfolios', icon: PieChart, roles: ['ADMIN', 'DEVELOPER', 'PROJECT_MANAGER'] },
                { name: 'Portfolio reports', path: '/portfolio-reports', icon: BarChart },
                { name: 'Approvals', path: '/approvals', icon: Clock },
            ],
        },
        {
            label: 'Workspace',
            items: [
                { name: 'Workspaces', path: '/workspaces', icon: Building2 },
                { name: 'Workspace settings', path: '/workspaces/settings', icon: Settings },
                { name: 'Team', path: '/team', icon: Users, roles: ['ADMIN', 'DEVELOPER', 'PROJECT_MANAGER'] },
                { name: 'AI Assistant', path: '/assistant', icon: MessageSquare },
                { name: 'Meetings & Check-ins', path: '/meetings', icon: CalendarClock },
                { name: 'Messages', path: '/messages', icon: MessagesSquare },
                { name: 'Knowledge', path: '/knowledge', icon: BookOpen },
                { name: 'Automation', path: '/automation', icon: Zap },
                { name: 'Forms', path: '/forms', icon: ClipboardList },
                { name: 'Integrations', path: '/integrations', icon: Cpu },
                { name: 'App directory', path: '/marketplace', icon: Layers },
                { name: 'Jira import', path: '/jira', icon: Layers },
                { name: 'Trash', path: '/trash', icon: Trash2 },
            ],
        },
    ];

    const projectTabs = [
        { name: 'Overview', tab: 'overview' },
        { name: 'Board', tab: 'board' },
        { name: 'List', tab: 'list' },
        { name: 'Timeline', tab: 'timeline' },
        { name: 'Calendar', tab: 'calendar' },
        { name: 'Reports', tab: 'reports' },
    ];

    useEffect(() => {
        const fetchTeams = async () => {
            try {
                const res = await api.get('/users/teams/');
                setTeams(res.data);
            } catch { /* teams are optional in the sidebar */ }
        };
        const fetchStarred = async () => {
            try {
                const res = await api.get('/projects/projects/');
                setStarredProjects(res.data.filter(p => p.is_starred && !p.is_archived));
            } catch { /* ignore */ }
        };
        const fetchNotifications = async () => {
            try {
                const res = await api.get('/collaboration/notifications/');
                setNotifications(res.data);
            } catch { /* ignore */ }
        };
        if (user) {
            fetchTeams();
            fetchStarred();
            fetchNotifications();
            window.addEventListener('projectStarred', fetchStarred);
            const interval = setInterval(fetchNotifications, 30000);

            let es = null;
            let retryTimer = null;
            let opening = false;
            let cancelled = false;
            const token = localStorage.getItem('token');

            // EventSource cannot send headers, so each connection uses a fresh
            // short-lived ticket. The stream closing is normal here, so open a
            // new one rather than waiting for a page reload. The guards keep a
            // single stream open when an error fires more than once.
            const openStream = async () => {
                if (cancelled || opening || es) return;
                opening = true;
                try {
                    const res = await api.post('/collaboration/stream-ticket/');
                    const ticket = res.data?.ticket;
                    if (cancelled || !ticket) return;
                    const streamBase = API_BASE.replace(/\/+$/, '');
                    const source = new EventSource(`${streamBase}/collaboration/stream/?ticket=${encodeURIComponent(ticket)}`);
                    es = source;
                    source.addEventListener('pulse', (evt) => {
                        try {
                            const data = JSON.parse(evt.data);
                            if (typeof data.unread_notifications === 'number') {
                                setNotifications(prev => {
                                    const currentUnread = prev.filter(n => !n.is_read).length;
                                    if (data.unread_notifications !== currentUnread) fetchNotifications();
                                    return prev;
                                });
                            }
                            if (Array.isArray(data.users)) {
                                window.dispatchEvent(new CustomEvent('presencePulse', { detail: data }));
                            }
                        } catch { /* ignore malformed pulse */ }
                    });
                    source.onerror = () => {
                        source.close();
                        if (es === source) es = null;
                        if (!cancelled) retryTimer = setTimeout(openStream, STREAM_RETRY_MS);
                    };
                } catch {
                    if (!cancelled) retryTimer = setTimeout(openStream, STREAM_RETRY_MS);
                } finally {
                    opening = false;
                }
            };

            if (token && typeof EventSource !== 'undefined') openStream();

            return () => {
                cancelled = true;
                clearTimeout(retryTimer);
                window.removeEventListener('projectStarred', fetchStarred);
                clearInterval(interval);
                if (es) es.close();
            };
        }
    }, [user]);

    const isActive = (path) =>
        ['/', '/workspaces', '/dashboard'].includes(path)
            ? location.pathname === path
            : location.pathname.startsWith(path);

    const linkClass = (active) =>
        `group relative flex items-center gap-2.5 h-8 rounded px-2 text-[13px] transition-colors ${
            active
                ? 'bg-white/[0.09] text-white'
                : 'text-white/75 hover:bg-white/[0.055] hover:text-white/90'
        }`;

    return (
        <>
            {isMobile && isOpen && (
                <div className="fixed inset-0 bg-[#14181D]/50 z-[90]" onClick={onClose} aria-hidden="true" />
            )}

            <aside
                aria-label="Sidebar navigation"
                className={[
                    'fixed left-0 top-0 bottom-0 z-[100] flex flex-col bg-[#14181D]',
                    'transition-[transform,width] duration-200',
                    isMobile ? 'w-[15rem]' : (isCollapsed ? 'w-14' : 'w-60'),
                    isMobile ? (isOpen ? 'translate-x-0' : '-translate-x-full') : '',
                ].join(' ')}
            >
                {/* Brand */}
                <div className={`flex items-center h-12 ${collapsed ? 'justify-center px-0' : 'px-3 gap-2'}`}>
                    <Link to="/" className="flex items-center gap-2 min-w-0" onClick={() => isMobile && onClose()}>
                        <span className="w-6 h-6 rounded-[4px] bg-white text-[#14181D] font-bold text-[13px] flex items-center justify-center shrink-0">
                            M
                        </span>
                        {!collapsed && (
                            <span className="text-[13px] font-semibold text-white tracking-[-0.01em] truncate">
                                Mbabali
                            </span>
                        )}
                    </Link>
                    {!collapsed && (
                        <button
                            onClick={isMobile ? onClose : () => setIsCollapsed(true)}
                            className="ml-auto p-1 rounded text-white/65 hover:text-white hover:bg-white/10 transition-colors"
                            aria-label={isMobile ? 'Close menu' : 'Collapse sidebar'}
                        >
                            {isMobile ? <X size={15} /> : <Menu size={15} />}
                        </button>
                    )}
                </div>

                {collapsed && (
                    <button
                        onClick={() => setIsCollapsed(false)}
                        className="mx-auto mb-2 p-1 rounded text-white/65 hover:text-white hover:bg-white/10"
                        aria-label="Expand sidebar"
                    >
                        <Menu size={15} />
                    </button>
                )}

                {/* Search */}
                <div className={collapsed ? 'px-1.5 pb-3' : 'px-2 pb-3'}>
                    <button
                        onClick={onOpenSearch}
                        aria-label={collapsed ? 'Search' : undefined}
                        className={`flex items-center gap-2 h-8 rounded border border-white/[0.08] bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:text-white/80 transition-colors ${
                            collapsed ? 'w-full justify-center' : 'w-full px-2'
                        }`}
                        title="Search (Ctrl K)"
                    >
                        <Search size={14} className="shrink-0" />
                        {!collapsed && (
                            <>
                                <span className="text-[12.5px]">Search</span>
                                <span className="ml-auto text-[10px] font-medium text-white/75 tracking-wide">⌘K</span>
                            </>
                        )}
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto px-2 pb-3 scrollbar-hide">
                    {groups.map((group, gi) => {
                        const items = group.items.filter(i => !i.roles || i.roles.includes(user?.role));
                        if (!items.length) return null;
                        return (
                            <div key={group.label || gi} className={gi > 0 ? 'mt-4' : ''}>
                                {group.label && !collapsed && (
                                    <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-white/75">
                                        {group.label}
                                    </p>
                                )}
                                {group.label && collapsed && <div className="mx-1.5 my-2 h-px bg-white/[0.08]" />}
                                <nav aria-label={group.label || 'Main'} className="space-y-px">
                                    {items.map((item) => {
                                        const active = isActive(item.path);
                                        return (
                                            <Link
                                                key={item.path}
                                                to={item.path}
                                                onClick={() => isMobile && onClose()}
                                                aria-current={active ? 'page' : undefined}
                                                aria-label={collapsed ? item.name : undefined}
                                                className={`${linkClass(active)} ${collapsed ? 'justify-center px-0' : ''}`}
                                                title={collapsed ? item.name : undefined}
                                            >
                                                <item.icon size={15} strokeWidth={1.9} className="shrink-0" />
                                                {!collapsed && <span className="truncate">{item.name}</span>}
                                                {!collapsed && item.badge > 0 && (
                                                    <span className="ml-auto min-w-[18px] h-[18px] px-1 rounded-[3px] bg-white/[0.14] text-white text-[10px] font-semibold flex items-center justify-center tabular">
                                                        {item.badge > 99 ? '99+' : item.badge}
                                                    </span>
                                                )}
                                                {collapsed && item.badge > 0 && (
                                                    <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#CF4E42]" />
                                                )}
                                            </Link>
                                        );
                                    })}
                                </nav>
                            </div>
                        );
                    })}

                    {/* Project context */}
                    {projectId && !collapsed && (
                        <div className="mt-4">
                            <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-white/75">
                                Current project
                            </p>
                            <nav className="space-y-px">
                                {projectTabs.map((item) => (
                                    <Link
                                        key={item.tab}
                                        to={`/projects/${projectId}?tab=${item.tab}`}
                                        className={`flex items-center h-7 rounded px-2 pl-7 text-[12.5px] transition-colors ${
                                            projectTab === item.tab
                                                ? 'text-white bg-white/[0.06]'
                                                : 'text-white/70 hover:text-white/85 hover:bg-white/[0.04]'
                                        }`}
                                    >
                                        {item.name}
                                    </Link>
                                ))}
                            </nav>
                        </div>
                    )}

                    {/* Favourites */}
                    {!collapsed && starredProjects.length > 0 && (
                        <div className="mt-4">
                            <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-white/75">
                                Starred
                            </p>
                            <nav className="space-y-px">
                                {starredProjects.slice(0, 6).map((proj) => (
                                    <Link
                                        key={proj.id}
                                        to={`/projects/${proj.id}`}
                                        className="flex items-center gap-2 h-7 rounded px-2 text-[12.5px] text-white/70 hover:text-white/90 hover:bg-white/[0.04] transition-colors group"
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#E8B33A]/70 shrink-0" />
                                        <span className="truncate">{proj.name}</span>
                                        <Star size={10} className="ml-auto opacity-0 group-hover:opacity-40 shrink-0" />
                                    </Link>
                                ))}
                            </nav>
                        </div>
                    )}

                    {/* Teams */}
                    {!collapsed && teams.length > 0 && (
                        <div className="mt-4">
                            <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-white/75">
                                Teams
                            </p>
                            <nav className="space-y-px">
                                {teams.slice(0, 5).map((team) => (
                                    <Link
                                        key={team.id}
                                        to={`/team`}
                                        className="flex items-center gap-2 h-7 rounded px-2 text-[12.5px] text-white/70 hover:text-white/90 hover:bg-white/[0.04] transition-colors"
                                    >
                                        <span className="w-4 h-4 rounded-[3px] bg-white/[0.07] text-white/70 text-[9px] font-semibold flex items-center justify-center shrink-0">
                                            {team.name?.[0]?.toUpperCase()}
                                        </span>
                                        <span className="truncate">{team.name}</span>
                                    </Link>
                                ))}
                            </nav>
                        </div>
                    )}
                </div>

                {/* Account */}
                <div className="border-t border-white/[0.07] p-2">
                    <Link
                        to="/settings"
                        onClick={() => isMobile && onClose()}
                        aria-current={isActive('/settings') ? 'page' : undefined}
                        aria-label={collapsed ? 'Settings' : undefined}
                        className={`${linkClass(isActive('/settings'))} ${collapsed ? 'justify-center px-0' : ''} mb-1`}
                        title="Settings"
                    >
                        <Settings size={15} strokeWidth={1.9} className="shrink-0" />
                        {!collapsed && <span>Settings</span>}
                    </Link>

                    <div className={`flex items-center gap-2 rounded px-1 py-1 ${collapsed ? 'justify-center' : ''}`}>
                        {user?.profile_image ? (
                            <img
                                src={mediaUrl(user.profile_image)}
                                alt=""
                                className="w-6 h-6 rounded-full object-cover shrink-0"
                            />
                        ) : (
                            <span className="w-6 h-6 rounded-full bg-white/[0.12] text-white text-[10px] font-semibold flex items-center justify-center shrink-0">
                                {user?.username?.[0]?.toUpperCase() || 'U'}
                            </span>
                        )}
                        {!collapsed && (
                            <>
                                <div className="min-w-0 flex-1">
                                    <p className="text-[12.5px] font-medium text-white/90 truncate leading-tight">
                                        {user?.username || 'User'}
                                    </p>
                                    <p className="text-[10.5px] text-white/65 truncate leading-tight">
                                        {user?.role?.replace(/_/g, ' ').toLowerCase() || 'viewer'}
                                    </p>
                                </div>
                                <button
                                    onClick={logout}
                                    aria-label="Log out"
                                    className="p-1 rounded text-white/65 hover:text-white hover:bg-white/10 transition-colors"
                                    title="Log out"
                                >
                                    <LogOut size={14} />
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </aside>
        </>
    );
};

export default Sidebar;
