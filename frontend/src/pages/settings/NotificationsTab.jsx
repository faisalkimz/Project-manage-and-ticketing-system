import { useState, useEffect, useRef } from 'react';
import {
    User, Bell, Shield, Lock, Save, CheckCircle, CheckCircle2, Mail, Smartphone,
    AlertTriangle, Edit2, Key, CreditCard, Activity, Zap, ExternalLink,
    ChevronRight, ZapOff, Info, Settings as SettingsIcon, X, Upload, Trash2, Camera,
    Globe, Monitor, Tablet, Wifi, Ban, RefreshCw, Plus, Palette, Calendar,
    Users, Download
} from 'lucide-react';
import useAuthStore from '../../store/authStore';
import api from '../../services/api';
import {
    disableNativePush, disablePush, enableNativePush, enablePush,
    getNativePushToken, getPermission, getPushSubscription,
    isNativePushSupported, isPushSupported,
} from '../../services/pushNotifications';
import { nativePlatform } from '../../services/nativeApp';
import { Skeleton } from '../../components/Skeleton';
import { apiUrl, mediaUrl } from '../../services/urls';
import { useToast } from '../../components/Toast';

const NotificationsTab = ({ handleDisablePush, handleEnablePush, handleSaveNotifs, handleTestPushNotification, loading, nativeKey, notifData, pushBusy, pushConfig, pushConfigMessage, pushConfigured, pushPerm, pushStatusLabel, pushSubscribed, setNotifData, isNative, pushSupported }) => (
    <>
                            <div className="space-y-6 max-w-2xl">
                                <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-4">Notification Preferences</h2>

                                <div className="bg-white border border-[#E3E6EB] rounded p-6 space-y-6">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h4 className="text-sm font-semibold text-[#1B1F27]">Email Notifications</h4>
                                            <p className="text-xs text-[#697180]">Receive digests and important updates via email.</p>
                                        </div>
                                        <label className="relative inline-flex items-center cursor-pointer">
                                            <input
                                                type="checkbox"
                                                aria-label="Email Notifications"
                                                className="sr-only peer"
                                                checked={notifData.email_notifications}
                                                onChange={() => setNotifData({ ...notifData, email_notifications: !notifData.email_notifications })}
                                            />
                                            <div className="w-9 h-5 bg-gray-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#3B54D6]"></div>
                                        </label>
                                    </div>

                                    <div className="w-full h-px bg-[#E3E6EB]"></div>

                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h4 className="text-sm font-semibold text-[#1B1F27]">Push Notifications</h4>
                                                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${pushSubscribed ? 'bg-emerald-50 text-emerald-700' : 'bg-[#EEF0F4] text-[#697180]'}`}>
                                                    {pushStatusLabel()}
                                                </span>
                                            </div>
                                            <p className="text-xs text-[#697180] mt-1">
                                                {isNative
                                                    ? (nativeKey === 'ios'
                                                        ? 'Push alerts reach this device through Apple Push Notification service.'
                                                        : 'Push alerts reach this device through Firebase Cloud Messaging.')
                                                    : 'Web push alerts reach this browser through a service worker, even when the tab is closed.'}
                                            </p>
                                            {pushConfig && !pushConfigured && (
                                                <p className="text-xs text-amber-700 mt-1">{pushConfigMessage}</p>
                                            )}
                                            {pushSupported && !isNative && pushPerm === 'denied' && (
                                                <p className="text-xs text-amber-700 mt-1">Notifications are blocked in your browser site settings.</p>
                                            )}
                                            {pushSupported && pushConfigured && (isNative || pushPerm !== 'denied') && (
                                                <div className="flex flex-wrap gap-2 mt-2">
                                                    {pushSubscribed ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={handleTestPushNotification}
                                                                disabled={pushBusy}
                                                                className="px-2.5 py-1 bg-[#EAEDFB] hover:bg-[#C5CFF5] text-[#3B54D6] rounded text-[11px] font-semibold disabled:opacity-50"
                                                            >
                                                                Send test push
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={handleDisablePush}
                                                                disabled={pushBusy}
                                                                className="px-2.5 py-1 bg-[#EEF0F4] hover:bg-[#E3E6EB] text-[#1B1F27] rounded text-[11px] font-semibold disabled:opacity-50"
                                                            >
                                                                {isNative ? 'Turn off on this device' : 'Turn off on this browser'}
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={handleEnablePush}
                                                            disabled={pushBusy}
                                                            className="px-2.5 py-1 bg-[#EAEDFB] hover:bg-[#C5CFF5] text-[#3B54D6] rounded text-[11px] font-semibold disabled:opacity-50"
                                                        >
                                                            {isNative ? 'Enable push on this device' : 'Enable push on this browser'}
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        <label className="relative inline-flex items-center cursor-pointer">
                                            <input
                                                type="checkbox"
                                                aria-label="Push Notifications"
                                                className="sr-only peer"
                                                checked={notifData.push_notifications}
                                                onChange={() => setNotifData({ ...notifData, push_notifications: !notifData.push_notifications })}
                                            />
                                            <div className="w-9 h-5 bg-gray-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#3B54D6]"></div>
                                        </label>
                                    </div>

                                    <div className="w-full h-px bg-[#E3E6EB]"></div>

                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h4 className="text-sm font-semibold text-[#1B1F27]">Daily Digest Emails</h4>
                                            <p className="text-xs text-[#697180]">Receive a daily summary of unread notifications.</p>
                                        </div>
                                        <label className="relative inline-flex items-center cursor-pointer">
                                            <input
                                                type="checkbox"
                                                aria-label="Daily Digest Emails"
                                                className="sr-only peer"
                                                checked={notifData.digest_enabled}
                                                onChange={() => setNotifData({ ...notifData, digest_enabled: !notifData.digest_enabled })}
                                            />
                                            <div className="w-9 h-5 bg-gray-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#3B54D6]"></div>
                                        </label>
                                    </div>
                                </div>

                                <div className="flex justify-end">
                                    <button
                                        onClick={handleSaveNotifs}
                                        disabled={loading}
                                        className="px-4 py-2 bg-[#3B54D6] text-white text-sm font-medium rounded hover:bg-[#4A62E0] transition-colors"
                                    >
                                        {loading ? 'Saving...' : 'Save Preferences'}
                                    </button>
                                </div>
                            </div>

    </>
);

export default NotificationsTab;
