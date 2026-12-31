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

const ApiTab = ({ activeTab, apiTokens, createdToken, creatingToken, handleCopyToken, handleCreateToken, handleDeleteToken, loadingApiTokens, newTokenName, setNewTokenName }) => (
    <>
                <div className="space-y-8">
                    {/* Developer API Card */}
                    <div className="p-6 bg-[#EAEDFB] rounded-lg border border-[#C5CFF5]">
                        <div className="flex flex-col lg:flex-row items-start justify-between gap-6">
                            <div>
                                <h3 className="font-bold text-[#2E42B4] flex items-center gap-2 text-lg">
                                    <Code size={22} /> Developer API & OpenAPI Documentation
                                </h3>
                                <p className="text-[#1B1F27] mt-2 text-sm leading-relaxed max-w-2xl">
                                    Build integrations with the REST API. Interactive Swagger and ReDoc documentation are generated from the live API.
                                    Requests use the Bearer JWT of the signed-in user, or a personal API key in the X-API-Key header.
                                </p>
                                <div className="mt-3 flex items-center gap-4 text-xs text-slate-700 font-mono">
                                    <span className="flex items-center gap-1 font-bold">
                                        <Shield size={14} className="text-emerald-700" /> Auth: Bearer JWT or API key
                                    </span>
                                    <span>Base: {apiUrl('')}</span>
                                </div>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-3">
                                <a
                                    href={apiDocsUrl('docs')}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-4 py-2.5 bg-[#3B54D6] text-white rounded-lg font-bold text-sm hover:bg-[#4A62E0] flex items-center gap-2 shadow-sm"
                                >
                                    Open Swagger UI <ExternalLink size={16} />
                                </a>
                                <a
                                    href={apiDocsUrl('redoc')}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-4 py-2.5 bg-white text-[#3B54D6] border border-[#3B54D6] rounded-lg font-bold text-sm hover:bg-blue-50 flex items-center gap-2 shadow-sm"
                                >
                                    ReDoc Spec <ExternalLink size={16} />
                                </a>
                            </div>
                        </div>
                    </div>

                    {/* Personal API Keys Card */}
                    <div className="p-6 bg-white rounded-lg border border-[#E3E6EB]">
                        <h3 className="font-bold text-[#1B1F27] text-lg">Personal API Keys</h3>
                        <p className="text-sm text-[#697180] mt-1">
                            A key acts as your account and follows your company and project permissions.
                            Send it in the <code className="font-mono">X-API-Key</code> header.
                        </p>
                        <form onSubmit={handleCreateToken} className="mt-4 flex flex-col sm:flex-row gap-3">
                            <input
                                type="text"
                                value={newTokenName}
                                onChange={e => setNewTokenName(e.target.value)}
                                placeholder="Key name, for example: CI script"
                                maxLength={100}
                                className="flex-1 px-3 py-2 border border-[#E3E6EB] rounded-lg text-sm focus:border-[#3B54D6] outline-none"
                            />
                            <button
                                type="submit"
                                disabled={creatingToken || !newTokenName.trim()}
                                className="px-4 py-2 bg-[#3B54D6] hover:bg-[#4A62E0] text-white rounded-lg text-sm font-bold disabled:opacity-50"
                            >
                                {creatingToken ? 'Creating...' : 'Create key'}
                            </button>
                        </form>
                        {createdToken && (
                            <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-lg">
                                <p className="text-xs font-bold text-amber-800">
                                    Copy this key now. It is shown only once.
                                </p>
                                <div className="mt-2 flex items-center gap-2">
                                    <code className="flex-1 break-all text-xs font-mono text-[#1B1F27] bg-white px-3 py-2 rounded border border-amber-200">
                                        {createdToken}
                                    </code>
                                    <button
                                        type="button"
                                        onClick={() => handleCopyToken(createdToken)}
                                        className="px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs font-bold text-amber-800 flex items-center gap-1"
                                    >
                                        <Copy size={14} /> Copy
                                    </button>
                                </div>
                            </div>
                        )}
                        <div className="mt-5">
                            {loadingApiTokens ? (
                                <p className="text-xs text-[#697180]">Loading keys...</p>
                            ) : apiTokens.length === 0 ? (
                                <p className="text-xs text-[#697180]">You have no API keys.</p>
                            ) : (
                                <div className="divide-y divide-[#E3E6EB] border border-[#E3E6EB] rounded-lg">
                                    {apiTokens.map(token => (
                                        <div key={token.id} className="p-3 flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-[#1B1F27] truncate">{token.name}</p>
                                                <p className="text-xs text-[#697180] font-mono">
                                                    {token.prefix}... | Created {new Date(token.created_at).toLocaleDateString()}
                                                    {token.last_used_at ? ` | Last used ${new Date(token.last_used_at).toLocaleDateString()}` : ' | Never used'}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteToken(token)}
                                                className="px-3 py-1.5 text-xs font-bold text-rose-600 border border-rose-200 rounded-lg hover:bg-rose-50 flex items-center gap-1"
                                            >
                                                <Trash2 size={14} /> Revoke
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
    </>
);

export default ApiTab;
