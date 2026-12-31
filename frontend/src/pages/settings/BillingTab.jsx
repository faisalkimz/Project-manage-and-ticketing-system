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

const BillingTab = ({ billingLoading, currentSub, handleSelectPlan, plans, user }) => (
    <>
                            <div className="animate-in fade-in duration-300">
                                <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-2">Plan & Billing</h2>
                                <p className="text-xs text-[#697180] mb-6">Manage your organization&apos;s subscription plan and seat limits.</p>

                                {currentSub ? (
                                    <div className="bg-white border border-[#E3E6EB] rounded p-6 mb-6">
                                        <div className="flex items-center justify-between mb-3">
                                            <div>
                                                <h3 className="text-base font-semibold text-[#1B1F27]">{currentSub.plan_name} Plan</h3>
                                                <p className="text-sm text-[#697180]">${currentSub.price_monthly}/user/month · {currentSub.billing_email}</p>
                                            </div>
                                            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1F6B4A] bg-[#E6F4EC] px-3 py-1.5 rounded">
                                                <CheckCircle2 size={14} /> {currentSub.is_active ? 'Active' : 'Inactive'}
                                            </span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="bg-[#F6F7F9] border border-[#E3E6EB] rounded p-4 mb-6 text-xs text-[#697180]">
                                        No active subscription selected yet. Choose a plan below.
                                    </div>
                                )}

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                                    {plans.map(plan => {
                                        const isCurrent = currentSub?.plan_id === plan.id;
                                        return (
                                            <div key={plan.id} className={`bg-white border rounded p-5 flex flex-col justify-between ${isCurrent ? 'border-[#3B54D6] ring-2 ring-[#3B54D6]/20' : 'border-[#E3E6EB]'}`}>
                                                <div>
                                                    <div className="flex items-center justify-between mb-2">
                                                        <h4 className="text-sm font-semibold text-[#1B1F27]">{plan.name}</h4>
                                                        {isCurrent && <span className="text-[10px] font-semibold uppercase bg-[#EAEDFB] text-[#3B54D6] px-2 py-0.5 rounded">Current</span>}
                                                    </div>
                                                    <p className="text-[20px] font-semibold text-[#1B1F27] mb-3">${plan.price_monthly}<span className="text-xs font-normal text-[#697180]">/mo</span></p>
                                                    <ul className="space-y-1.5 text-xs text-[#4B5563] mb-4">
                                                        <li>Up to {plan.max_users} users</li>
                                                        <li>{plan.max_storage_gb} GB storage</li>
                                                        <li>AI Assistant: {plan.features?.ai_enabled ? 'Included' : 'No'}</li>
                                                        <li>SSO: {plan.features?.sso ? 'Included' : 'No'}</li>
                                                    </ul>
                                                </div>
                                                <button
                                                    type="button"
                                                    disabled={isCurrent || billingLoading}
                                                    onClick={() => handleSelectPlan(plan.id)}
                                                    className={`w-full py-2 rounded text-xs font-semibold transition-colors ${isCurrent ? 'bg-[#EEF0F4] text-[#697180] cursor-default' : 'bg-[#3B54D6] text-white hover:bg-[#4A62E0] disabled:opacity-50'}`}
                                                >
                                                    {isCurrent ? 'Active Plan' : `Switch to ${plan.name}`}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
    </>
);

export default BillingTab;
