// Web Push helpers. The service worker shows notifications while the tab is
// closed, and the backend sends them with VAPID keys.

export const isPushSupported = () => (
    typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
);

export const getPermission = () => (
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
);

export const getPushSubscription = async () => {
    if (!isPushSupported()) return null;
    try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration) return null;
        return await registration.pushManager.getSubscription();
    } catch {
        return null;
    }
};

const urlBase64ToUint8Array = (base64String) => {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) {
        output[i] = raw.charCodeAt(i);
    }
    return output;
};

export const enablePush = async (publicKey) => {
    if (!isPushSupported()) {
        throw new Error('This browser does not support web push.');
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
        throw new Error('Notification permission was not granted.');
    }
    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
    const json = subscription.toJSON();
    return { endpoint: subscription.endpoint, keys: json.keys };
};

export const disablePush = async () => {
    const subscription = await getPushSubscription();
    if (!subscription) return null;
    const endpoint = subscription.endpoint;
    try {
        await subscription.unsubscribe();
    } catch {
        // The browser already dropped it. The server still gets the endpoint.
    }
    return endpoint;
};

export const clearBrowserPush = () => {
    // Best effort on logout: stop push alerts for the next user of this browser.
    getPushSubscription()
        .then((subscription) => subscription && subscription.unsubscribe().catch(() => {}))
        .catch(() => {});
};
