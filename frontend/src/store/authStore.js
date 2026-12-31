import { create } from 'zustand';
import api from '../services/api';
import { clearBrowserPush, clearNativePush } from '../services/pushNotifications';
import { clearOfflineCache } from '../services/offlineCache';

const useAuthStore = create((set) => ({
    user: null,
    isAuthenticated: !!localStorage.getItem('token'),
    loading: false,

    login: async (username, password, otp = null) => {
        set({ loading: true });
        try {
            const payload = { username, password };
            if (otp) payload.otp = otp;
            const response = await api.post('/users/login/', payload);
            localStorage.setItem('token', response.data.access);
            localStorage.setItem('refresh', response.data.refresh);

            const profile = await api.get('/users/profile/');
            set({ user: profile.data, isAuthenticated: true, loading: false });
            return { ok: true };
        } catch (error) {
            set({ loading: false });
            const data = error.response?.data || {};
            if (error.response?.status === 401 && data.code === '2fa_required') {
                return { ok: false, requires2fa: true };
            }
            return {
                ok: false,
                error: typeof data.detail === 'string' ? data.detail : null,
            };
        }
    },

    register: async (userData) => {
        set({ loading: true });
        try {
            await api.post('/users/register/', userData);
            // Auto login after register? Or redirect?
            // Usually returns user data but not tokens unless modified.
            // Let's assume we need to login after.
            // Or if backend returns tokens? RegisterView generic CreateAPIView returns object.
            // We will just return true and let component call login or redirect to login.
            set({ loading: false });
            return true;
        } catch (error) {
            set({ loading: false });
            return false;
        }
    },

    logout: () => {
        clearBrowserPush();
        clearNativePush();
        clearOfflineCache();
        localStorage.removeItem('token');
        localStorage.removeItem('refresh');
        set({ user: null, isAuthenticated: false });
    },

    checkAuth: async () => {
        const token = localStorage.getItem('token');
        if (token) {
            set({ loading: true });
            try {
                const profile = await api.get('/users/profile/');
                set({ user: profile.data, isAuthenticated: true, loading: false });
            } catch (error) {
                localStorage.removeItem('token');
                set({ user: null, isAuthenticated: false, loading: false });
            }
        }
    },

    updateProfile: async (data) => {
        try {
            const config = data instanceof FormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {};
            const response = await api.patch('/users/profile/', data, config);
            set({ user: response.data });
            return true;
        } catch (error) {
            console.error('Failed to update profile', error);
            return false;
        }
    }
}));

export default useAuthStore;
