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

const IntegrationsModals = ({ connectAppModal, connectToken, connectingApp, editingWebhookId, handleConnectApp, handleSubmitWebhook, handleTestWebhook, loadingLogs, selectedWebhookForLogs, setConnectAppModal, setConnectToken, setSelectedWebhookForLogs, setShowSecret, setShowWebhookModal, setWebhookForm, showSecret, showWebhookModal, submittingWebhook, testingWebhookId, webhookForm, webhookLogs }) => (
    <>

            {/* MODAL: CREATE / EDIT WEBHOOK */}
            {showWebhookModal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
                        <div className="flex items-center justify-between pb-3 border-b border-[#E3E6EB] mb-4">
                            <div className="flex items-center gap-2">
                                <div className="p-2 bg-blue-50 text-[#3B54D6] rounded-lg">
                                    <WebhookIcon size={18} />
                                </div>
                                <div>
                                    <h3 className="text-[15px] font-semibold text-[#1B1F27]">
                                        {editingWebhookId ? 'Edit Webhook' : 'Create Webhook'}
                                    </h3>
                                    <p className="text-xs text-[#697180]">Configure target endpoint and event subscription</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowWebhookModal(false)}
                                className="p-1.5 hover:bg-[#EEF0F4] rounded-lg transition-colors text-slate-500 hover:text-slate-700"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmitWebhook} className="space-y-4">
                            {/* Name */}
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                    Webhook Name <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. CI/CD Deploy Trigger"
                                    value={webhookForm.name}
                                    onChange={e => setWebhookForm({ ...webhookForm, name: e.target.value })}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] focus:ring-1 focus:ring-[#3B54D6]"
                                />
                            </div>

                            {/* URL */}
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                    Target Endpoint URL <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="url"
                                    required
                                    placeholder="https://example.com/api/webhook"
                                    value={webhookForm.url}
                                    onChange={e => setWebhookForm({ ...webhookForm, url: e.target.value })}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] focus:ring-1 focus:ring-[#3B54D6] font-mono text-xs"
                                />
                            </div>

                            {/* Event Select Dropdown (all 8 event choices) */}
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                    Trigger Event <span className="text-rose-500">*</span>
                                </label>
                                <select
                                    value={webhookForm.event}
                                    onChange={e => setWebhookForm({ ...webhookForm, event: e.target.value })}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] bg-white font-medium text-[#1B1F27]"
                                >
                                    {EVENT_CHOICES.map(c => (
                                        <option key={c.value} value={c.value}>
                                            {c.label} ({c.value})
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Secret Token */}
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                    Secret Token <span className="text-slate-500 font-normal lowercase">(optional)</span>
                                </label>
                                <div className="relative">
                                    <input
                                        type={showSecret ? 'text' : 'password'}
                                        placeholder="Secret for payload signature / token validation"
                                        value={webhookForm.secret_token}
                                        onChange={e => setWebhookForm({ ...webhookForm, secret_token: e.target.value })}
                                        className="w-full pl-3 pr-10 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6] font-mono text-xs"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowSecret(!showSecret)}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-600 p-1"
                                    >
                                        {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                                    </button>
                                </div>
                                <p className="text-[11px] text-[#697180] mt-1">
                                    Delivered via headers for HMAC-SHA256 signature verification.
                                </p>
                            </div>

                            {/* Max Retries & Is Active */}
                            <div className="grid grid-cols-2 gap-4 pt-1">
                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-1">
                                        Max Retries
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        max="10"
                                        value={webhookForm.max_retries}
                                        onChange={e => setWebhookForm({ ...webhookForm, max_retries: parseInt(e.target.value) || 0 })}
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6]"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-[#697180] uppercase tracking-wider mb-2">
                                        Active Status
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer mt-1">
                                        <input
                                            type="checkbox"
                                            checked={webhookForm.is_active}
                                            onChange={e => setWebhookForm({ ...webhookForm, is_active: e.target.checked })}
                                            className="w-4 h-4 text-[#3B54D6] rounded border-[#E3E6EB] focus:ring-[#3B54D6]"
                                        />
                                        <span className="text-sm font-medium text-[#1B1F27]">
                                            {webhookForm.is_active ? 'Active (Live)' : 'Paused'}
                                        </span>
                                    </label>
                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="flex justify-end gap-2 pt-4 border-t border-[#E3E6EB] mt-4">
                                <button
                                    type="button"
                                    onClick={() => setShowWebhookModal(false)}
                                    className="px-4 py-2 border border-[#E3E6EB] rounded-lg text-sm font-bold text-[#4B5563] hover:bg-[#F6F7F9] transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={submittingWebhook}
                                    className="px-5 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-bold transition-all shadow-sm flex items-center gap-1.5"
                                >
                                    {submittingWebhook && <RefreshCw size={14} className="animate-spin" />}
                                    <span>{editingWebhookId ? 'Update Webhook' : 'Save Webhook'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: WEBHOOK LOGS */}
            {selectedWebhookForLogs && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="flex items-center justify-between p-5 border-b border-[#E3E6EB]">
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="text-[15px] font-semibold text-[#1B1F27] truncate">
                                        Delivery Logs: {selectedWebhookForLogs.name}
                                    </h3>
                                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                        {selectedWebhookForLogs.event}
                                    </span>
                                </div>
                                <p className="text-xs text-[#697180] mt-0.5 truncate font-mono">
                                    {selectedWebhookForLogs.url}
                                </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 ml-3">
                                <button
                                    onClick={() => handleTestWebhook(selectedWebhookForLogs.id)}
                                    disabled={testingWebhookId === selectedWebhookForLogs.id}
                                    className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold transition-all shadow-sm flex items-center gap-1"
                                >
                                    {testingWebhookId === selectedWebhookForLogs.id ? (
                                        <RefreshCw size={13} className="animate-spin" />
                                    ) : (
                                        <PlayCircle size={13} />
                                    )}
                                    <span>Test Again</span>
                                </button>

                                <button
                                    onClick={() => setSelectedWebhookForLogs(null)}
                                    className="p-1.5 hover:bg-[#EEF0F4] rounded-lg transition-colors text-slate-500 hover:text-slate-700"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Logs Content List */}
                        <div className="p-5 overflow-y-auto space-y-3 flex-1">
                            {loadingLogs ? (
                                <div className="py-12 text-center text-[#697180]">
                                    <div className="p-4"><SkeletonList items={3} /></div>
                                </div>
                            ) : webhookLogs.length === 0 ? (
                                <div className="py-12 text-center border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                    <Activity size={36} className="mx-auto mb-2 text-slate-300" />
                                    <p className="font-bold text-[#1B1F27]">No delivery attempts recorded yet</p>
                                    <p className="text-xs text-[#697180] mt-1 max-w-sm mx-auto">
                                        Click "Test Again" above to dispatch a test payload to this webhook endpoint.
                                    </p>
                                </div>
                            ) : (
                                webhookLogs.map((log, index) => {
                                    const isSuccess = log.status === 'SUCCESS';
                                    const isRetry = log.status === 'RETRY';

                                    return (
                                        <div
                                            key={log.id || index}
                                            className="p-4 rounded-lg border border-[#E3E6EB] bg-white hover:border-slate-300 transition-all space-y-2.5 shadow-sm"
                                        >
                                            <div className="flex items-center justify-between flex-wrap gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span
                                                        className={`px-2.5 py-0.5 rounded text-xs font-bold flex items-center gap-1 border ${
                                                            isSuccess
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : isRetry
                                                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                                : 'bg-rose-50 text-rose-700 border-rose-200'
                                                        }`}
                                                    >
                                                        {isSuccess ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                                                        {log.status}
                                                    </span>

                                                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#F6F7F9] text-[#1B1F27] font-bold border border-[#E3E6EB]">
                                                        {log.status_code ? `HTTP ${log.status_code}` : 'No Status Code'}
                                                    </span>

                                                    <span className="text-xs text-[#697180]">
                                                        Attempt #{log.attempt_number || 1}
                                                    </span>
                                                </div>

                                                <div className="text-xs text-[#697180] flex items-center gap-1">
                                                    <Clock size={12} />
                                                    {log.created_at ? new Date(log.created_at).toLocaleString() : 'Recent'}
                                                </div>
                                            </div>

                                            {/* Truncated Response Box */}
                                            <div className="bg-[#F6F7F9] rounded-lg p-3 font-mono text-xs text-[#1B1F27] border border-[#E3E6EB]">
                                                <div className="text-[10px] uppercase font-bold text-[#697180] mb-1">Response Body</div>
                                                <pre className="whitespace-pre-wrap break-all max-h-28 overflow-y-auto font-mono text-[11px] leading-relaxed">
                                                    {log.response_body || log.error_message || '(Empty response body)'}
                                                </pre>
                                            </div>

                                            {/* Collapsible Request Payload */}
                                            {log.request_payload && (
                                                <details className="text-xs text-slate-600">
                                                    <summary className="cursor-pointer text-[11px] font-bold text-[#3B54D6] hover:underline select-none">
                                                        Inspect Request Payload
                                                    </summary>
                                                    <pre className="mt-1.5 p-2.5 bg-slate-900 text-slate-100 rounded-lg font-mono text-[11px] overflow-x-auto max-h-36">
                                                        {JSON.stringify(log.request_payload, null, 2)}
                                                    </pre>
                                                </details>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Footer */}
                        <div className="p-4 border-t border-[#E3E6EB] flex justify-between items-center text-xs text-[#697180] bg-[#F6F7F9] rounded-b-xl">
                            <span>Showing up to 20 most recent deliveries</span>
                            <button
                                onClick={() => setSelectedWebhookForLogs(null)}
                                className="px-4 py-1.5 bg-white border border-[#E3E6EB] rounded-lg text-xs font-bold text-[#4B5563] hover:bg-slate-50 transition-colors"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Connect App Modal */}
            {connectAppModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setConnectAppModal(null)}>
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in border border-[#E3E6EB]" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between bg-[#FBFBFC]">
                            <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-lg bg-[#F6F7F9] flex items-center justify-center">{connectAppModal.icon}</div>
                                <div>
                                    <h3 className="font-bold text-[#1B1F27] text-sm">Save {connectAppModal.name} token</h3>
                                    <p className="text-[11px] text-[#697180]">Token storage only — no sync starts</p>
                                </div>
                            </div>
                            <button onClick={() => setConnectAppModal(null)} className="p-1 hover:bg-[#EEF0F4] rounded text-[#697180]">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={handleConnectApp} className="p-6 space-y-4">
                            <p className="text-xs text-[#697180] leading-relaxed">
                                This saves a personal access token for <strong>{connectAppModal.name}</strong> on your account. It does not start a sync, import or message send. The token is stored on the server and hidden from API responses.
                            </p>
                            <p className="text-xs text-[#4B5563] leading-relaxed">
                                <strong>{connectAppModal.realLabel}:</strong> {connectAppModal.real}
                            </p>
                            <div>
                                <label className="block text-xs font-bold text-[#697180] uppercase mb-1">
                                    Access Token / API Key <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="password"
                                    required
                                    autoFocus
                                    value={connectToken}
                                    onChange={e => setConnectToken(e.target.value)}
                                    placeholder={`Enter token for ${connectAppModal.name}...`}
                                    className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none font-mono text-xs"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setConnectAppModal(null)}
                                    className="px-4 py-2 border border-[#E3E6EB] text-[#4B5563] rounded text-xs font-bold hover:bg-[#F6F7F9]"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={connectingApp || !connectToken.trim()}
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-xs font-bold transition disabled:opacity-50"
                                >
                                    {connectingApp ? 'Saving...' : 'Save token'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
    </>
);

export default IntegrationsModals;
