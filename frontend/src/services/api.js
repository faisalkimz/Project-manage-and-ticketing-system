import axios from 'axios';
import { API_BASE } from './urls';
import { clearOfflineCache } from './offlineCache';

const api = axios.create({
    baseURL: API_BASE,
});

api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401) {
            localStorage.removeItem('token');
            clearOfflineCache();
            // A public form page must not jump to login when a stale token is rejected.
            if (!window.location.pathname.startsWith('/f/')) {
                window.location.href = '/login';
            }
        }
        return Promise.reject(error);
    }
);

// Public endpoints must work without a sign-in, even if the browser has an
// expired token or gets a 401. They never send the token and never redirect.
export const publicApi = axios.create({
    baseURL: API_BASE,
});

export default api;
