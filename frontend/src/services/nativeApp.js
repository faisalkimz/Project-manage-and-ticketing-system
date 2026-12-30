// Native app helpers. The Android and iOS apps wrap the same web build with
// Capacitor. Web builds skip every native call, so the browser stays the same.

const capacitor = () => (typeof window !== 'undefined' ? window.Capacitor : undefined);

export const isNativeApp = () => Boolean(capacitor()?.isNativePlatform?.());

export const nativePlatform = () => (
    isNativeApp() ? (capacitor().getPlatform?.() || '') : ''
);

const navigateHandlers = new Set();
let pendingPath = null;

export const onNativeNavigate = (handler) => {
    navigateHandlers.add(handler);
    if (pendingPath) {
        const path = pendingPath;
        pendingPath = null;
        handler(path);
    }
    return () => navigateHandlers.delete(handler);
};

export const navigateNative = (path) => {
    if (!path) return;
    if (navigateHandlers.size === 0) {
        pendingPath = path;
        return;
    }
    navigateHandlers.forEach((handler) => handler(path));
};

// Turn an app link, custom scheme link or notification URL into an app route.
export const routeFromUrl = (url) => {
    if (!url) return null;
    try {
        const parsed = new URL(url);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
        }
        // Custom scheme links put the first route part in the host field:
        // com.mbabali.app://tickets -> /tickets
        const path = `${parsed.host ? `/${parsed.host}` : ''}${parsed.pathname}`;
        return `${path}${parsed.search}${parsed.hash}` || '/';
    } catch {
        return null;
    }
};

let started = false;

export const initNativeApp = async () => {
    if (!isNativeApp() || started) return;
    started = true;
    const platform = nativePlatform();
    const root = document.documentElement;
    root.classList.add('native-app', `native-${platform}`);
    root.dataset.nativePlatform = platform;
    try {
        const [{ App }, { SplashScreen }, { StatusBar, Style }] = await Promise.all([
            import('@capacitor/app'),
            import('@capacitor/splash-screen'),
            import('@capacitor/status-bar'),
        ]);
        await StatusBar.setStyle({ style: Style.Light }).catch(() => {});
        if (platform === 'android') {
            await StatusBar.setBackgroundColor({ color: '#FFFFFF' }).catch(() => {});
        }
        App.addListener('backButton', () => {
            if ((window.history.state?.idx || 0) > 0) {
                window.history.back();
            } else {
                App.exitApp();
            }
        });
        App.addListener('appUrlOpen', (event) => {
            const path = routeFromUrl(event.url);
            if (path) navigateNative(path);
        });
        const launch = await App.getLaunchUrl().catch(() => null);
        const launchPath = routeFromUrl(launch?.url);
        if (launchPath && launchPath !== '/') navigateNative(launchPath);
        await SplashScreen.hide().catch(() => {});
    } catch {
        // A missing native plugin must not stop the web app from opening.
    }
};
