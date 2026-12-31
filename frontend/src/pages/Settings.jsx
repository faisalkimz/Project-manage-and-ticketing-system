import { useState, useEffect, useRef } from 'react';
import {
    User, Bell, Shield, Lock, Save, CheckCircle, CheckCircle2, Mail, Smartphone,
    AlertTriangle, Edit2, Key, CreditCard, Activity, Zap, ExternalLink,
    ChevronRight, ZapOff, Info, Settings as SettingsIcon, X, Upload, Trash2, Camera,
    Globe, Monitor, Tablet, Wifi, Ban, RefreshCw, Plus, Palette, Calendar,
    Users, Download
} from 'lucide-react';
import useAuthStore from '../store/authStore';
import api from '../services/api';
import {
    disableNativePush, disablePush, enableNativePush, enablePush,
    getNativePushToken, getPermission, getPushSubscription,
    isNativePushSupported, isPushSupported,
} from '../services/pushNotifications';
import { nativePlatform } from '../services/nativeApp';
import { Skeleton } from '../components/Skeleton';
import { apiUrl, mediaUrl } from '../services/urls';
import { useToast } from '../components/Toast';
import Breadcrumbs from '../components/Breadcrumbs';
import ProfileTab from './settings/ProfileTab';
import NotificationsTab from './settings/NotificationsTab';
import ActivityTab from './settings/ActivityTab';
import BillingTab from './settings/BillingTab';
import DataTab from './settings/DataTab';
import PowerupsTab from './settings/PowerupsTab';
import SecurityTab from './settings/SecurityTab';
import BrandingTab from './settings/BrandingTab';
import ScheduleTab from './settings/ScheduleTab';
import AiTab from './settings/AiTab';
import ScimTab from './settings/ScimTab';

const Settings = () => {
    const { user, updateProfile, checkAuth } = useAuthStore();
    const { showToast } = useToast();
    const fileInputRef = useRef(null);
    const apiKeyRef = useRef(null);
    const [activeTab, setActiveTab] = useState('profile');
    const [loading, setLoading] = useState(false);
    const [recentActivity, setRecentActivity] = useState([]);
    const [configPowerUp, setConfigPowerUp] = useState(null);

    // Profile State
    const [profileData, setProfileData] = useState({
        job_title: '',
        bio: '',
        department: 'GENERAL'
    });

    // Notifications State
    const [notifData, setNotifData] = useState({
        email_notifications: true,
        push_notifications: true,
        digest_enabled: false,
        task_updates_only: false
    });

    // Password State
    const [passwords, setPasswords] = useState({ old_password: '', new_password: '' });

    // 2FA State
    const [twoFactorStep, setTwoFactorStep] = useState('idle');
    const [qrCode, setQrCode] = useState('');
    const [otpSecret, setOtpSecret] = useState('');
    const [verificationCode, setVerificationCode] = useState('');
    const [disablePassword, setDisablePassword] = useState('');
    const [twoFactorLoading, setTwoFactorLoading] = useState(false);

    // Security/Sessions State
    const [securityInfo, setSecurityInfo] = useState(null);
    const [sessions, setSessions] = useState([]);
    const [ipInput, setIpInput] = useState('');
    const [securityLoading, setSecurityLoading] = useState(false);
    const [emailStatus, setEmailStatus] = useState(null);

    useEffect(() => {
        if (user) {
            setProfileData({
                job_title: user.job_title || '',
                bio: user.bio || '',
                department: user.department || 'GENERAL'
            });
            setNotifData({
                email_notifications: user.email_notifications ?? true,
                push_notifications: user.push_notifications ?? true,
                digest_enabled: user.digest_enabled ?? false,
                task_updates_only: user.task_updates_only ?? false
            });
        }
    }, [user]);

    // Enterprise Branding State
    useEffect(() => {
        api.get('/users/email-status/').then(res => setEmailStatus(res.data)).catch(() => setEmailStatus(null));
    }, []);

    const [enterpriseData, setEnterpriseData] = useState(null);
    const [brandingLoading, setBrandingLoading] = useState(false);
    const [brandingError, setBrandingError] = useState('');
    const [brandingForm, setBrandingForm] = useState({
        name: '',
        domain: '',
        primary_color: '#3B54D6',
        secondary_color: '#14181D',
        custom_domain: '',
        sso_enabled: false,
        sso_provider: '',
        sso_metadata: '{}',
    });
    const [logoFile, setLogoFile] = useState(null);

    // SCIM 2.0 Provisioning & Push State
    const [scimUsers, setScimUsers] = useState([]);
    const [scimLoading, setScimLoading] = useState(false);
    const [newScimUser, setNewScimUser] = useState({ userName: '', email: '', givenName: '', familyName: '' });
    const [pushPerm, setPushPerm] = useState(getPermission());
    const [pushConfig, setPushConfig] = useState(null);
    const [pushSubscribed, setPushSubscribed] = useState(false);
    const [pushBusy, setPushBusy] = useState(false);
    const [isNative] = useState(() => isNativePushSupported());
    const [pushSupported] = useState(() => isNativePushSupported() || isPushSupported());

    // Billing / Subscription Plans State
    const [plans, setPlans] = useState([]);
    const [currentSub, setCurrentSub] = useState(null);
    const [billingLoading, setBillingLoading] = useState(false);

    // Work Schedule & Resource Holidays State
    const [workSchedule, setWorkSchedule] = useState(null);
    const [scheduleForm, setScheduleForm] = useState({ daily_capacity_hours: '8.0', work_days: '1,2,3,4,5' });
    const [holidays, setHolidays] = useState([]);
    const [newHoliday, setNewHoliday] = useState({ name: '', start_date: '', end_date: '' });
    const [scheduleLoading, setScheduleLoading] = useState(false);

    // AI Prompt Templates & Token Usage State
    const [aiTemplates, setAiTemplates] = useState([]);
    const [aiLogs, setAiLogs] = useState([]);
    const [newAiTemplate, setNewAiTemplate] = useState({ name: '', description: '', template_text: '' });
    const [aiLoading, setAiLoading] = useState(false);

    useEffect(() => {
        if (activeTab === 'activity') {
            fetchActivity();
        }
        if (activeTab === 'security') {
            fetchSecurityInfo();
            fetchSessions();
        }
        if (activeTab === 'branding') {
            fetchEnterprise();
        }
        if (activeTab === 'billing') {
            fetchBilling();
        }
        if (activeTab === 'schedule') {
            fetchScheduleAndHolidays();
        }
        if (activeTab === 'ai') {
            fetchAiData();
        }
        if (activeTab === 'scim') {
            fetchScimUsers();
            fetchEnterprise();
        }
        if (activeTab === 'notifications') {
            fetchPushStatus();
        }
    }, [activeTab]);

    const fetchScimUsers = async () => {
        setScimLoading(true);
        try {
            const res = await api.get('/users/scim/v2/Users');
            setScimUsers(res.data?.Resources || []);
        } catch (e) {
            console.error('Failed to load SCIM users', e);
        } finally {
            setScimLoading(false);
        }
    };

    const handleCreateScimUser = async (e) => {
        e.preventDefault();
        if (!newScimUser.userName.trim()) return;
        setScimLoading(true);
        try {
            await api.post('/users/scim/v2/Users', {
                userName: newScimUser.userName.trim(),
                emails: [{ value: newScimUser.email.trim() || `${newScimUser.userName.trim()}@example.com`, primary: true }],
                name: { givenName: newScimUser.givenName.trim(), familyName: newScimUser.familyName.trim() },
                active: true,
            });
            setNewScimUser({ userName: '', email: '', givenName: '', familyName: '' });
            showToast('SCIM user provisioned!', 'success');
            fetchScimUsers();
        } catch (e) {
            showToast(e.response?.data?.detail || 'SCIM provisioning failed (Admin required)', 'error');
        } finally {
            setScimLoading(false);
        }
    };

    const handleDeactivateScimUser = async (scimId) => {
        try {
            await api.delete(`/users/scim/v2/Users/${scimId}`);
            showToast('SCIM user deactivated', 'info');
            fetchScimUsers();
        } catch (e) {
            showToast('Failed to deactivate SCIM user', 'error');
        }
    };

    const fetchPushStatus = async () => {
        setPushPerm(getPermission());
        try {
            const [configRes, localSub] = await Promise.all([
                api.get('/notifications/push/config/'),
                isNative ? getNativePushToken() : getPushSubscription(),
            ]);
            setPushConfig(configRes.data);
            const registered = isNative
                ? !!configRes.data.native?.subscribed
                : !!configRes.data.subscribed;
            setPushSubscribed(!!localSub && registered);
        } catch (e) {
            setPushConfig({ enabled: false, message: 'Could not load push status.' });
            setPushSubscribed(false);
        }
    };

    const nativeKey = nativePlatform() === 'ios' ? 'ios' : 'android';
    const pushConfigured = isNative
        ? !!pushConfig?.native?.[nativeKey]?.enabled
        : !!pushConfig?.enabled;
    const pushConfigMessage = isNative
        ? (pushConfig?.native?.[nativeKey]?.message || pushConfig?.native?.message)
        : pushConfig?.message;

    const pushStatusLabel = () => {
        if (!pushSupported) return 'Not supported';
        if (!pushConfig) return 'Checking…';
        if (!pushConfigured) return 'Not configured';
        if (isNative) return pushSubscribed ? 'On for this device' : 'Off';
        if (pushPerm === 'denied') return 'Blocked in browser';
        if (pushSubscribed) return 'On for this browser';
        return 'Off';
    };

    const handleEnablePush = async () => {
        if (!pushConfigured) return;
        setPushBusy(true);
        try {
            if (isNative) {
                const device = await enableNativePush();
                await api.post('/notifications/push/device/', device);
            } else {
                const subscription = await enablePush(pushConfig.public_key);
                await api.post('/notifications/push/subscribe/', subscription);
            }
            await updateProfile({ push_notifications: true });
            setNotifData(prev => ({ ...prev, push_notifications: true }));
            setPushPerm(getPermission());
            setPushSubscribed(true);
            showToast(
                isNative
                    ? 'Push notifications are on for this device.'
                    : 'Push notifications are on for this browser.',
                'success',
            );
        } catch (e) {
            setPushPerm(getPermission());
            showToast(e.response?.data?.detail || e.message || 'Could not enable push notifications.', 'error');
        } finally {
            setPushBusy(false);
        }
    };

    const handleDisablePush = async () => {
        setPushBusy(true);
        try {
            if (isNative) {
                const token = await disableNativePush();
                if (token) {
                    await api.post('/notifications/push/device/unsubscribe/', { token });
                }
            } else {
                const endpoint = await disablePush();
                if (endpoint) {
                    await api.post('/notifications/push/unsubscribe/', { endpoint });
                }
            }
            setPushPerm(getPermission());
            setPushSubscribed(false);
            showToast(
                isNative
                    ? 'Push notifications are off for this device.'
                    : 'Push notifications are off for this browser.',
                'info',
            );
        } catch (e) {
            showToast(e.response?.data?.detail || 'Could not turn off push notifications.', 'error');
        } finally {
            setPushBusy(false);
        }
    };

    const handleTestPushNotification = async () => {
        if (!pushSubscribed) {
            showToast(isNative ? 'Enable push on this device first.' : 'Enable push on this browser first.', 'info');
            return;
        }
        setPushBusy(true);
        try {
            const res = await api.post('/notifications/push/test/');
            showToast(res.data?.detail || 'Test push notification sent.', 'success');
        } catch (e) {
            showToast(e.response?.data?.detail || 'Test push notification failed.', 'error');
        } finally {
            setPushBusy(false);
        }
    };

    const fetchBilling = async () => {
        setBillingLoading(true);
        try {
            const res = await api.get('/users/billing/');
            setPlans(res.data.plans || []);
            setCurrentSub(res.data.current_subscription || null);
        } catch (e) {
            console.error('Failed to fetch billing plans', e);
        } finally {
            setBillingLoading(false);
        }
    };

    const handleSelectPlan = async (planId) => {
        setBillingLoading(true);
        try {
            const res = await api.post('/users/billing/', { plan_id: planId });
            setCurrentSub(res.data);
            showToast(`Switched to ${res.data.plan_name} plan!`, 'success');
        } catch (e) {
            showToast(e.response?.data?.detail || 'Failed to switch plan', 'error');
        } finally {
            setBillingLoading(false);
        }
    };

    const fetchScheduleAndHolidays = async () => {
        setScheduleLoading(true);
        try {
            const [schedRes, holRes] = await Promise.all([
                api.get('/timetracking/schedules/'),
                api.get('/timetracking/holidays/')
            ]);
            const schedList = Array.isArray(schedRes.data) ? schedRes.data : (schedRes.data?.results || []);
            const mySched = schedList.find(s => s.user === user?.id) || schedList[0] || null;
            setWorkSchedule(mySched);
            if (mySched) {
                setScheduleForm({
                    daily_capacity_hours: String(mySched.daily_capacity_hours || '8.0'),
                    work_days: mySched.work_days || '1,2,3,4,5'
                });
            }
            setHolidays(Array.isArray(holRes.data) ? holRes.data : (holRes.data?.results || []));
        } catch (e) {
            console.error('Failed to fetch schedule/holidays', e);
        } finally {
            setScheduleLoading(false);
        }
    };

    const handleSaveSchedule = async (e) => {
        e.preventDefault();
        setScheduleLoading(true);
        try {
            if (workSchedule?.id) {
                const res = await api.patch(`/timetracking/schedules/${workSchedule.id}/`, scheduleForm);
                setWorkSchedule(res.data);
            } else {
                const res = await api.post('/timetracking/schedules/', { ...scheduleForm, user: user?.id });
                setWorkSchedule(res.data);
            }
            showToast('Work schedule saved!', 'success');
        } catch (e) {
            showToast('Failed to save work schedule', 'error');
        } finally {
            setScheduleLoading(false);
        }
    };

    const handleAddHoliday = async (e) => {
        e.preventDefault();
        if (!newHoliday.name || !newHoliday.start_date || !newHoliday.end_date) return;
        try {
            await api.post('/timetracking/holidays/', { ...newHoliday, user: user?.id });
            setNewHoliday({ name: '', start_date: '', end_date: '' });
            showToast('Holiday added!', 'success');
            fetchScheduleAndHolidays();
        } catch (e) {
            showToast('Failed to add holiday', 'error');
        }
    };

    const handleDeleteHoliday = async (holidayId) => {
        try {
            await api.delete(`/timetracking/holidays/${holidayId}/`);
            setHolidays(prev => prev.filter(h => h.id !== holidayId));
            showToast('Holiday removed', 'info');
        } catch (e) {
            showToast('Failed to remove holiday', 'error');
        }
    };

    const fetchAiData = async () => {
        setAiLoading(true);
        try {
            const [tplRes, logRes] = await Promise.all([
                api.get('/ai/templates/'),
                api.get('/ai/logs/')
            ]);
            setAiTemplates(Array.isArray(tplRes.data) ? tplRes.data : (tplRes.data?.results || []));
            setAiLogs(Array.isArray(logRes.data) ? logRes.data : (logRes.data?.results || []));
        } catch (e) {
            console.error('Failed to fetch AI data', e);
        } finally {
            setAiLoading(false);
        }
    };

    const handleCreateAiTemplate = async (e) => {
        e.preventDefault();
        if (!newAiTemplate.name || !newAiTemplate.template_text) return;
        try {
            await api.post('/ai/templates/', newAiTemplate);
            setNewAiTemplate({ name: '', description: '', template_text: '' });
            showToast('AI prompt template created!', 'success');
            fetchAiData();
        } catch (e) {
            showToast('Failed to create template', 'error');
        }
    };

    const handleDeleteAiTemplate = async (tplId) => {
        try {
            await api.delete(`/ai/templates/${tplId}/`);
            setAiTemplates(prev => prev.filter(t => t.id !== tplId));
            showToast('Template deleted', 'info');
        } catch (e) {
            showToast('Failed to delete template', 'error');
        }
    };

    const fetchEnterprise = async () => {
        setBrandingLoading(true);
        setBrandingError('');
        try {
            const res = await api.get('/users/enterprise/');
            setEnterpriseData(res.data);
            setBrandingForm({
                name: res.data.name || '',
                domain: res.data.domain || '',
                primary_color: res.data.primary_color || '#3B54D6',
                secondary_color: res.data.secondary_color || '#14181D',
                custom_domain: res.data.custom_domain || '',
                sso_enabled: !!res.data.sso_enabled,
                sso_provider: res.data.sso_provider || '',
                sso_metadata: JSON.stringify(res.data.sso_metadata || {}, null, 2),
            });
        } catch (e) {
            if (e.response?.status === 404) {
                setBrandingError('No enterprise is linked to your account.');
            } else {
                setBrandingError('Failed to load enterprise branding.');
            }
        } finally {
            setBrandingLoading(false);
        }
    };

    const handleSaveBranding = async (e) => {
        e.preventDefault();
        setBrandingLoading(true);
        try {
            const fd = new FormData();
            fd.append('name', brandingForm.name);
            fd.append('domain', brandingForm.domain);
            fd.append('primary_color', brandingForm.primary_color);
            fd.append('secondary_color', brandingForm.secondary_color);
            fd.append('custom_domain', brandingForm.custom_domain);
            fd.append('sso_enabled', brandingForm.sso_enabled ? 'true' : 'false');
            fd.append('sso_provider', brandingForm.sso_provider);
            fd.append('sso_metadata', brandingForm.sso_metadata || '{}');
            if (logoFile) {
                fd.append('logo', logoFile);
            }
            const res = await api.patch('/users/enterprise/', fd, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setEnterpriseData(res.data);
            setLogoFile(null);
            showToast('Enterprise branding saved!', 'success');
        } catch (err) {
            showToast(err.response?.data?.detail || 'Failed to save branding', 'error');
        } finally {
            setBrandingLoading(false);
        }
    };

    const fetchActivity = async () => {
        try {
            const res = await api.get('/activity/audit-logs/');
            setRecentActivity(res.data.slice(0, 15));
        } catch (e) {
            console.error('Failed to fetch activity', e);
        }
    };

    const fetchSecurityInfo = async () => {
        try {
            const res = await api.get('/users/security/');
            setSecurityInfo(res.data);
        } catch (e) {
            console.error('Failed to fetch security info', e);
        }
    };

    const fetchSessions = async () => {
        try {
            const res = await api.get('/users/sessions/');
            setSessions(res.data);
        } catch (e) {
            console.error('Failed to fetch sessions', e);
        }
    };

    const handleRevokeSession = async (sessionId) => {
        try {
            await api.delete(`/users/sessions/?id=${sessionId}`);
            setSessions(prev => prev.filter(s => s.id !== sessionId));
            showToast('Session revoked.', 'success');
        } catch (e) {
            showToast('Failed to revoke session.', 'error');
        }
    };

    const handleRevokeAllOtherSessions = async () => {
        setSecurityLoading(true);
        try {
            await api.delete('/users/sessions/?id=others');
            await fetchSessions();
            showToast('All other sessions revoked.', 'success');
        } catch (e) {
            showToast('Failed to revoke sessions.', 'error');
        } finally {
            setSecurityLoading(false);
        }
    };

    const handleAddIp = () => {
        const trimmed = ipInput.trim();
        if (!trimmed || !securityInfo) return;
        const list = [...(securityInfo.ip_whitelist || [])];
        if (!list.includes(trimmed)) {
            setSecurityInfo({ ...securityInfo, ip_whitelist: [...list, trimmed] });
        }
        setIpInput('');
    };

    const handleRemoveIp = (ip) => {
        setSecurityInfo({ ...securityInfo, ip_whitelist: securityInfo.ip_whitelist.filter(i => i !== ip) });
    };

    const handleSaveIpWhitelist = async () => {
        setSecurityLoading(true);
        try {
            await api.patch('/users/security/', {
                ip_whitelist: securityInfo.ip_whitelist,
                enforce_ip_whitelist: securityInfo.enforce_ip_whitelist,
            });
            showToast('IP whitelist saved!', 'success');
            await checkAuth();
        } catch (e) {
            showToast('Failed to save IP whitelist.', 'error');
        } finally {
            setSecurityLoading(false);
        }
    };

    const handleUnlockAccount = async () => {
        setSecurityLoading(true);
        try {
            await api.post('/users/security/', { action: 'unlock' });
            showToast('Account unlocked!', 'success');
            await fetchSecurityInfo();
        } catch (e) {
            showToast('Failed to unlock account.', 'error');
        } finally {
            setSecurityLoading(false);
        }
    };

    const handleSaveProfile = async (e) => {
        e.preventDefault();
        setLoading(true);
        const success = await updateProfile(profileData);
        setLoading(false);
        if (success) {
            showToast('Profile updated successfully!', 'success');
        } else {
            showToast('Failed to update profile.', 'error');
        }
    };

    const handleSaveNotifs = async () => {
        setLoading(true);
        const success = await updateProfile(notifData);
        setLoading(false);
        if (success) {
            showToast('Preferences saved!', 'success');
        }
    };

    const handleSavePassword = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            await api.put('/users/change-password/', passwords);
            showToast('Password updated successfully!', 'success');
            setPasswords({ old_password: '', new_password: '' });
        } catch (error) {
            showToast('Failed to update password. Check your current password.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleStart2FASetup = async (regenerate = false) => {
        setTwoFactorLoading(true);
        try {
            const url = regenerate ? '/users/2fa/setup/?regenerate=true' : '/users/2fa/setup/';
            const res = await api.get(url);
            setQrCode(res.data.qr_code);
            setOtpSecret(res.data.otp_secret);
            setVerificationCode('');
            setTwoFactorStep('setup');
        } catch (error) {
            showToast('Failed to initialize 2FA setup.', 'error');
        } finally {
            setTwoFactorLoading(false);
        }
    };

    const handleVerify2FA = async (e) => {
        e.preventDefault();
        if (!verificationCode.trim()) return;
        setTwoFactorLoading(true);
        try {
            const res = await api.post('/users/2fa/verify/', { token: verificationCode.trim() });
            showToast(res.data.message || '2FA enabled successfully!', 'success');
            setTwoFactorStep('idle');
            setVerificationCode('');
            setQrCode('');
            setOtpSecret('');
            await checkAuth();
        } catch (error) {
            showToast(error.response?.data?.error || 'Invalid verification code.', 'error');
        } finally {
            setTwoFactorLoading(false);
        }
    };

    const handleDisable2FA = async (e) => {
        e.preventDefault();
        if (!disablePassword) return;
        setTwoFactorLoading(true);
        try {
            const res = await api.post('/users/2fa/disable/', { password: disablePassword });
            showToast(res.data.message || '2FA disabled.', 'success');
            setTwoFactorStep('idle');
            setDisablePassword('');
            await checkAuth();
        } catch (error) {
            showToast(error.response?.data?.error || 'Failed to disable 2FA. Check your password.', 'error');
        } finally {
            setTwoFactorLoading(false);
        }
    };

    const handleAvatarClick = () => {
        fileInputRef.current?.click();
    };

    const handleAvatarChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 5 * 1024 * 1024) {
            showToast('Image file size must be less than 5MB.', 'error');
            return;
        }

        setLoading(true);
        const formData = new FormData();
        formData.append('profile_image', file);

        const success = await updateProfile(formData);
        setLoading(false);

        if (success) {
            showToast('Avatar updated successfully!', 'success');
        } else {
            showToast('Failed to upload avatar.', 'error');
        }
    };

    const handleRemoveAvatar = async () => {
        setLoading(true);
        const success = await updateProfile({ profile_image: null });
        setLoading(false);
        if (success) {
            showToast('Avatar removed successfully.', 'info');
        } else {
            showToast('Failed to remove avatar.', 'error');
        }
    };

    // Power-Ups State
    const [powerups, setPowerups] = useState(() => {
        const saved = localStorage.getItem('mbabali_powerups');
        return saved ? JSON.parse(saved) : [
            { id: 'slack', name: 'Slack', desc: 'Send alerts to channels.', icon: Zap, active: true },
            { id: 'github', name: 'GitHub', desc: 'Link pull requests.', icon: Zap, active: false },
            { id: 'gdrive', name: 'Google Drive', desc: 'Attach files easily.', icon: Zap, active: false },
            { id: 'butler', name: 'Butler', desc: 'Automate repetitive tasks.', icon: Zap, active: true },
            { id: 'calendar', name: 'CalendarView', desc: 'Visualize by date.', icon: Zap, active: false },
            { id: 'jira', name: 'Jira Integration', desc: 'Sync with Jira...', icon: Zap, active: false },
        ];
    });

    useEffect(() => {
        localStorage.setItem('mbabali_powerups', JSON.stringify(powerups));
    }, [powerups]);

    const togglePowerUp = (id) => {
        setPowerups(prev => prev.map(p => p.id === id ? { ...p, active: !p.active } : p));
        const pu = powerups.find(p => p.id === id);
        showToast(`${pu.name} ${!pu.active ? 'enabled' : 'disabled'}!`, 'info');
    };

    const handleSaveConfig = () => {
        if (apiKeyRef.current && configPowerUp) {
            const key = apiKeyRef.current.value;
            setPowerups(prev => prev.map(p => p.id === configPowerUp.id ? { ...p, config: { apiKey: key } } : p));
            showToast(`${configPowerUp.name} settings saved!`, 'success');
            setConfigPowerUp(null);
        }
    };

    const [exportingWorkspace, setExportingWorkspace] = useState(false);
    const [importingWorkspace, setImportingWorkspace] = useState(false);

    const handleWorkspaceExport = async () => {
        setExportingWorkspace(true);
        try {
            const res = await api.get('/users/workspace-export/', { responseType: 'blob' });
            const disposition = res.headers?.['content-disposition'] || '';
            const match = /filename="?([^"]+)"?/.exec(disposition);
            const today = new Date().toISOString().slice(0, 10);
            const filename = match ? match[1] : `workspace-export-${today}.json`;
            const url = window.URL.createObjectURL(
                new Blob([res.data], { type: 'application/json' }),
            );
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
            showToast('Workspace export downloaded.', 'success');
        } catch (err) {
            showToast('Failed to export workspace data.', 'error');
        } finally {
            setExportingWorkspace(false);
        }
    };

    const handleWorkspaceImport = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setImportingWorkspace(true);
        try {
            const text = await file.text();
            let payload;
            try {
                payload = JSON.parse(text);
            } catch {
                showToast('The file is not valid JSON.', 'error');
                return;
            }
            const res = await api.post('/users/workspace-import/', payload);
            const created = res.data?.created || {};
            showToast(
                `Imported ${created.projects || 0} projects and ${created.tasks || 0} tasks.`,
                'success',
            );
        } catch (err) {
            showToast(err.response?.data?.error || 'Failed to import workspace data.', 'error');
        } finally {
            setImportingWorkspace(false);
        }
    };

    const tabs = [
        { id: 'profile', label: 'Profile & Visibility', icon: User },
        { id: 'notifications', label: 'Notifications', icon: Bell },
        { id: 'activity', label: 'Activity', icon: Activity },
        { id: 'powerups', label: 'Power-Ups', icon: Zap },
        { id: 'billing', label: 'Billing', icon: CreditCard },
        { id: 'security', label: 'Security & Privacy', icon: Shield },
        { id: 'data', label: 'Data Export', icon: Download },
        { id: 'branding', label: 'Enterprise & Branding', icon: Palette, adminOnly: true },
        { id: 'scim', label: 'SCIM Provisioning', icon: Users, adminOnly: true },
        { id: 'schedule', label: 'Schedule & Holidays', icon: Calendar },
        { id: 'ai', label: 'AI & Prompts', icon: Zap },
    ];

    return (
        <div className="min-h-screen bg-[#FBFBFC]">
            <div className="mx-auto max-w-6xl px-4 md:px-7 py-5 md:py-6 pb-24 md:pb-8">
                <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Settings' }]} />
                <header className="mb-6">
                    <p className="eyebrow mb-1">Account</p>
                    <h1 className="page-title">Settings</h1>
                    <p className="meta mt-1">
                        Signed in as <span className="text-[#4B5563]">{user?.username}</span> · {user?.email}
                    </p>
                </header>

                {emailStatus && !emailStatus.configured && !emailStatus.debug && (
                    <div className="mb-6 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                        <div className="text-sm">
                            <p className="font-semibold">Email delivery is not configured</p>
                            <p className="mt-1 text-amber-800">
                                Invites and password resets will not reach inboxes. Set EMAIL_BACKEND to the SMTP backend and provide EMAIL_HOST, EMAIL_HOST_USER and EMAIL_HOST_PASSWORD in your environment.
                            </p>
                            {emailStatus.issues?.length ? (
                                <ul className="mt-2 list-disc pl-5 text-amber-800">
                                    {emailStatus.issues.map((iss, i) => <li key={i}>{iss}</li>)}
                                </ul>
                            ) : null}
                        </div>
                    </div>
                )}
                {emailStatus && !emailStatus.configured && emailStatus.debug && (
                    <div className="mb-6 flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700">
                        <Info className="mt-0.5 h-5 w-5 shrink-0" />
                        <div className="text-sm">
                            <p className="font-semibold">Email is using the console backend (development)</p>
                            <p className="mt-1 text-slate-600">Emails are printed to the server console. Configure SMTP before deploying to production.</p>
                        </div>
                    </div>
                )}

                <div className="mb-6 flex items-center justify-between rounded-lg border border-[#E3E6EB] bg-white px-4 py-3">
                    <div>
                        <p className="text-sm font-medium text-[#1B1F27]">Email delivery</p>
                        <p className="text-xs text-[#697180]">
                            {emailStatus ? (emailStatus.configured ? 'Configured — emails are being delivered.' : 'Not configured — invites and resets will not reach inboxes.') : 'Checking configuration…'}
                        </p>
                    </div>
                    {(user?.role === 'ADMIN' || user?.is_superuser) && (
                        <button
                            type="button"
                            onClick={async () => {
                                try {
                                    const res = await api.post('/users/send-test-email/');
                                    showToast(res.data?.message || 'Test email sent.', 'success');
                                } catch (err) {
                                    showToast(err.response?.data?.error || 'Failed to send test email.', 'error');
                                }
                            }}
                            className="btn btn-secondary h-9"
                        >
                            Send test email
                        </button>
                    )}
                </div>

                <div className="flex flex-col md:flex-row gap-6 items-start">
                    {/* Section navigation */}
                    <aside className="w-full md:w-[232px] flex flex-row md:flex-col overflow-x-auto md:overflow-visible gap-0.5 pb-1 md:pb-0 scrollbar-hide shrink-0 md:sticky md:top-16">
                        {tabs.filter(tab => !tab.adminOnly || user?.role === 'ADMIN' || user?.is_superuser).map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                aria-current={activeTab === tab.id ? 'page' : undefined}
                                className={`flex items-center gap-2.5 h-8 px-2.5 rounded text-[13px] whitespace-nowrap transition-colors shrink-0 md:w-full ${activeTab === tab.id
                                    ? 'bg-[#F2F3F6] text-[#1B1F27] font-medium'
                                    : 'text-[#697180] hover:bg-[#F6F7F9] hover:text-[#1B1F27]'
                                    }`}
                            >
                                <tab.icon
                                    size={15}
                                    strokeWidth={1.9}
                                    className={`shrink-0 ${activeTab === tab.id ? 'text-[#1B1F27]' : 'text-[#697180]'}`}
                                />
                                <span className="truncate">{tab.label}</span>
                            </button>
                        ))}
                    </aside>

                    {/* Section content */}
                    <div className="flex-1 min-w-0 w-full panel min-h-[560px]">
                        <div className="px-4 md:px-6 py-5">

                        {activeTab === 'profile' && <ProfileTab fileInputRef={fileInputRef} handleAvatarChange={handleAvatarChange} handleAvatarClick={handleAvatarClick} handleRemoveAvatar={handleRemoveAvatar} handleSaveProfile={handleSaveProfile} loading={loading} profileData={profileData} setProfileData={setProfileData} user={user} />}

                        {activeTab === 'notifications' && <NotificationsTab isNative={isNative} pushSupported={pushSupported} handleDisablePush={handleDisablePush} handleEnablePush={handleEnablePush} handleSaveNotifs={handleSaveNotifs} handleTestPushNotification={handleTestPushNotification} loading={loading} nativeKey={nativeKey} notifData={notifData} pushBusy={pushBusy} pushConfig={pushConfig} pushConfigMessage={pushConfigMessage} pushConfigured={pushConfigured} pushPerm={pushPerm} pushStatusLabel={pushStatusLabel} pushSubscribed={pushSubscribed} setNotifData={setNotifData} />}

                        {activeTab === 'activity' && <ActivityTab fetchActivity={fetchActivity} recentActivity={recentActivity} />}

                        {activeTab === 'billing' && <BillingTab billingLoading={billingLoading} currentSub={currentSub} handleSelectPlan={handleSelectPlan} plans={plans} user={user} />}

                        {activeTab === 'data' && <DataTab exportingWorkspace={exportingWorkspace} handleWorkspaceExport={handleWorkspaceExport} handleWorkspaceImport={handleWorkspaceImport} importingWorkspace={importingWorkspace} />}

                        {activeTab === 'powerups' && <PowerupsTab powerups={powerups} setConfigPowerUp={setConfigPowerUp} togglePowerUp={togglePowerUp} />}

                        {activeTab === 'security' && <SecurityTab disablePassword={disablePassword} fetchSessions={fetchSessions} handleAddIp={handleAddIp} handleDisable2FA={handleDisable2FA} handleRemoveIp={handleRemoveIp} handleRevokeAllOtherSessions={handleRevokeAllOtherSessions} handleRevokeSession={handleRevokeSession} handleSaveIpWhitelist={handleSaveIpWhitelist} handleSavePassword={handleSavePassword} handleStart2FASetup={handleStart2FASetup} handleUnlockAccount={handleUnlockAccount} handleVerify2FA={handleVerify2FA} ipInput={ipInput} loading={loading} otpSecret={otpSecret} passwords={passwords} qrCode={qrCode} securityInfo={securityInfo} securityLoading={securityLoading} sessions={sessions} setDisablePassword={setDisablePassword} setIpInput={setIpInput} setPasswords={setPasswords} setSecurityInfo={setSecurityInfo} setTwoFactorStep={setTwoFactorStep} setVerificationCode={setVerificationCode} twoFactorLoading={twoFactorLoading} twoFactorStep={twoFactorStep} verificationCode={verificationCode} user={user} />}

                        {activeTab === 'branding' && <BrandingTab brandingError={brandingError} brandingForm={brandingForm} brandingLoading={brandingLoading} enterpriseData={enterpriseData} handleSaveBranding={handleSaveBranding} setBrandingForm={setBrandingForm} setLogoFile={setLogoFile} />}

                        {activeTab === 'schedule' && <ScheduleTab handleAddHoliday={handleAddHoliday} handleDeleteHoliday={handleDeleteHoliday} handleSaveSchedule={handleSaveSchedule} holidays={holidays} newHoliday={newHoliday} scheduleForm={scheduleForm} scheduleLoading={scheduleLoading} setNewHoliday={setNewHoliday} setScheduleForm={setScheduleForm} />}

                        {activeTab === 'ai' && <AiTab aiLogs={aiLogs} aiTemplates={aiTemplates} handleCreateAiTemplate={handleCreateAiTemplate} handleDeleteAiTemplate={handleDeleteAiTemplate} newAiTemplate={newAiTemplate} setNewAiTemplate={setNewAiTemplate} />}

                        {activeTab === 'scim' && <ScimTab enterpriseData={enterpriseData} fetchScimUsers={fetchScimUsers} handleCreateScimUser={handleCreateScimUser} handleDeactivateScimUser={handleDeactivateScimUser} newScimUser={newScimUser} scimLoading={scimLoading} scimUsers={scimUsers} setNewScimUser={setNewScimUser} />}
                    </div>
                </div>
                </div>
            </div>

            {configPowerUp && (
                <div className="fixed inset-0 z-50 bg-[#14181D]/50 flex items-center justify-center p-4" onClick={() => setConfigPowerUp(null)}>
                    <div className="bg-white w-full max-w-lg rounded animate-in fade-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-[#E3E6EB] flex justify-between items-center bg-[#F6F7F9]">
                            <h3 className="text-sm font-semibold text-[#1B1F27]">Configure {configPowerUp.name}</h3>
                            <button onClick={() => setConfigPowerUp(null)} className="text-[#697180] hover:text-[#1B1F27]"><X size={20} /></button>
                        </div>
                        <div className="p-6">
                            <p className="text-sm text-[#697180] mb-4">
                                Configure settings for the <strong>{configPowerUp.name}</strong> integration.
                            </p>
                            <div className="mb-4">
                                <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">API Key / Webhook URL</label>
                                <div className="relative">
                                    <input
                                        type="password"
                                        defaultValue={configPowerUp.config?.apiKey || ''}
                                        ref={apiKeyRef}
                                        placeholder="Enter API Key"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none font-mono text-[#1B1F27]"
                                    />
                                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[#697180]">
                                        <Lock size={12} />
                                    </div>
                                </div>
                                <p className="text-[10px] text-[#697180] mt-1">Enter the API key provided by {configPowerUp.name}.</p>
                            </div>
                            <div className="flex justify-end gap-3 pt-2">
                                <button onClick={() => setConfigPowerUp(null)} className="px-4 py-2 border border-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] hover:bg-[#F6F7F9]">Cancel</button>
                                <button onClick={handleSaveConfig} className="px-4 py-2 bg-[#3B54D6] text-white rounded text-sm font-semibold hover:bg-[#4A62E0]">Save Changes</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Settings;
