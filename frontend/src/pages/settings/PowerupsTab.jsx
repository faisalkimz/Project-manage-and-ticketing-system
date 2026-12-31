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

const PowerupsTab = ({ powerups, setConfigPowerUp, togglePowerUp }) => (
    <>
                            <div className="animate-in fade-in duration-300">
                                <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-6">Integrations & Power-Ups</h2>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    {powerups.map((pu) => (
                                        <div
                                            key={pu.id}
                                            className="flex items-start gap-4 p-4 border border-[#E3E6EB] rounded hover:bg-[#FBFBFC] transition-colors bg-white"
                                        >
                                            <div className={`p-2 rounded ${pu.active ? 'bg-[#E9F2FF] text-[#3B54D6]' : 'bg-[#F6F7F9] text-[#697180]'}`}>
                                                <Zap size={20} />
                                            </div>
                                            <div className="flex-1">
                                                <div className="flex items-center justify-between mb-1">
                                                    <h4 className="font-semibold text-[#1B1F27] text-sm">{pu.name}</h4>
                                                    <button
                                                        onClick={() => togglePowerUp(pu.id)}
                                                        className={`text-xs font-semibold px-2 py-1 rounded transition-colors ${pu.active ? 'bg-[#E6F4EC] text-[#1F6B4A] hover:bg-[#D3F1DF]' : 'bg-[#F6F7F9] text-[#4B5563] hover:bg-[#EEF0F4]'}`}
                                                    >
                                                        {pu.active ? 'Enabled' : 'Enable'}
                                                    </button>
                                                </div>
                                                <p className="text-xs text-[#697180] leading-relaxed mb-2">{pu.desc}</p>
                                                {pu.active && (
                                                    <button onClick={() => setConfigPowerUp(pu)} className="text-[10px] font-semibold text-[#3B54D6] hover:underline flex items-center gap-1">
                                                        Configure <SettingsIcon size={10} />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
    </>
);

export default PowerupsTab;
