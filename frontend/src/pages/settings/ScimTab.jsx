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

const ScimTab = ({ enterpriseData, fetchScimUsers, handleCreateScimUser, handleDeactivateScimUser, newScimUser, scimLoading, scimUsers, setNewScimUser }) => (
    <>
                            <div className="animate-in fade-in duration-300 space-y-6 max-w-3xl">
                                <div>
                                    <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-1">SCIM 2.0 User Provisioning</h2>
                                    <p className="text-xs text-[#697180]">Connect Okta, Azure AD, or custom identity providers using the SCIM 2.0 Users API.</p>
                                </div>

                                <div className="bg-[#EAEDFB] border border-[#C5CFF5] rounded p-4 text-xs text-[#1B1F27] space-y-1">
                                    <p className="font-semibold">SCIM 2.0 Base Endpoint</p>
                                    <code className="block bg-white/80 px-2.5 py-1.5 rounded border border-[#C5CFF5] font-mono select-all">
                                        {enterpriseData?.scim_endpoint || apiUrl('/users/scim/v2/Users')}
                                    </code>
                                </div>

                                <form onSubmit={handleCreateScimUser} className="bg-white border border-[#E3E6EB] rounded p-5 space-y-3">
                                    <h3 className="text-sm font-semibold text-[#1B1F27]">Provision SCIM User</h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <input
                                            type="text"
                                            placeholder="userName (required)"
                                            value={newScimUser.userName}
                                            onChange={e => setNewScimUser({ ...newScimUser, userName: e.target.value })}
                                            className="px-3 py-2 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                            required
                                        />
                                        <input
                                            type="email"
                                            placeholder="Email"
                                            value={newScimUser.email}
                                            onChange={e => setNewScimUser({ ...newScimUser, email: e.target.value })}
                                            className="px-3 py-2 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                        />
                                        <input
                                            type="text"
                                            placeholder="First Name"
                                            value={newScimUser.givenName}
                                            onChange={e => setNewScimUser({ ...newScimUser, givenName: e.target.value })}
                                            className="px-3 py-2 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Last Name"
                                            value={newScimUser.familyName}
                                            onChange={e => setNewScimUser({ ...newScimUser, familyName: e.target.value })}
                                            className="px-3 py-2 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                        />
                                    </div>
                                    <div className="flex justify-end">
                                        <button type="submit" disabled={scimLoading} className="px-4 py-2 bg-[#3B54D6] text-white text-xs font-semibold rounded hover:bg-[#4A62E0] disabled:opacity-50">
                                            {scimLoading ? 'Provisioning...' : 'Provision User'}
                                        </button>
                                    </div>
                                </form>

                                <div className="bg-white border border-[#E3E6EB] rounded p-5 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-sm font-semibold text-[#1B1F27]">Directory Users ({scimUsers.length})</h3>
                                        <button onClick={fetchScimUsers} className="text-xs font-semibold text-[#3B54D6] hover:underline flex items-center gap-1">
                                            <RefreshCw size={12} /> Refresh
                                        </button>
                                    </div>
                                    {scimUsers.length === 0 ? (
                                        <p className="text-xs text-[#697180] italic">No SCIM directory users loaded (Admin access required).</p>
                                    ) : (
                                        <div className="divide-y divide-[#E3E6EB]">
                                            {scimUsers.map(su => (
                                                <div key={su.id} className="py-2.5 flex items-center justify-between text-xs">
                                                    <div>
                                                        <p className="font-semibold text-[#1B1F27]">{su.userName} <span className="font-normal text-[#697180]">({su.emails?.[0]?.value})</span></p>
                                                        <p className="text-[11px] text-[#697180]">SCIM ID: {su.id} · Status: {su.active ? 'Active' : 'Inactive'}</p>
                                                    </div>
                                                    {su.active && (
                                                        <button onClick={() => handleDeactivateScimUser(su.id)} className="text-xs font-semibold text-[#C0442E] hover:underline">
                                                            Deactivate
                                                        </button>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
    </>
);

export default ScimTab;
