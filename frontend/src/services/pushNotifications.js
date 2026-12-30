// Push helpers. In a browser, web push uses a service worker and VAPID keys.
// In the Android and iOS apps, the native plugin registers the device with
// Firebase Cloud Messaging and stores its device token.
import api from './api';
import { isNativeApp, nativePlatform, navigateNative, routeFromUrl } from './nativeApp';

const NATIVE_TOKEN_KEY = 'native_push_token';

export const isPushSupported = () => (
    typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
);

export const isNativePushSupported = () => isNativeApp();

export const getNativePushToken = () => {
    if (!isNativeApp()) return null;
    try {
        return localStorage.getItem(NATIVE_TOKEN_KEY);
    } catch {
        return null;
    }
};

let nativeListenersReady = false;
let nativeTokenWaiter = null;

const setupNativeListeners = async () => {
    if (nativeListenersReady) return;
    nativeListenersReady = true;
    const { PushNotifications } = await import('@capacitor/push-notifications');
    PushNotifications.addListener('registration', (token) => {
        try {
            localStorage.setItem(NATIVE_TOKEN_KEY, token.value);
        } catch {
            // Storage may be off. The token still goes to the caller.
        }
        if (nativeTokenWaiter) {
            nativeTokenWaiter(token.value);
            nativeTokenWaiter = null;
        }
    });
    PushNotifications.addListener('registrationError', () => {
        if (nativeTokenWaiter) {
            nativeTokenWaiter(null);
            nativeTokenWaiter = null;
        }
    });
    PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const path = routeFromUrl(action?.notification?.data?.url);
        navigateNative(path || '/notifications');
    });
};

export const enableNativePush = async () => {
    if (!isNativeApp()) {
        throw new Error('Native push is only available in the mobile app.');
    }
    const { PushNotifications } = await import('@capacitor/push-notifications');
    await setupNativeListeners();
    const permission = await PushNotifications.requestPermissions();
    if (permission.receive !== 'granted') {
        throw new Error('Notification permission was not granted.');
    }
    const tokenPromise = new Promise((resolve) => {
        const timer = setTimeout(() => {
            if (nativeTokenWaiter === resolve) {
                nativeTokenWaiter = null;
                resolve(null);
            }
        }, 15000);
        nativeTokenWaiter = (value) => {
            clearTimeout(timer);
            resolve(value);
        };
    });
    await PushNotifications.register();
    const token = await tokenPromise;
    if (!token) {
        throw new Error('The device did not return a push token.');
    }
    return { token, platform: (nativePlatform() || 'android').toUpperCase() };
};

export const disableNativePush = async () => {
    const token = getNativePushToken();
    try {
        localStorage.removeItem(NATIVE_TOKEN_KEY);
    } catch {
        // Ignore storage errors.
    }
    return token;
};

export const clearNativePush = () => {
    // Best effort on logout: stop push alerts for the next user of this device.
    const token = getNativePushToken();
    if (!token) return Promise.resolve();
    let authToken = '';
    try {
        authToken = localStorage.getItem('token') || '';
        localStorage.removeItem(NATIVE_TOKEN_KEY);
    } catch {
        // Ignore storage errors.
    }
    const config = authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : undefined;
    return api.post('/notifications/push/device/unsubscribe/', { token }, config).catch(() => {});
};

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
