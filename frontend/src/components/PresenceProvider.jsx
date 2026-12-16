import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../services/api';
import useAuthStore from '../store/authStore';

const PresenceContext = createContext({
    users: [],
    onlineUsers: [],
    onlineCount: 0,
    presenceById: {},
    loading: true,
    refresh: () => {},
    setTyping: () => {},
    typingUsers: () => [],
});

const routeContext = (pathname) => {
    const projectMatch = pathname.match(/^\/projects\/(\d+)/);
    if (projectMatch) return { context_type: 'project', context_id: Number(projectMatch[1]) };
    const ticketMatch = pathname.match(/^\/tickets\/(\d+)/);
    if (ticketMatch) return { context_type: 'ticket', context_id: Number(ticketMatch[1]) };
    return { context_type: '', context_id: null };
};

export const typingText = (list = []) => {
    if (!list.length) return '';
    if (list.length === 1) {
        return `${list[0].full_name || list[0].username} is typing…`;
    }
    return `${list.length} people are typing…`;
};

export const PresenceProvider = ({ children }) => {
    const { user, isAuthenticated } = useAuthStore();
    const location = useLocation();
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const lastHeartbeatRef = useRef(0);

    const applySnapshot = useCallback((data) => {
        if (Array.isArray(data?.users)) setUsers(data.users);
    }, []);

    const heartbeat = useCallback(async () => {
        if (!isAuthenticated || !user) return;
        const ctx = routeContext(location.pathname);
        try {
            const res = await api.post('/collaboration/presence/', {
                current_page: location.pathname,
                ...ctx,
            });
            applySnapshot(res.data);
            lastHeartbeatRef.current = Date.now();
        } catch {
            /* presence is non-critical; the next heartbeat retries */
        } finally {
            setLoading(false);
        }
    }, [isAuthenticated, user, location.pathname, applySnapshot]);

    const refresh = useCallback(async () => {
        if (!isAuthenticated || !user) return;
        try {
            const res = await api.get('/collaboration/presence/');
            applySnapshot(res.data);
        } catch { /* ignore transient presence errors */ }
        finally { setLoading(false); }
    }, [isAuthenticated, user, applySnapshot]);

    useEffect(() => {
        if (!isAuthenticated || !user) {
            setUsers([]);
            setLoading(false);
            return undefined;
        }
        setLoading(true);
        heartbeat();
        const interval = setInterval(() => {
            if (Date.now() - lastHeartbeatRef.current >= 20000) heartbeat();
        }, 25000);
        const onPulse = (event) => {
            if (Array.isArray(event.detail?.users)) {
                setUsers(event.detail.users);
                setLoading(false);
            }
        };
        const onVisible = () => {
            if (document.visibilityState === 'visible') heartbeat();
        };
        window.addEventListener('presencePulse', onPulse);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            clearInterval(interval);
            window.removeEventListener('presencePulse', onPulse);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [isAuthenticated, user, location.pathname, heartbeat]);

    const setTyping = useCallback(async (contextType, contextId, typing) => {
        if (!isAuthenticated || !contextType || !contextId) return;
        try {
            const res = await api.post('/collaboration/presence/typing/', {
                context_type: contextType,
                context_id: contextId,
                typing: Boolean(typing),
            });
            if (Array.isArray(res.data?.users)) setUsers(res.data.users);
        } catch { /* typing state is best-effort */ }
    }, [isAuthenticated]);

    const onlineUsers = useMemo(
        () => users.filter(u => u.status === 'ONLINE'),
        [users],
    );
    const presenceById = useMemo(() => {
        const map = {};
        users.forEach(u => { map[String(u.id)] = u; });
        return map;
    }, [users]);
    const typingUsers = useCallback((contextType, contextId) => (
        users.filter(u => (
            u.is_typing
            && u.typing_context_type === contextType
            && String(u.typing_context_id) === String(contextId)
        ))
    ), [users]);

    const value = useMemo(() => ({
        users,
        onlineUsers,
        onlineCount: onlineUsers.length,
        presenceById,
        loading,
        refresh,
        setTyping,
        typingUsers,
    }), [users, onlineUsers, presenceById, loading, refresh, setTyping, typingUsers]);

    return (
        <PresenceContext.Provider value={value}>
            {children}
        </PresenceContext.Provider>
    );
};

export const usePresence = () => useContext(PresenceContext);

export default PresenceProvider;
