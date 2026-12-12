import api from './api';
import { apiUrl } from './urls';

// The stream sends a few pulses and then ends, so reopen it this often.
const RETRY_MS = 2000;

/**
 * Follow the shared event stream and call onChange when the tickets or their
 * comments change.
 *
 * Each pulse carries a version string for tickets and one for comments. The
 * client compares them, so a pulse with no change costs no request. Returns a
 * function that stops the stream.
 */
export function subscribeRealtime(onChange) {
    let source = null;
    let retryTimer = null;
    let opening = false;
    let cancelled = false;
    let version = null;

    const onPulse = (pulse) => {
        const next = `${pulse.tickets_version}|${pulse.comments_version}`;
        if (next === version) return;
        version = next;
        onChange();
    };

    const open = async () => {
        if (cancelled || opening || source) return;
        opening = true;
        try {
            // EventSource cannot send the Authorization header, so each
            // connection starts with a fresh short-lived ticket.
            const { data } = await api.post('/collaboration/stream-ticket/');
            if (cancelled) return;
            const es = new EventSource(
                `${apiUrl('/collaboration/stream/')}?ticket=${encodeURIComponent(data?.ticket)}`
            );
            source = es;
            es.addEventListener('pulse', (evt) => {
                try { onPulse(JSON.parse(evt.data)); } catch { /* ignore a malformed pulse */ }
            });
            es.onerror = () => {
                es.close();
                if (source === es) source = null;
                if (!cancelled) retryTimer = setTimeout(open, RETRY_MS);
            };
        } catch {
            if (!cancelled) retryTimer = setTimeout(open, RETRY_MS);
        } finally {
            opening = false;
        }
    };

    if (localStorage.getItem('token') && typeof EventSource !== 'undefined') open();

    return () => {
        cancelled = true;
        clearTimeout(retryTimer);
        if (source) source.close();
    };
}
