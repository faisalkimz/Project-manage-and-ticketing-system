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

const BrandingTab = ({ brandingError, brandingForm, brandingLoading, enterpriseData, handleSaveBranding, setBrandingForm, setLogoFile }) => (
    <>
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
    </>
);

export default BrandingTab;
