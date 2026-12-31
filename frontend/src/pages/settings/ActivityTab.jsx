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

const ActivityTab = ({ fetchActivity, recentActivity }) => (
    <>
                            <div className="animate-in fade-in duration-300">
                                <div className="flex items-center justify-between mb-6">
                                    <h2 className="text-[15px] font-semibold text-[#1B1F27]">Activity Log</h2>
                                    <button onClick={fetchActivity} className="text-sm text-[#3B54D6] hover:underline font-medium">Refresh</button>
                                </div>

                                <div className="bg-white rounded border border-[#E3E6EB]">
                                    {recentActivity.length > 0 ? (
                                        <table className="w-full text-sm text-left">
                                            <thead className="bg-[#F6F7F9] text-[#697180] font-semibold border-b border-[#E3E6EB]">
                                                <tr>
                                                    <th className="px-4 py-3">Action</th>
                                                    <th className="px-4 py-3">Date</th>
                                                    <th className="px-4 py-3">Details</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[#E3E6EB]">
                                                {recentActivity.map((log, i) => {
                                                    const formatDetails = (d) => {
                                                        if (!d) return '-';
                                                        if (typeof d === 'string') return d;
                                                        if (d.changes) {
                                                            return Object.entries(d.changes).map(([k, v]) => {
                                                                const field = k.replace(/_/g, ' ');
                                                                const oldVal = v.old === null || v.old === undefined || v.old === 'Unassigned' ? 'None' : v.old;
                                                                const newVal = v.new === null || v.new === undefined ? 'None' : v.new;
                                                                return `${field.charAt(0).toUpperCase() + field.slice(1)}: ${oldVal} → ${newVal}`;
                                                            }).join(', ');
                                                        }
                                                        return JSON.stringify(d);
                                                    };
                                                    const displayDetails = formatDetails(log.details);

                                                    return (
                                                        <tr key={i} className="hover:bg-[#FBFBFC]">
                                                            <td className="px-4 py-3 font-medium text-[#1B1F27]">{log.action}</td>
                                                            <td className="px-4 py-3 text-[#697180] whitespace-nowrap">
                                                                {new Date(log.timestamp).toLocaleDateString()} {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                            </td>
                                                            <td className="px-4 py-3 text-[#1B1F27] max-w-md truncate" title={displayDetails}>
                                                                {displayDetails}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>

                                        </table>
                                    ) : (
                                        <div className="p-8 text-center text-[#697180]">
                                            No recent activity found.
                                        </div>
                                    )}
                                </div>
                            </div>
    </>
);

export default ActivityTab;
