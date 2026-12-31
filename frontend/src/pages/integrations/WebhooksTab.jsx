import { useState, useEffect } from 'react';
import {
    Github, Slack, Gitlab, Trello, ExternalLink, Webhook as WebhookIcon,
    RefreshCw, Shield, Code, AlertCircle, Trash2, PlayCircle, Copy, Info, X,
    CheckCircle2, Plus, Edit2, Eye, EyeOff, Activity, Layers, Clock, Check, Lock, MessageSquare
} from 'lucide-react';
import api from '../../services/api';
import { SkeletonList } from '../../components/Skeleton';
import { apiDocsUrl, apiUrl } from '../../services/urls';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/ConfirmModal';
import IntegrationsSync from '../../components/IntegrationsSync';
import CalendarSync from '../../components/CalendarSync';
import SlackAppSync from '../../components/SlackAppSync';
import TeamsAppSync from '../../components/TeamsAppSync';
import GoogleDriveAppSync from '../../components/GoogleDriveAppSync';
import DropboxAppSync from '../../components/DropboxAppSync';
import { EVENT_CHOICES, getEventBadge, ISSUE_SYNC_REAL, APP_TOOLS } from './constants';

const WebhooksTab = ({ activeTab, copiedUrlId, handleCopyUrl, handleDeleteWebhook, handleOpenCreateModal, handleOpenEditModal, handleOpenLogs, handleTestWebhook, handleToggleActive, loadingWebhooks, testingWebhookId, webhooks }) => (
    <>
                <div className="space-y-6">
                    {/* Top Action Bar */}
                    <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 rounded-lg bg-blue-50 text-[#3B54D6] shrink-0">
                                <WebhookIcon size={24} />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h2 className="text-[16px] font-semibold text-[#1B1F27]">Outbound Webhooks</h2>
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-green-100 text-green-700">
                                        Live Delivery Engine
                                    </span>
                                </div>
                                <p className="text-sm text-[#697180] mt-0.5">
                                    Trigger instant HTTP POST callbacks when project tasks, tickets, or sprints are created and updated.
                                </p>
                            </div>
                        </div>
                        <button
                            onClick={handleOpenCreateModal}
                            className="px-4 py-2.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold transition-all shadow-sm flex items-center gap-1.5 shrink-0"
                        >
                            <Plus size={16} /> Create Webhook
                        </button>
                    </div>

                    {/* Webhooks List */}
                    {loadingWebhooks ? (
                        <div className="bg-white p-12 rounded-lg border border-[#E3E6EB] text-center text-[#697180]">
                            <div className="p-4"><SkeletonList items={3} /></div>
                        </div>
                    ) : webhooks.length === 0 ? (
                        <div className="bg-white p-12 rounded-lg border-2 border-dashed border-[#E3E6EB] text-center">
                            <WebhookIcon size={44} className="mx-auto mb-3 text-slate-500" />
                            <h3 className="text-[15px] font-semibold text-[#1B1F27]">No active webhooks configured</h3>
                            <p className="text-sm text-[#697180] mt-1 max-w-md mx-auto">
                                Register an endpoint URL to receive real-time JSON payloads for tasks, tickets, and automated workflow triggers.
                            </p>
                            <button
                                onClick={handleOpenCreateModal}
                                className="mt-5 px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm"
                            >
                                <Plus size={16} /> Create your first webhook
                            </button>
                        </div>
                    ) : (
                        <div className="bg-white rounded-lg border border-[#E3E6EB] shadow-sm overflow-hidden">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-[#F6F7F9] border-b border-[#E3E6EB] text-xs font-bold text-[#697180] uppercase tracking-wider">
                                            <th className="py-3 px-4">Webhook & Event</th>
                                            <th className="py-3 px-4">Target URL</th>
                                            <th className="py-3 px-4">Status</th>
                                            <th className="py-3 px-4">Delivery Stats</th>
                                            <th className="py-3 px-4 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#EEF0F4] text-sm">
                                        {webhooks.map(wh => {
                                            const badge = getEventBadge(wh.event);
                                            const isTesting = testingWebhookId === wh.id;

                                            return (
                                                <tr key={wh.id} className="hover:bg-slate-50/70 transition-colors">
                                                    {/* Name & Event Badge */}
                                                    <td className="py-4 px-4 align-top">
                                                        <div className="font-bold text-[#1B1F27]">{wh.name}</div>
                                                        <div className="mt-1 flex items-center gap-2">
                                                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.color}`}>
                                                                {badge.label}
                                                            </span>
                                                            {wh.secret_token && (
                                                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-medium" title="HMAC Signature Verification Enabled">
                                                                    <Lock size={11} className="text-emerald-600" /> Signed
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* URL (Truncated) */}
                                                    <td className="py-4 px-4 align-top">
                                                        <div className="flex items-center gap-1.5">
                                                            <code className="text-xs font-mono text-[#1B1F27] bg-[#F6F7F9] px-2 py-1 rounded max-w-[220px] sm:max-w-xs md:max-w-sm truncate block" title={wh.url}>
                                                                {wh.url}
                                                            </code>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleCopyUrl(wh.url, wh.id)}
                                                                className="p-1 text-slate-500 hover:text-slate-700 transition-colors"
                                                                title="Copy endpoint URL"
                                                            >
                                                                {copiedUrlId === wh.id ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                                                            </button>
                                                        </div>
                                                        <div className="text-[11px] text-[#697180] mt-1">
                                                            Max retries: <span className="font-semibold">{wh.max_retries ?? 3}</span>
                                                        </div>
                                                    </td>

                                                    {/* Active Toggle */}
                                                    <td className="py-4 px-4 align-top">
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                role="switch"
                                                                aria-checked={wh.is_active}
                                                                onClick={() => handleToggleActive(wh)}
                                                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                                                    wh.is_active ? 'bg-emerald-600' : 'bg-slate-300'
                                                                }`}
                                                                title={wh.is_active ? 'Pause delivery' : 'Resume delivery'}
                                                            >
                                                                <span
                                                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                                                        wh.is_active ? 'translate-x-4' : 'translate-x-0'
                                                                    }`}
                                                                />
                                                            </button>
                                                            <span className={`text-xs font-bold ${wh.is_active ? 'text-emerald-700' : 'text-slate-500'}`}>
                                                                {wh.is_active ? 'Active' : 'Paused'}
                                                            </span>
                                                        </div>
                                                    </td>

                                                    {/* Delivery Stats */}
                                                    <td className="py-4 px-4 align-top">
                                                        <div className="flex items-center gap-2">
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200" title="Successful deliveries">
                                                                <CheckCircle2 size={12} /> {wh.success_count || 0}
                                                            </span>
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200" title="Failed deliveries">
                                                                <AlertCircle size={12} /> {wh.failure_count || 0}
                                                            </span>
                                                        </div>
                                                        <div className="text-[11px] text-[#697180] mt-1 flex items-center gap-1">
                                                            <Clock size={11} />
                                                            {wh.last_triggered ? (
                                                                <span>Fired {new Date(wh.last_triggered).toLocaleDateString()}</span>
                                                            ) : (
                                                                <span>Never fired</span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* Actions */}
                                                    <td className="py-4 px-4 align-top text-right">
                                                        <div className="flex items-center justify-end gap-1.5">
                                                            <button
                                                                onClick={() => handleTestWebhook(wh.id)}
                                                                disabled={isTesting}
                                                                className="px-2.5 py-1 text-xs font-bold text-slate-700 bg-[#F6F7F9] hover:bg-[#EEF0F4] rounded-md flex items-center gap-1 transition-colors"
                                                                title="Send test payload"
                                                            >
                                                                {isTesting ? (
                                                                    <RefreshCw size={13} className="animate-spin text-[#3B54D6]" />
                                                                ) : (
                                                                    <PlayCircle size={13} className="text-emerald-600" />
                                                                )}
                                                                <span>Test</span>
                                                            </button>

                                                            <button
                                                                onClick={() => handleOpenLogs(wh)}
                                                                className="px-2.5 py-1 text-xs font-bold text-slate-700 bg-[#F6F7F9] hover:bg-[#EEF0F4] rounded-md flex items-center gap-1 transition-colors"
                                                                title="View delivery logs"
                                                            >
                                                                <Activity size={13} className="text-[#3B54D6]" />
                                                                <span>Logs</span>
                                                            </button>

                                                            <button
                                                                onClick={() => handleOpenEditModal(wh)}
                                                                className="p-1.5 text-slate-600 hover:text-[#3B54D6] hover:bg-[#EEF0F4] rounded-md transition-colors"
                                                                title="Edit webhook configuration"
                                                            >
                                                                <Edit2 size={14} />
                                                            </button>

                                                            <button
                                                                onClick={() => handleDeleteWebhook(wh)}
                                                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                                                                title="Delete webhook"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
    </>
);

export default WebhooksTab;
