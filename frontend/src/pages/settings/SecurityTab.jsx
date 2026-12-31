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

const SecurityTab = ({ disablePassword, fetchSessions, handleAddIp, handleDisable2FA, handleRemoveIp, handleRevokeAllOtherSessions, handleRevokeSession, handleSaveIpWhitelist, handleSavePassword, handleStart2FASetup, handleUnlockAccount, handleVerify2FA, ipInput, loading, otpSecret, passwords, qrCode, securityInfo, securityLoading, sessions, setDisablePassword, setIpInput, setPasswords, setSecurityInfo, setTwoFactorStep, setVerificationCode, twoFactorLoading, twoFactorStep, verificationCode, user }) => (
    <>
                            <div className="animate-in fade-in duration-300">
                                <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-6">Security & Privacy</h2>

                                <div className="space-y-6 max-w-2xl">
                                    {/* Account Lockout Status */}
                                    {securityInfo && (
                                        <div className={`border rounded p-4 flex items-start gap-3 ${securityInfo.account_locked ? 'bg-red-50 border-red-200' : 'bg-[#E6F4EC] border-[#ABF5D1]'}`}>
                                            {securityInfo.account_locked ? <AlertTriangle size={18} className="text-red-500 mt-0.5 shrink-0" /> : <CheckCircle2 size={18} className="text-[#1F6B4A] mt-0.5 shrink-0" />}
                                            <div className="flex-1 min-w-0">
                                                <p className={`text-sm font-semibold ${securityInfo.account_locked ? 'text-red-700' : 'text-[#1F6B4A]'}`}>
                                                    {securityInfo.account_locked ? 'Account Locked' : 'Account in Good Standing'}
                                                </p>
                                                <p className={`text-xs mt-0.5 ${securityInfo.account_locked ? 'text-red-600' : 'text-[#1F6B4A]'}`}>
                                                    {securityInfo.account_locked
                                                        ? `Locked until ${new Date(securityInfo.account_locked_until).toLocaleString()} due to ${securityInfo.failed_login_attempts} failed attempts.`
                                                        : `${securityInfo.failed_login_attempts} failed login attempt(s). Last login from ${securityInfo.last_login_ip || 'unknown'}. Current IP: ${securityInfo.current_ip}.`
                                                    }
                                                </p>
                                            </div>
                                            {securityInfo.account_locked && (
                                                <button onClick={handleUnlockAccount} disabled={securityLoading} className="shrink-0 px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded hover:bg-red-700 disabled:opacity-50">
                                                    Unlock Now
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    {/* Change Password */}
                                    <div className="bg-white border border-[#E3E6EB] rounded p-6">
                                        <div className="flex items-start gap-4 mb-6">
                                            <div className="mt-1 text-[#3B54D6]">
                                                <Lock size={20} />
                                            </div>
                                            <div className="flex-1">
                                                <h3 className="text-sm font-semibold text-[#1B1F27] mb-1">Change Password</h3>
                                                <p className="text-xs text-[#697180] mb-4">Ensure you use a strong password (min 8 chars, mixed case, symbols).</p>

                                                <form className="space-y-4" onSubmit={handleSavePassword}>
                                                    <div className="space-y-1">
                                                        <label className="block text-xs font-semibold text-[#1B1F27]">Current Password</label>
                                                        <input
                                                            type="password"
                                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] focus:ring-1 focus:ring-[#3B54D6]"
                                                            value={passwords.old_password}
                                                            onChange={e => setPasswords({ ...passwords, old_password: e.target.value })}
                                                            required
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <label className="block text-xs font-semibold text-[#1B1F27]">New Password</label>
                                                        <input
                                                            type="password"
                                                            className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] focus:ring-1 focus:ring-[#3B54D6]"
                                                            value={passwords.new_password}
                                                            onChange={e => setPasswords({ ...passwords, new_password: e.target.value })}
                                                            required
                                                        />
                                                    </div>
                                                    <div className="pt-2">
                                                        <button type="submit" disabled={loading} className="px-4 py-2 bg-[#3B54D6] text-white text-sm font-semibold rounded hover:bg-[#4A62E0] transition-colors">
                                                            {loading ? 'Updating...' : 'Update Password'}
                                                        </button>
                                                    </div>
                                                </form>
                                            </div>
                                        </div>
                                    </div>

                                    {/* 2FA */}
                                    <div className="bg-white border border-[#E3E6EB] rounded p-6 flex items-start gap-4">
                                        <div className="mt-1 text-[#3B54D6]">
                                            <Shield size={20} />
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex items-center justify-between mb-2">
                                                <h3 className="text-sm font-semibold text-[#1B1F27]">Two-Factor Authentication (2FA)</h3>
                                                {user?.is_2fa_enabled ? (
                                                    <span className="px-2 py-0.5 bg-[#E6F4EC] text-[#1F6B4A] text-[10px] font-semibold uppercase rounded flex items-center gap-1">
                                                        <CheckCircle2 size={12} /> Enabled
                                                    </span>
                                                ) : (
                                                    <span className="px-2 py-0.5 bg-[#EEF0F4] text-[#697180] text-[10px] font-semibold uppercase rounded">Disabled</span>
                                                )}
                                            </div>
                                            <p className="text-xs text-[#697180] mb-4">
                                                Add an extra layer of security to your account using a TOTP authenticator app (Google Authenticator, Authy, 1Password).
                                            </p>

                                            {user?.is_2fa_enabled ? (
                                                twoFactorStep === 'disable' ? (
                                                    <form onSubmit={handleDisable2FA} className="space-y-3 bg-[#F6F7F9] p-4 rounded border border-[#E3E6EB]">
                                                        <p className="text-xs font-semibold text-[#1B1F27]">Enter your current password to disable 2FA:</p>
                                                        <input
                                                            type="password"
                                                            placeholder="Current password"
                                                            value={disablePassword}
                                                            onChange={e => setDisablePassword(e.target.value)}
                                                            className="w-full px-3 py-2 bg-white border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6]"
                                                            required
                                                        />
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="submit"
                                                                disabled={twoFactorLoading}
                                                                className="px-4 py-2 bg-[#C0442E] text-white text-xs font-semibold rounded hover:bg-[#9E3523] transition-colors"
                                                            >
                                                                {twoFactorLoading ? 'Disabling...' : 'Confirm Disable 2FA'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => { setTwoFactorStep('idle'); setDisablePassword(''); }}
                                                                className="px-4 py-2 bg-white border border-[#E3E6EB] text-[#1B1F27] text-xs font-medium rounded hover:bg-[#EEF0F4]"
                                                            >
                                                                Cancel
                                                            </button>
                                                        </div>
                                                    </form>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setTwoFactorStep('disable')}
                                                        className="px-4 py-2 border border-[#C0442E] text-[#C0442E] text-sm font-medium rounded hover:bg-[#FBEAE7] transition-colors"
                                                    >
                                                        Disable 2FA
                                                    </button>
                                                )
                                            ) : twoFactorStep === 'setup' ? (
                                                <div className="space-y-4 bg-[#F6F7F9] p-4 rounded border border-[#E3E6EB]">
                                                    <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                                                        {qrCode && (
                                                            <div className="bg-white p-2 rounded border border-[#E3E6EB] shrink-0">
                                                                <img src={qrCode} alt="2FA QR Code" className="w-40 h-40 object-contain" />
                                                            </div>
                                                        )}
                                                        <div className="space-y-2 text-xs text-[#4B5563]">
                                                            <p className="font-semibold text-[#1B1F27]">1. Scan this QR code</p>
                                                            <p>Open your authenticator app and scan the QR code, or enter this secret key manually:</p>
                                                            <div className="px-3 py-1.5 bg-white border border-[#E3E6EB] rounded font-mono text-xs text-[#1B1F27] select-all break-all">
                                                                {otpSecret}
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleStart2FASetup(true)}
                                                                disabled={twoFactorLoading}
                                                                className="text-[11px] text-[#3B54D6] hover:underline font-medium"
                                                            >
                                                                Regenerate secret key
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <form onSubmit={handleVerify2FA} className="space-y-2 pt-2 border-t border-[#E3E6EB]">
                                                        <label className="block text-xs font-semibold text-[#1B1F27]">2. Enter the 6-digit verification code</label>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <input
                                                                type="text"
                                                                inputMode="numeric"
                                                                maxLength={6}
                                                                placeholder="000000"
                                                                value={verificationCode}
                                                                onChange={e => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                                                className="w-36 px-3 py-2 bg-white border border-[#E3E6EB] rounded text-sm font-mono tracking-widest text-center outline-none focus:border-[#3B54D6]"
                                                                required
                                                            />
                                                            <button
                                                                type="submit"
                                                                disabled={twoFactorLoading || verificationCode.length !== 6}
                                                                className="px-4 py-2 bg-[#3B54D6] text-white text-xs font-semibold rounded hover:bg-[#4A62E0] disabled:opacity-50 transition-colors"
                                                            >
                                                                {twoFactorLoading ? 'Verifying...' : 'Verify & Enable'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => { setTwoFactorStep('idle'); setVerificationCode(''); }}
                                                                className="px-4 py-2 bg-white border border-[#E3E6EB] text-[#1B1F27] text-xs font-medium rounded hover:bg-[#EEF0F4]"
                                                            >
                                                                Cancel
                                                            </button>
                                                        </div>
                                                    </form>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={twoFactorLoading}
                                                    onClick={() => handleStart2FASetup(false)}
                                                    className="px-4 py-2 bg-[#3B54D6] text-white text-sm font-semibold rounded hover:bg-[#4A62E0] transition-colors disabled:opacity-50"
                                                >
                                                    {twoFactorLoading ? <Skeleton className="w-16 h-3 rounded" /> : 'Enable 2FA'}
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* IP Whitelist */}
                                    <div className="bg-white border border-[#E3E6EB] rounded p-6">
                                        <div className="flex items-start gap-4">
                                            <div className="mt-1 text-[#3B54D6]"><Globe size={20} /></div>
                                            <div className="flex-1">
                                                <div className="flex items-center justify-between mb-1">
                                                    <h3 className="text-sm font-semibold text-[#1B1F27]">IP Address Whitelist</h3>
                                                    <label className="flex items-center gap-2 cursor-pointer">
                                                        <span className="text-xs text-[#697180]">Enforce</span>
                                                        <button
                                                            type="button"
                                                            role="switch"
                                                            aria-checked={securityInfo?.enforce_ip_whitelist}
                                                            onClick={() => securityInfo && setSecurityInfo({ ...securityInfo, enforce_ip_whitelist: !securityInfo.enforce_ip_whitelist })}
                                                            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${securityInfo?.enforce_ip_whitelist ? 'bg-[#3B54D6]' : 'bg-slate-300'}`}
                                                        >
                                                            <span className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow ring-0 transition duration-200 ${securityInfo?.enforce_ip_whitelist ? 'translate-x-4' : 'translate-x-0'}`} />
                                                        </button>
                                                    </label>
                                                </div>
                                                <p className="text-xs text-[#697180] mb-4">When enforcement is on, only listed IPs can log in to your account. Your current IP is <code className="bg-[#F6F7F9] px-1 rounded">{securityInfo?.current_ip || '...'}</code>.</p>

                                                <div className="flex gap-2 mb-3">
                                                    <input
                                                        type="text"
                                                        placeholder="e.g. 192.168.1.1"
                                                        value={ipInput}
                                                        onChange={e => setIpInput(e.target.value)}
                                                        onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddIp())}
                                                        className="flex-1 px-3 py-2 border border-[#E3E6EB] rounded text-sm outline-none focus:border-[#3B54D6] font-mono"
                                                    />
                                                    <button onClick={handleAddIp} className="px-3 py-2 bg-[#F6F7F9] border border-[#E3E6EB] rounded hover:bg-[#EEF0F4] text-[#4B5563]">
                                                        <Plus size={14} />
                                                    </button>
                                                </div>

                                                {securityInfo?.ip_whitelist?.length > 0 ? (
                                                    <div className="space-y-1 mb-4">
                                                        {securityInfo.ip_whitelist.map(ip => (
                                                            <div key={ip} className="flex items-center justify-between bg-[#F6F7F9] px-3 py-1.5 rounded border border-[#E3E6EB]">
                                                                <span className="text-xs font-mono text-[#1B1F27]">{ip}</span>
                                                                <button onClick={() => handleRemoveIp(ip)} className="text-[#C0442E] hover:text-[#9E3523] p-0.5">
                                                                    <X size={12} />
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <p className="text-xs text-[#697180] italic mb-4">No IPs added yet.</p>
                                                )}

                                                <button
                                                    onClick={handleSaveIpWhitelist}
                                                    disabled={securityLoading}
                                                    className="px-4 py-2 bg-[#3B54D6] text-white text-sm font-semibold rounded hover:bg-[#4A62E0] transition-colors disabled:opacity-50"
                                                >
                                                    {securityLoading ? 'Saving...' : 'Save Whitelist'}
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Active Sessions */}
                                    <div className="bg-white border border-[#E3E6EB] rounded p-6">
                                        <div className="flex items-start gap-4">
                                            <div className="mt-1 text-[#3B54D6]"><Monitor size={20} /></div>
                                            <div className="flex-1">
                                                <div className="flex items-center justify-between mb-1">
                                                    <h3 className="text-sm font-semibold text-[#1B1F27]">Active Sessions</h3>
                                                    <button
                                                        onClick={handleRevokeAllOtherSessions}
                                                        disabled={securityLoading || sessions.length <= 1}
                                                        className="text-xs font-semibold text-[#C0442E] hover:underline disabled:opacity-40 disabled:no-underline flex items-center gap-1"
                                                    >
                                                        <Ban size={12} /> Revoke All Others
                                                    </button>
                                                </div>
                                                <p className="text-xs text-[#697180] mb-4">These are the devices currently signed into your account.</p>

                                                {sessions.length === 0 ? (
                                                    <p className="text-xs text-[#697180] italic">No active sessions found.</p>
                                                ) : (
                                                    <div className="space-y-2">
                                                        {sessions.map(session => (
                                                            <div key={session.id} className="flex items-center justify-between bg-[#F6F7F9] p-3 rounded border border-[#E3E6EB]">
                                                                <div className="flex items-center gap-3 min-w-0">
                                                                    <div className="text-[#697180] shrink-0">
                                                                        {session.device_type === 'mobile' ? <Smartphone size={16} /> : session.device_type === 'tablet' ? <Tablet size={16} /> : <Monitor size={16} />}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <p className="text-xs font-semibold text-[#1B1F27] truncate">{session.ip_address}</p>
                                                                        <p className="text-[11px] text-[#697180] truncate">{session.user_agent?.slice(0, 60)}{session.user_agent?.length > 60 ? '…' : ''}</p>
                                                                        <p className="text-[10px] text-[#697180] mt-0.5 flex items-center gap-1">
                                                                            <Wifi size={9} /> Last active: {new Date(session.last_activity).toLocaleString()}
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                                <button
                                                                    onClick={() => handleRevokeSession(session.id)}
                                                                    className="shrink-0 ml-2 px-3 py-1 text-xs font-semibold border border-[#E3E6EB] text-[#4B5563] rounded hover:bg-[#FBEAE7] hover:border-[#C0442E] hover:text-[#C0442E] transition-colors"
                                                                >
                                                                    Revoke
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                                <button
                                                    onClick={fetchSessions}
                                                    className="mt-3 text-xs text-[#3B54D6] hover:underline flex items-center gap-1"
                                                >
                                                    <RefreshCw size={11} /> Refresh sessions
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
    </>
);

export default SecurityTab;
