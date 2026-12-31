import { useState, useEffect, useRef } from 'react';
import {
    User, Bell, Shield, Lock, Save, CheckCircle, CheckCircle2, Mail, Smartphone,
    AlertTriangle, Edit2, Key, CreditCard, Activity, Zap, ExternalLink,
    ChevronRight, ZapOff, Info, Settings as SettingsIcon, X, Upload, Trash2, Camera,
    Globe, Monitor, Tablet, Wifi, Ban, RefreshCw, Plus, Palette, Calendar, Sparkles,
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
        { id: 'ai', label: 'AI & Prompts', icon: Sparkles },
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

                        {activeTab === 'profile' && (
                            <div>
                                <section className="mb-6">
                                    <div className="flex items-start justify-between gap-4 mb-5">
                                        <div>
                                            <h2 className="text-[15px] font-semibold text-[#1B1F27]">Profile &amp; visibility</h2>
                                            <p className="meta mt-0.5">How you appear to the people you work with.</p>
                                        </div>
                                        <button type="button" className="btn btn-secondary btn-sm shrink-0">
                                            View public profile
                                        </button>
                                    </div>

                                    <div className="flex flex-col sm:flex-row items-center gap-4 mb-6 p-4 bg-[#FBFBFC] rounded border border-[#E3E6EB]">
                                        <div className="relative group cursor-pointer" onClick={handleAvatarClick} title="Click to upload avatar">
                                            <div className="w-14 h-14 rounded-full overflow-hidden border border-[#E3E6EB] group-hover:border-[#3B54D6] transition-colors">
                                                {user?.profile_image ? (
                                                    <img
                                                        src={mediaUrl(user.profile_image)}
                                                        alt="Profile"
                                                        className="w-full h-full object-cover"
                                                    />
                                                ) : (
                                                    <div className="w-full h-full bg-[#3B54D6] flex items-center justify-center text-[16px] font-semibold text-white">
                                                        {user?.username?.[0]?.toUpperCase()}
                                                    </div>
                                                )}
                                            </div>
                                            <input
                                                type="file"
                                                ref={fileInputRef}
                                                className="hidden"
                                                accept="image/*"
                                                onChange={handleAvatarChange}
                                            />
                                            <div className="absolute inset-0 bg-black/40 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                                <Camera size={24} />
                                            </div>
                                            <div className="absolute -bottom-1 -right-1 bg-white p-1.5 rounded-full border border-[#E3E6EB] text-[#697180] group-hover:text-[#3B54D6]">
                                                <Edit2 size={14} />
                                            </div>
                                        </div>
                                        <div className="flex-1 text-center sm:text-left">
                                            <h3 className="text-[15px] font-semibold text-[#1B1F27] mb-0.5">{user?.username}</h3>
                                            <p className="text-sm text-[#697180] mb-3">{user?.email}</p>
                                            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                                                <button
                                                    type="button"
                                                    onClick={handleAvatarClick}
                                                    disabled={loading}
                                                    className="btn btn-secondary btn-sm"
                                                >
                                                    <Upload size={13} /> Upload photo
                                                </button>
                                                {user?.profile_image && (
                                                    <button
                                                        type="button"
                                                        onClick={handleRemoveAvatar}
                                                        disabled={loading}
                                                        className="btn btn-secondary btn-sm text-[#B43E34] border-[#E9C9C5]"
                                                    >
                                                        <Trash2 size={13} /> Remove
                                                    </button>
                                                )}
                                                <span className="text-[11px] text-[#697180] block sm:inline ml-1">JPG, PNG or GIF, max 5MB</span>
                                            </div>
                                        </div>
                                    </div>

                                    <form onSubmit={handleSaveProfile} className="space-y-5">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div>
                                                <label className="field-label" htmlFor="settings-job-title">Job title</label>
                                                <input
                                                    id="settings-job-title"
                                                    type="text"
                                                    className="field"
                                                    value={profileData.job_title}
                                                    onChange={e => setProfileData({ ...profileData, job_title: e.target.value })}
                                                    placeholder="e.g. Project Manager"
                                                />
                                            </div>
                                            <div>
                                                <label className="field-label" htmlFor="settings-department">Department</label>
                                                <select
                                                    id="settings-department"
                                                    className="field cursor-pointer"
                                                    value={profileData.department}
                                                    onChange={e => setProfileData({ ...profileData, department: e.target.value })}
                                                >
                                                    <option value="GENERAL">General</option>
                                                    <option value="CORE_ENGINEERING">Engineering</option>
                                                    <option value="PRODUCT_DESIGN">Design</option>
                                                    <option value="CUSTOMER_SUCCESS">Customer Success</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div>
                                            <label className="field-label" htmlFor="settings-bio">Bio</label>
                                            <textarea
                                                id="settings-bio"
                                                className="field min-h-[96px] resize-y"
                                                value={profileData.bio}
                                                onChange={e => setProfileData({ ...profileData, bio: e.target.value })}
                                                placeholder="Tell us about yourself..."
                                            />
                                        </div>

                                        <div className="p-4 bg-[#F6F7F9] rounded border border-[#E3E6EB] flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <Shield size={18} className="text-[#697180]" />
                                                <div>
                                                    <h4 className="font-semibold text-[#1B1F27] text-sm">Public Profile</h4>
                                                    <p className="text-xs text-[#697180]">Make your profile visible to team members</p>
                                                </div>
                                            </div>
                                            <label className="relative inline-flex items-center cursor-pointer">
                                                <input type="checkbox" aria-label="Public Profile" className="sr-only peer" defaultChecked />
                                                <div className="w-11 h-6 bg-gray-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#3B54D6]"></div>
                                            </label>
                                        </div>

                                        <div className="pt-4 border-t border-[#E3E6EB] flex justify-end">
                                            <button
                                                type="submit"
                                                disabled={loading}
                                                className="px-6 py-2 bg-[#3B54D6] text-white font-semibold rounded hover:bg-[#2E42B4] transition-colors disabled:opacity-50"
                                            >
                                                {loading ? 'Saving...' : 'Save Changes'}
                                            </button>
                                        </div>
                                    </form>
                                </section>
                            </div>
                        )}

                        {activeTab === 'notifications' && (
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

                        )}

                        {activeTab === 'activity' && (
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
                        )}

                        {activeTab === 'billing' && (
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
                        )}

                        {activeTab === 'data' && (
                            <div className="animate-in fade-in duration-300">
                                <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-6">Data Export</h2>
                                <div className="bg-white border border-[#E3E6EB] rounded p-6 max-w-2xl">
                                    <div className="flex items-start gap-4">
                                        <div className="mt-1 text-[#3B54D6]">
                                            <Download size={20} />
                                        </div>
                                        <div className="flex-1">
                                            <h3 className="text-sm font-semibold text-[#1B1F27] mb-1">Download workspace data</h3>
                                            <p className="text-xs text-[#697180] mb-4 leading-relaxed">
                                                Get one JSON file with the projects, tasks, tickets, documents,
                                                wiki pages, comments, time entries and other records you can already
                                                open. Records from private projects you cannot read and from other
                                                companies are not included. Password hashes and access tokens are
                                                never exported.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={handleWorkspaceExport}
                                                disabled={exportingWorkspace}
                                                className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
                                            >
                                                <Download size={15} />
                                                {exportingWorkspace ? 'Preparing export...' : 'Download JSON export'}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                <div className="bg-white border border-[#E3E6EB] rounded p-6 max-w-2xl mt-4">
                                    <div className="flex items-start gap-4">
                                        <div className="mt-1 text-[#3B54D6]">
                                            <Upload size={20} />
                                        </div>
                                        <div className="flex-1">
                                            <h3 className="text-sm font-semibold text-[#1B1F27] mb-1">Import workspace data</h3>
                                            <p className="text-xs text-[#697180] mb-4 leading-relaxed">
                                                Upload a JSON file from this export. Projects, tasks, tickets,
                                                wiki pages and the other work records become new records in your
                                                company. Existing records are not changed. Documents, comments and
                                                time entries are not imported.
                                            </p>
                                            <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-sm font-semibold cursor-pointer">
                                                <Upload size={15} />
                                                {importingWorkspace ? 'Importing...' : 'Import JSON file'}
                                                <input
                                                    type="file"
                                                    accept="application/json,.json"
                                                    className="sr-only"
                                                    aria-label="Import workspace JSON file"
                                                    onChange={handleWorkspaceImport}
                                                    disabled={importingWorkspace}
                                                />
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'powerups' && (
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
                        )}

                        {activeTab === 'security' && (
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
                        )}

                        {activeTab === 'branding' && (
                            <div className="animate-in fade-in duration-300">
                                <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-2">Branding & White-labeling</h2>
                                <p className="text-xs text-[#697180] mb-6">Customize your organization&apos;s logo, brand colors, custom domain, and SSO configuration.</p>

                                {brandingLoading && !enterpriseData ? (
                                    <p className="text-sm text-[#697180]">Loading enterprise branding...</p>
                                ) : brandingError ? (
                                    <div className="p-4 bg-[#F6F7F9] border border-[#E3E6EB] rounded text-sm text-[#697180]">
                                        {brandingError}
                                    </div>
                                ) : (
                                    <form onSubmit={handleSaveBranding} className="space-y-6 max-w-2xl">
                                        <div className="bg-white border border-[#E3E6EB] rounded p-6 space-y-4">
                                            <div>
                                                <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">Organization Name</label>
                                                <input
                                                    type="text"
                                                    value={brandingForm.name}
                                                    onChange={e => setBrandingForm({ ...brandingForm, name: e.target.value })}
                                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                                                    required
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-xs font-semibold text-[#697180] uppercase mb-2">Brand Logo</label>
                                                <div className="flex items-center gap-4">
                                                    {enterpriseData?.logo && (
                                                        <img src={enterpriseData.logo} alt="Enterprise Logo" className="h-12 w-12 object-contain rounded border border-[#E3E6EB] bg-[#FBFBFC] p-1" />
                                                    )}
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        onChange={e => setLogoFile(e.target.files?.[0] || null)}
                                                        className="text-xs text-[#697180] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-[#EEF0F4] file:text-[#1B1F27] hover:file:bg-[#E3E6EB]"
                                                    />
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                <div>
                                                    <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">Primary Color</label>
                                                    <div className="flex items-center gap-2">
                                                        <input
                                                            type="color"
                                                            value={brandingForm.primary_color}
                                                            onChange={e => setBrandingForm({ ...brandingForm, primary_color: e.target.value })}
                                                            className="w-10 h-9 rounded border border-[#E3E6EB] cursor-pointer"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={brandingForm.primary_color}
                                                            onChange={e => setBrandingForm({ ...brandingForm, primary_color: e.target.value })}
                                                            className="flex-1 px-3 py-2 border border-[#E3E6EB] rounded text-sm font-mono focus:border-[#3B54D6] outline-none"
                                                        />
                                                    </div>
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">Secondary Color</label>
                                                    <div className="flex items-center gap-2">
                                                        <input
                                                            type="color"
                                                            value={brandingForm.secondary_color}
                                                            onChange={e => setBrandingForm({ ...brandingForm, secondary_color: e.target.value })}
                                                            className="w-10 h-9 rounded border border-[#E3E6EB] cursor-pointer"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={brandingForm.secondary_color}
                                                            onChange={e => setBrandingForm({ ...brandingForm, secondary_color: e.target.value })}
                                                            className="flex-1 px-3 py-2 border border-[#E3E6EB] rounded text-sm font-mono focus:border-[#3B54D6] outline-none"
                                                        />
                                                    </div>
                                                </div>
                                            </div>

                                            <div>
                                                <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">Custom Domain</label>
                                                <input
                                                    type="text"
                                                    placeholder="projects.yourcompany.com"
                                                    value={brandingForm.custom_domain}
                                                    onChange={e => setBrandingForm({ ...brandingForm, custom_domain: e.target.value })}
                                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                                                />
                                            </div>

                                            <div className="pt-2 border-t border-[#E3E6EB] space-y-3">
                                                <label className="flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={brandingForm.sso_enabled}
                                                        onChange={e => setBrandingForm({ ...brandingForm, sso_enabled: e.target.checked })}
                                                        className="rounded border-[#E3E6EB] text-[#3B54D6]"
                                                    />
                                                    <span className="text-sm font-semibold text-[#1B1F27]">Enable Single Sign-On (SSO)</span>
                                                </label>
                                                {brandingForm.sso_enabled && (
                                                    <div className="space-y-3">
                                                        <div>
                                                            <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">SSO Provider</label>
                                                            <select
                                                                value={brandingForm.sso_provider}
                                                                onChange={e => setBrandingForm({ ...brandingForm, sso_provider: e.target.value })}
                                                                className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none bg-white"
                                                            >
                                                                <option value="">Select Provider</option>
                                                                <option value="GOOGLE">Google Workspace</option>
                                                                <option value="OKTA">Okta</option>
                                                                <option value="AZURE">Microsoft Entra ID (Azure AD)</option>
                                                            </select>
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">Primary Organization Domain</label>
                                                            <input
                                                                type="text"
                                                                placeholder="company.com"
                                                                value={brandingForm.domain}
                                                                onChange={e => setBrandingForm({ ...brandingForm, domain: e.target.value })}
                                                                className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">SSO Metadata / IdP Config (JSON)</label>
                                                            <textarea
                                                                rows={3}
                                                                value={brandingForm.sso_metadata}
                                                                onChange={e => setBrandingForm({ ...brandingForm, sso_metadata: e.target.value })}
                                                                placeholder='{"client_id": "...", "client_secret": "...", "issuer": "https://idp.example.com/oauth2/default"}'
                                                                className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-xs font-mono focus:border-[#3B54D6] outline-none"
                                                            />
                                                            <p className="mt-1.5 text-[11px] leading-4 text-[#697180]">
                                                                Add client_id, client_secret and issuer. You can also set authorize_url, token_url, userinfo_url and redirect_uri.
                                                                Register this callback URL with your provider: {'{your API URL}'}/api/users/sso/callback/.
                                                                Users sign in on the Log in page with their work email.
                                                            </p>
                                                        </div>
                                                    </div>
                                                )}
                                                {enterpriseData && (
                                                    <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                                                        <div className="p-2.5 bg-[#F6F7F9] rounded border border-[#E3E6EB]">
                                                            <span className="text-[#697180]">Org Members:</span>{' '}
                                                            <strong className="text-[#1B1F27]">{enterpriseData.user_count ?? '-'}</strong>
                                                        </div>
                                                        <div className="p-2.5 bg-[#F6F7F9] rounded border border-[#E3E6EB]">
                                                            <span className="text-[#697180]">Org Teams:</span>{' '}
                                                            <strong className="text-[#1B1F27]">{enterpriseData.team_count ?? '-'}</strong>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="pt-2 flex justify-end">
                                                <button
                                                    type="submit"
                                                    disabled={brandingLoading}
                                                    className="px-5 py-2 bg-[#3B54D6] text-white text-sm font-semibold rounded hover:bg-[#4A62E0] transition-colors disabled:opacity-50 flex items-center gap-2"
                                                >
                                                    <Save size={15} /> {brandingLoading ? 'Saving...' : 'Save Branding'}
                                                </button>
                                            </div>
                                        </div>
                                    </form>
                                )}
                            </div>
                        )}

                        {activeTab === 'schedule' && (
                            <div className="animate-in fade-in duration-300 space-y-6 max-w-2xl">
                                <div>
                                    <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-1">Work Schedule & Resource Holidays</h2>
                                    <p className="text-xs text-[#697180]">Configure your daily capacity hours, working days, and planned time off.</p>
                                </div>

                                <form onSubmit={handleSaveSchedule} className="bg-white border border-[#E3E6EB] rounded p-6 space-y-4">
                                    <h3 className="text-sm font-semibold text-[#1B1F27]">Working Hours & Days</h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">Daily Capacity (Hours)</label>
                                            <input
                                                type="number"
                                                step="0.5"
                                                min="1"
                                                max="24"
                                                value={scheduleForm.daily_capacity_hours}
                                                onChange={e => setScheduleForm({ ...scheduleForm, daily_capacity_hours: e.target.value })}
                                                className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-[#697180] uppercase mb-1">Work Days (0=Mon .. 6=Sun)</label>
                                            <input
                                                type="text"
                                                value={scheduleForm.work_days}
                                                onChange={e => setScheduleForm({ ...scheduleForm, work_days: e.target.value })}
                                                placeholder="1,2,3,4,5"
                                                className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none font-mono"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex justify-end">
                                        <button
                                            type="submit"
                                            disabled={scheduleLoading}
                                            className="px-4 py-2 bg-[#3B54D6] text-white text-xs font-semibold rounded hover:bg-[#4A62E0] disabled:opacity-50"
                                        >
                                            {scheduleLoading ? 'Saving...' : 'Save Schedule'}
                                        </button>
                                    </div>
                                </form>

                                <div className="bg-white border border-[#E3E6EB] rounded p-6 space-y-4">
                                    <h3 className="text-sm font-semibold text-[#1B1F27]">Resource Holidays & Time Off</h3>
                                    <form onSubmit={handleAddHoliday} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                        <input
                                            type="text"
                                            placeholder="Holiday name..."
                                            value={newHoliday.name}
                                            onChange={e => setNewHoliday({ ...newHoliday, name: e.target.value })}
                                            className="sm:col-span-2 px-3 py-2 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                            required
                                        />
                                        <input
                                            type="date"
                                            value={newHoliday.start_date}
                                            onChange={e => setNewHoliday({ ...newHoliday, start_date: e.target.value })}
                                            className="px-2 py-2 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                            required
                                        />
                                        <div className="flex gap-2">
                                            <input
                                                type="date"
                                                value={newHoliday.end_date}
                                                onChange={e => setNewHoliday({ ...newHoliday, end_date: e.target.value })}
                                                className="flex-1 px-2 py-2 border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                required
                                            />
                                            <button type="submit" className="px-3 py-2 bg-[#3B54D6] text-white text-xs font-semibold rounded hover:bg-[#4A62E0]">
                                                Add
                                            </button>
                                        </div>
                                    </form>
                                    {holidays.length === 0 ? (
                                        <p className="text-xs text-[#697180] italic">No holidays scheduled.</p>
                                    ) : (
                                        <div className="space-y-2">
                                            {holidays.map(h => (
                                                <div key={h.id} className="flex items-center justify-between p-3 bg-[#F6F7F9] rounded border border-[#E3E6EB]">
                                                    <div>
                                                        <p className="text-xs font-semibold text-[#1B1F27]">{h.name}</p>
                                                        <p className="text-[11px] text-[#697180]">{h.start_date} → {h.end_date}</p>
                                                    </div>
                                                    <button onClick={() => handleDeleteHoliday(h.id)} className="text-[#C0442E] hover:underline text-xs font-semibold">
                                                        Remove
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {activeTab === 'ai' && (
                            <div className="animate-in fade-in duration-300 space-y-6 max-w-3xl">
                                <div>
                                    <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-1">AI Prompt Templates & Token Usage</h2>
                                    <p className="text-xs text-[#697180]">Manage reusable AI prompt templates and monitor AI assistant token consumption.</p>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div className="bg-white border border-[#E3E6EB] rounded p-4">
                                        <p className="text-[11px] font-semibold text-[#697180] uppercase">Total AI Requests</p>
                                        <p className="text-[20px] font-semibold text-[#1B1F27] mt-1">{aiLogs.length}</p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] rounded p-4">
                                        <p className="text-[11px] font-semibold text-[#697180] uppercase">Total Tokens Used</p>
                                        <p className="text-[20px] font-semibold text-[#3B54D6] mt-1">
                                            {aiLogs.reduce((acc, l) => acc + (l.tokens_used || 0), 0).toLocaleString()}
                                        </p>
                                    </div>
                                    <div className="bg-white border border-[#E3E6EB] rounded p-4">
                                        <p className="text-[11px] font-semibold text-[#697180] uppercase">Active Templates</p>
                                        <p className="text-[20px] font-semibold text-[#1B1F27] mt-1">{aiTemplates.length}</p>
                                    </div>
                                </div>

                                <div className="bg-white border border-[#E3E6EB] rounded p-6 space-y-4">
                                    <h3 className="text-sm font-semibold text-[#1B1F27]">Prompt Templates</h3>
                                    <form onSubmit={handleCreateAiTemplate} className="space-y-3 bg-[#F6F7F9] p-4 rounded border border-[#E3E6EB]">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <input
                                                type="text"
                                                placeholder="Template name (e.g. Sprint Retro)"
                                                value={newAiTemplate.name}
                                                onChange={e => setNewAiTemplate({ ...newAiTemplate, name: e.target.value })}
                                                className="px-3 py-2 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                required
                                            />
                                            <input
                                                type="text"
                                                placeholder="Short description..."
                                                value={newAiTemplate.description}
                                                onChange={e => setNewAiTemplate({ ...newAiTemplate, description: e.target.value })}
                                                className="px-3 py-2 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                            />
                                        </div>
                                        <textarea
                                            rows={2}
                                            placeholder="Prompt template text (use {{variable}} placeholders)..."
                                            value={newAiTemplate.template_text}
                                            onChange={e => setNewAiTemplate({ ...newAiTemplate, template_text: e.target.value })}
                                            className="w-full px-3 py-2 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                            required
                                        />
                                        <div className="flex justify-end">
                                            <button type="submit" className="px-4 py-1.5 bg-[#3B54D6] text-white text-xs font-semibold rounded hover:bg-[#4A62E0]">
                                                Create Template
                                            </button>
                                        </div>
                                    </form>
                                    {aiTemplates.length === 0 ? (
                                        <p className="text-xs text-[#697180] italic">No prompt templates created yet.</p>
                                    ) : (
                                        <div className="space-y-2">
                                            {aiTemplates.map(tpl => (
                                                <div key={tpl.id} className="p-3 border border-[#E3E6EB] rounded flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-[#1B1F27]">{tpl.name}</p>
                                                        {tpl.description && <p className="text-[11px] text-[#697180]">{tpl.description}</p>}
                                                        <p className="text-[11px] text-[#4B5563] font-mono bg-[#F6F7F9] p-1.5 rounded mt-1 truncate">{tpl.template_text}</p>
                                                    </div>
                                                    <button onClick={() => handleDeleteAiTemplate(tpl.id)} className="text-xs font-semibold text-[#C0442E] hover:underline shrink-0">
                                                        Delete
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="bg-white border border-[#E3E6EB] rounded p-6 space-y-3">
                                    <h3 className="text-sm font-semibold text-[#1B1F27]">Recent AI Request Logs</h3>
                                    {aiLogs.length === 0 ? (
                                        <p className="text-xs text-[#697180] italic">No AI requests logged yet.</p>
                                    ) : (
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-xs text-left">
                                                <thead className="bg-[#F6F7F9] text-[#697180] uppercase">
                                                    <tr>
                                                        <th className="p-2">Type</th>
                                                        <th className="p-2">Status</th>
                                                        <th className="p-2">Tokens</th>
                                                        <th className="p-2">Latency</th>
                                                        <th className="p-2">Date</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-[#E3E6EB]">
                                                    {aiLogs.slice(0, 15).map(log => (
                                                        <tr key={log.id}>
                                                            <td className="p-2 font-semibold text-[#1B1F27]">{log.request_type}</td>
                                                            <td className="p-2">{log.status}</td>
                                                            <td className="p-2 font-mono">{log.tokens_used}</td>
                                                            <td className="p-2 font-mono">{log.processing_time_ms} ms</td>
                                                            <td className="p-2 text-[#697180]">{new Date(log.created_at).toLocaleString()}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {activeTab === 'scim' && (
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
                        )}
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
