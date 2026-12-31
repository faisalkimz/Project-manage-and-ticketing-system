// Offline cache helpers. The service worker saves the app shell and GET API
// responses, and serves them when the device has no network.

export const registerOfflineCache = () => {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // Only the built app registers the worker. In dev, Vite serves fresh modules.
  if (!import.meta.env.PROD) return;
  const start = () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
};

// Remove saved API data, for example when the user signs out on a shared device.
export const clearOfflineCache = () => {
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_API_CACHE' });
      }
    }
  } catch {
    // Best effort only.
  }
  try {
    if (typeof caches !== 'undefined') {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys.filter((key) => key.startsWith('kmz-api-')).map((key) => caches.delete(key))
          )
        )
        .catch(() => {});
    }
  } catch {
    // Best effort only.
  }
};
