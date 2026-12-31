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

const ProfileTab = ({ fileInputRef, handleAvatarChange, handleAvatarClick, handleRemoveAvatar, handleSaveProfile, loading, profileData, setProfileData, user }) => (
    <>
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
    </>
);

export default ProfileTab;
