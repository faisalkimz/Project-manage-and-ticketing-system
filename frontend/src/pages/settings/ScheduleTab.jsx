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

const ScheduleTab = ({ handleAddHoliday, handleDeleteHoliday, handleSaveSchedule, holidays, newHoliday, scheduleForm, scheduleLoading, setNewHoliday, setScheduleForm }) => (
    <>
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
    </>
);

export default ScheduleTab;
