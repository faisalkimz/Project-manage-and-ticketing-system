import { useEffect, useRef, useState } from 'react';
import { Search, Bell, ChevronDown, Settings, LogOut, HelpCircle, Keyboard, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import api from '../services/api';
import { apiDocsUrl, mediaUrl } from '../services/urls';
import { usePresence } from './PresenceProvider';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import useWorkspaceStore from '../store/workspaceStore';

/**
 * Global application chrome: one persistent place for search, incoming
 * notifications and the account menu. Kept to a single 44px row so it never
 * competes with the page's own header.
 */
const TopBar = ({ onOpenSearch, onOpenShortcuts }) => {
    const { user, logout } = useAuthStore();
    const { onlineUsers } = usePresence();
    const activeWorkspaceId = useWorkspaceStore(s => s.activeWorkspaceId);
    const [unread, setUnread] = useState(0);
    const [aiFallback, setAiFallback] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef(null);

    useEffect(() => {
        const fetchUnread = async () => {
            try {
                const res = await api.get('/collaboration/notifications/');
                const list = Array.isArray(res.data) ? res.data : (res.data?.results || []);
                setUnread(list.filter(n => !n.is_read).length);
            } catch { /* offline is not an error worth surfacing */ }
        };
        fetchUnread();
        api.get('/ai/status/')
            .then(res => setAiFallback(res.data?.configured === false))
            .catch(() => setAiFallback(false));
        const interval = setInterval(fetchUnread, 45000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        const onClick = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setMenuOpen(false);
        };
        document.addEventListener('mousedown', onClick);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onClick);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, []);

    return (
        <header className="sticky top-0 z-40 h-11 bg-white/90 backdrop-blur border-b border-[#E3E6EB] flex items-center gap-3 px-4 md:px-7">
            <WorkspaceSwitcher />
            <button
                type="button"
                onClick={onOpenSearch}
                aria-label="Search projects, tickets, tasks"
                className="group flex items-center gap-2 h-7 w-full max-w-[380px] px-2 rounded border border-transparent hover:border-[#D5D9E0] hover:bg-[#F6F7F9] text-[#697180] hover:text-[#697180] transition-colors"
            >
                <Search size={14} className="shrink-0" />
                <span className="text-[12.5px] truncate">Search projects, tickets, tasks…</span>
                <span className="ml-auto hidden sm:flex items-center gap-0.5 shrink-0">
                    <kbd className="kbd">Ctrl</kbd>
                    <kbd className="kbd">K</kbd>
                </span>
            </button>

            <div className="ml-auto flex items-center gap-0.5">
                {aiFallback && (
                    <Link
                        to="/assistant"
                        title="Real AI is off: no AI provider key is set. AI features use built-in rules."
                        className="hidden md:flex items-center gap-1.5 h-7 mr-2 px-2 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold whitespace-nowrap hover:bg-amber-100"
                    >
                        <AlertTriangle size={13} />
                        AI off · rule-based
                    </Link>
                )}
                {onlineUsers.length > 0 && (
                    <div
                        className="hidden md:flex items-center gap-1.5 mr-2 pr-2.5 border-r border-[#E3E6EB]"
                        title={onlineUsers.map(u => `${u.full_name || u.username}${u.current_page ? ` · ${u.current_page}` : ''}`).join('\n')}
                    >
                        <div className="flex -space-x-1.5">
                            {onlineUsers.slice(0, 4).map(u => (
                                <span
                                    key={u.id}
                                    className="relative w-5 h-5 rounded-full bg-[#3B54D6] border border-white text-[9px] font-semibold text-white flex items-center justify-center"
                                    title={`${u.full_name || u.username} · Online`}
                                >
                                    {(u.username?.[0] || 'U').toUpperCase()}
                                    <span className="absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500 border border-white" />
                                </span>
                            ))}
                        </div>
                        <span className="text-[11px] text-[#697180] whitespace-nowrap tabular">
                            {onlineUsers.length} online
                        </span>
                    </div>
                )}
                <Link
                    to="/notifications"
                    className="relative p-1.5 rounded text-[#697180] hover:text-[#1B1F27] hover:bg-[#F6F7F9] transition-colors"
                    aria-label={unread > 0 ? `Inbox, ${unread} unread` : 'Inbox'}
                >
                    <Bell size={16} />
                    {unread > 0 && (
                        <span className="absolute top-1 right-1 min-w-[13px] h-[13px] px-[3px] rounded-full bg-[#CF4E42] text-white text-[9px] font-semibold flex items-center justify-center tabular">
                            {unread > 99 ? '99+' : unread}
                        </span>
                    )}
                </Link>

                <button
                    type="button"
                    onClick={onOpenShortcuts}
                    className="p-1.5 rounded text-[#697180] hover:text-[#1B1F27] hover:bg-[#F6F7F9] transition-colors"
                    title="Keyboard shortcuts (?)"
                    aria-label="Keyboard shortcuts"
                >
                    <Keyboard size={16} />
                </button>

                <a
                    href={apiDocsUrl('docs')}
                    className="hidden sm:block p-1.5 rounded text-[#697180] hover:text-[#1B1F27] hover:bg-[#F6F7F9] transition-colors"
                    aria-label="API reference"
                >
                    <HelpCircle size={16} />
                </a>

                <div className="ml-1 pl-1.5 border-l border-[#E3E6EB] relative" ref={menuRef}>
                    <button
                        type="button"
                        onClick={() => setMenuOpen(v => !v)}
                        aria-label="Account menu"
                        className="flex items-center gap-1 p-0.5 rounded hover:bg-[#F6F7F9] transition-colors"
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                    >
                        {user?.profile_image ? (
                            <img
                                src={mediaUrl(user.profile_image)}
                                alt=""
                                className="w-6 h-6 rounded-full object-cover"
                            />
                        ) : (
                            <span className="w-6 h-6 rounded-full bg-[#1B1F27] text-white text-[10px] font-semibold flex items-center justify-center">
                                {user?.username?.[0]?.toUpperCase() || 'U'}
                            </span>
                        )}
                        <ChevronDown size={13} className="text-[#697180]" />
                    </button>

                    {menuOpen && (
                        <div className="absolute right-0 top-9 w-52 py-1 bg-white border border-[#E3E6EB] rounded shadow-[0_12px_28px_-8px_rgba(20,24,29,0.18)] animate-scale-in">
                            <div className="px-3 py-2 border-b border-[#E3E6EB]">
                                <p className="text-[12.5px] font-medium text-[#1B1F27] truncate">{user?.username}</p>
                                <p className="text-[11px] text-[#697180] truncate">{user?.email}</p>
                            </div>
                            <Link
                                to={activeWorkspaceId ? `/workspaces/settings?id=${activeWorkspaceId}` : '/workspaces/settings'}
                                onClick={() => setMenuOpen(false)}
                                className="flex items-center gap-2 px-3 h-8 text-[12.5px] text-[#4B5563] hover:bg-[#F6F7F9]"
                            >
                                <Settings size={13} /> Workspace settings
                            </Link>
                            <button
                                onClick={() => { setMenuOpen(false); logout(); }}
                                className="w-full flex items-center gap-2 px-3 h-8 text-[12.5px] text-[#4B5563] hover:bg-[#F6F7F9]"
                            >
                                <LogOut size={13} /> Log out
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
};

export default TopBar;
