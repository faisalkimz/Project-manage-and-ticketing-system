import { create } from 'zustand';
import api from '../services/api';

const STORAGE_KEY = 'activeWorkspaceId';

const readStoredId = () => {
    const value = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
};

const useWorkspaceStore = create((set, get) => ({
    workspaces: [],
    activeWorkspaceId: readStoredId(),
    loading: false,
    loaded: false,

    fetchWorkspaces: async () => {
        set({ loading: true });
        try {
            const res = await api.get('/users/workspaces/');
            const list = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            let active = get().activeWorkspaceId;
            if (!list.some(ws => ws.id === active)) {
                active = list[0]?.id ?? null;
            }
            if (active) localStorage.setItem(STORAGE_KEY, String(active));
            else localStorage.removeItem(STORAGE_KEY);
            set({ workspaces: list, activeWorkspaceId: active, loading: false, loaded: true });
            return list;
        } catch (error) {
            set({ loading: false, loaded: true });
            throw error;
        }
    },

    setActiveWorkspace: (id) => {
        localStorage.setItem(STORAGE_KEY, String(id));
        set({ activeWorkspaceId: id });
        window.dispatchEvent(new CustomEvent('workspaceChanged', { detail: { id } }));
    },

    createWorkspace: async ({ name, description }) => {
        const res = await api.post('/users/workspaces/', {
            name: name.trim(),
            description: description?.trim() || '',
        });
        await get().fetchWorkspaces();
        get().setActiveWorkspace(res.data.id);
        return res.data;
    },

    archiveWorkspace: async (id) => {
        const res = await api.post(`/users/workspaces/${id}/archive/`);
        await get().fetchWorkspaces();
        return res.data;
    },

    restoreWorkspace: async (id) => {
        const res = await api.post(`/users/workspaces/${id}/restore/`);
        await get().fetchWorkspaces();
        return res.data;
    },
}));

export default useWorkspaceStore;
