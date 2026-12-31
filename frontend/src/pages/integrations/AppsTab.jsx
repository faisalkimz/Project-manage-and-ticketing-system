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

const AppsTab = ({ activeTab, connectedApps, handleDisconnectApp, openRealTool, sendingSlack, sendingSlackApp, sendingTeams, setConnectAppModal, setConnectToken, setSendingSlack, setSendingSlackApp, setSendingTeams, setSlackAppChannel, setSlackMessage, setSlackWebhookUrl, setTeamsMessage, setTeamsWebhookUrl, showToast, slackAppChannel, slackMessage, slackWebhookUrl, teamsMessage, teamsWebhookUrl, webhooks }) => (
    <>
                <div className="space-y-6">
                    <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 text-blue-900 flex items-start gap-3">
                        <Info size={20} className="text-[#3B54D6] shrink-0 mt-0.5" />
                        <div>
                            <h3 className="font-bold text-sm">App cards save a token only</h3>
                            <p className="text-xs text-blue-800 mt-1 leading-relaxed">
                                GitHub, GitLab, Slack and Jira cards below store an access token on your account. They do not start a sync, import or message send.
                                Real issue sync and Jira CSV import are in Code Sync & Import. Real Slack and Teams messages use the incoming webhooks below.
                                Tokens are stored on the server and are not returned by the API.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {APP_TOOLS.map(tool => {
                            const connection = connectedApps.find(c => c.provider?.toLowerCase() === tool.id.toLowerCase());
                            const isConnected = Boolean(connection);

                            return (
                                <div key={tool.id} className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm flex flex-col justify-between">
                                    <div className="flex gap-4">
                                        <div className="w-12 h-12 bg-[#F6F7F9] rounded-lg flex items-center justify-center text-[#1B1F27] shrink-0">
                                            {tool.icon}
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex items-center gap-2">
                                                <h3 className="font-bold text-[#1B1F27] text-lg">{tool.name}</h3>
                                                {isConnected ? (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                                        <CheckCircle2 size={11} /> Token saved
                                                    </span>
                                                ) : (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                                        No token saved
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-sm text-[#697180] mt-1.5 leading-relaxed">{tool.desc}</p>
                                            <p className="text-xs text-[#4B5563] mt-2 leading-relaxed">
                                                <span className="font-semibold text-[#1B1F27]">{tool.realLabel}:</span> {tool.real}
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => openRealTool(tool)}
                                                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#3B54D6] hover:underline"
                                            >
                                                {tool.tab ? 'Open Code Sync & Import' : 'Go to Slack webhook'} <ExternalLink size={12} />
                                            </button>
                                            {isConnected && connection.created_at && (
                                                <p className="text-[11px] text-[#697180] mt-2 flex items-center gap-1">
                                                    <Clock size={12} /> Token saved on {new Date(connection.created_at).toLocaleDateString()}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="mt-5 pt-4 border-t border-[#E3E6EB] flex items-center justify-between">
                                        <a
                                            href={tool.docUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-xs text-[#3B54D6] hover:underline flex items-center gap-1 font-semibold"
                                        >
                                            Documentation <ExternalLink size={12} />
                                        </a>

                                        {isConnected ? (
                                            <button
                                                onClick={() => handleDisconnectApp(tool)}
                                                className="px-3.5 py-1.5 bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                                            >
                                                <Trash2 size={13} /> Remove token
                                            </button>
                                        ) : (
                                            <button
                                                onClick={() => { setConnectAppModal(tool); setConnectToken(''); }}
                                                className="px-3.5 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                                            >
                                                <Plus size={13} /> Save token
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Slack Notification Delivery Dispatcher */}
                    <div id="slack-webhook" className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center shrink-0">
                                <Slack size={20} />
                            </div>
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-bold text-[#1B1F27] text-sm">Slack Outbound Notification Delivery</h3>
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                        Working — sends real messages
                                    </span>
                                </div>
                                <p className="text-xs text-[#697180] mt-0.5">
                                    Send live messages to a Slack channel with an Incoming Webhook URL. This is one real Slack path; a saved app token can also send messages.
                                </p>
                            </div>
                        </div>
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                setSendingSlack(true);
                                try {
                                    await api.post('/automation/webhooks/send-slack/', {
                                        webhook_url: slackWebhookUrl,
                                        message: slackMessage,
                                    });
                                    showToast('Slack notification delivered!', 'success');
                                } catch (err) {
                                    showToast(err.response?.data?.error || 'Failed to deliver Slack notification', 'error');
                                } finally {
                                    setSendingSlack(false);
                                }
                            }}
                            className="grid grid-cols-1 md:grid-cols-3 gap-3"
                        >
                            <input
                                type="url"
                                placeholder="https://hooks.slack.com/services/..."
                                value={slackWebhookUrl}
                                onChange={e => setSlackWebhookUrl(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <input
                                type="text"
                                placeholder="Notification message..."
                                value={slackMessage}
                                onChange={e => setSlackMessage(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <button
                                type="submit"
                                disabled={sendingSlack}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                            >
                                {sendingSlack ? 'Sending...' : 'Send Slack Notification'}
                            </button>
                        </form>
                    </div>

                    {/* Slack app token delivery (saved OAuth/bot token) */}
                    <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center shrink-0">
                                <Slack size={20} />
                            </div>
                            <div>
                                <h3 className="font-bold text-[#1B1F27] text-sm">Slack App Message Delivery</h3>
                                <p className="text-xs text-[#697180] mt-0.5">
                                    Send a message through a saved Slack app token. Connect a Slack token in App Tokens first.
                                </p>
                            </div>
                        </div>
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                setSendingSlackApp(true);
                                try {
                                    await api.post('/automation/webhooks/send-slack/', {
                                        channel: slackAppChannel,
                                        message: slackMessage,
                                    });
                                    showToast('Slack app message delivered!', 'success');
                                } catch (err) {
                                    showToast(err.response?.data?.error || 'Failed to deliver Slack app message', 'error');
                                } finally {
                                    setSendingSlackApp(false);
                                }
                            }}
                            className="grid grid-cols-1 md:grid-cols-3 gap-3"
                        >
                            <input
                                type="text"
                                placeholder="Channel ID (e.g. C123456)"
                                value={slackAppChannel}
                                onChange={e => setSlackAppChannel(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <input
                                type="text"
                                placeholder="Notification message..."
                                value={slackMessage}
                                onChange={e => setSlackMessage(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <button
                                type="submit"
                                disabled={sendingSlackApp}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                            >
                                {sendingSlackApp ? 'Sending...' : 'Send via Slack App'}
                            </button>
                        </form>
                    </div>

                    <SlackAppSync />

                    <TeamsAppSync />

                    <GoogleDriveAppSync />

                    <DropboxAppSync />

                    {/* Microsoft Teams notification delivery */}
                    <div className="bg-white p-6 rounded-lg border border-[#E3E6EB] shadow-sm space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-[#EEF0F4] text-[#3B54D6] rounded-lg flex items-center justify-center shrink-0">
                                <MessageSquare size={20} />
                            </div>
                            <div>
                                <h3 className="font-bold text-[#1B1F27] text-sm">Microsoft Teams Notification Delivery</h3>
                                <p className="text-xs text-[#697180] mt-0.5">
                                    Send a message to a Teams channel with an Incoming Webhook URL.
                                </p>
                            </div>
                        </div>
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                setSendingTeams(true);
                                try {
                                    await api.post('/automation/webhooks/send-teams/', {
                                        webhook_url: teamsWebhookUrl,
                                        message: teamsMessage,
                                    });
                                    showToast('Teams notification delivered!', 'success');
                                } catch (err) {
                                    showToast(err.response?.data?.error || 'Failed to deliver Teams notification', 'error');
                                } finally {
                                    setSendingTeams(false);
                                }
                            }}
                            className="grid grid-cols-1 md:grid-cols-3 gap-3"
                        >
                            <input
                                type="url"
                                placeholder="https://...webhook.office.com/..."
                                value={teamsWebhookUrl}
                                onChange={e => setTeamsWebhookUrl(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <input
                                type="text"
                                placeholder="Notification message..."
                                value={teamsMessage}
                                onChange={e => setTeamsMessage(e.target.value)}
                                className="px-3 py-2 border border-[#E3E6EB] rounded-lg text-xs focus:border-[#3B54D6] outline-none"
                                required
                            />
                            <button
                                type="submit"
                                disabled={sendingTeams}
                                className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold disabled:opacity-50"
                            >
                                {sendingTeams ? 'Sending...' : 'Send Teams Notification'}
                            </button>
                        </form>
                    </div>
                </div>
    </>
);

export default AppsTab;
