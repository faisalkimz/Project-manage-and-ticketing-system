import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

const OfflineBanner = () => {
    const [offline, setOffline] = useState(
        typeof navigator !== 'undefined' ? navigator.onLine === false : false
    );

    useEffect(() => {
        const goOffline = () => setOffline(true);
        const goOnline = () => setOffline(false);
        window.addEventListener('offline', goOffline);
        window.addEventListener('online', goOnline);
        return () => {
            window.removeEventListener('offline', goOffline);
            window.removeEventListener('online', goOnline);
        };
    }, []);

    if (!offline) return null;

    return (
        <div
            role="status"
            className="sticky top-0 z-[90] flex items-center justify-center gap-2 bg-amber-50 border-b border-amber-200 px-3 py-2 text-xs font-medium text-amber-900"
        >
            <WifiOff size={14} />
            You are offline. Saved pages and data show when available. Changes wait until you are back online.
        </div>
    );
};

export default OfflineBanner;
