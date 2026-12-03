// Single source of truth for where the backend lives.
// Defaults to a same-origin "/api" so the Vite dev proxy (and any reverse proxy
// in production) keeps browser requests on one origin and out of CORS.
export const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const API_ORIGIN = /^https?:\/\//i.test(API_BASE) ? new URL(API_BASE).origin : '';

// Absolute URL for an API path, e.g. apiUrl('/users/scim/v2/Users').
export const apiUrl = (path = '') => `${API_ORIGIN}${API_BASE}${path}`;

// Absolute URL for the generated API docs, e.g. apiDocsUrl('redoc').
export const apiDocsUrl = (page = 'docs') => apiUrl(`/${page}/`);

// Files the backend serves (avatars, attachments) live on the API host.
export const mediaUrl = (path) => {
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    return `${API_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;
};
