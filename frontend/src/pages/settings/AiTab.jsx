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

const AiTab = ({ aiLogs, aiTemplates, handleCreateAiTemplate, handleDeleteAiTemplate, newAiTemplate, setNewAiTemplate }) => (
    <>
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
    </>
);

export default AiTab;
