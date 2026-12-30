import type { CapacitorConfig } from '@capacitor/cli';

// The native apps load the built web app from dist/. For live reload against a
// dev server, set CAPACITOR_SERVER_URL (for example http://192.168.1.20:5173).
const serverUrl = process.env.CAPACITOR_SERVER_URL || '';

const config: CapacitorConfig = {
    appId: 'com.mbabali.app',
    appName: 'Mbabali',
    webDir: 'dist',
    server: {
        androidScheme: 'https',
        ...(serverUrl ? { url: serverUrl, cleartext: true } : {}),
    },
    plugins: {
        SplashScreen: {
            launchShowDuration: 800,
            backgroundColor: '#F7F3EC',
            showSpinner: false,
            androidScaleType: 'CENTER_CROP',
        },
        StatusBar: {
            style: 'LIGHT',
            backgroundColor: '#FFFFFF',
            overlaysWebView: false,
        },
        Keyboard: {
            resize: 'body',
            resizeOnFullScreen: true,
        },
        PushNotifications: {
            presentationOptions: ['badge', 'sound', 'alert'],
        },
    },
};

export default config;
