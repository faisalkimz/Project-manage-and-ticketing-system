import { useEffect, useRef } from 'react';
import { MessageSquare, Flag, Activity, Paperclip, X, ChevronUp, Plus, Edit2, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { usePresence, typingText } from '../../components/PresenceProvider';
import ChannelGuide from '../../components/ChannelGuide';

export function CollaborationView({ id, navigate, user, project, announcements, chatMessages, notifications, collaborateMode, setCollaborateMode, newChatText, setNewChatText, chatFile, setChatFile, setShowAnnounceModal, fetchProjectDetails, handleSendChat, handleToggleReaction }) {
    const { users, typingUsers, setTyping } = usePresence();
    const lastTypingRef = useRef(0);
    const typingActiveRef = useRef(false);

    // Project chat typing state, scoped to this project room.
    useEffect(() => {
        const projectId = Number(id);
        if (!newChatText.trim()) {
            if (typingActiveRef.current) {
                setTyping('project', projectId, false);
                typingActiveRef.current = false;
                lastTypingRef.current = 0;
            }
            return;
        }
        const now = Date.now();
        if (!typingActiveRef.current || now - lastTypingRef.current > 2500) {
            lastTypingRef.current = now;
            typingActiveRef.current = true;
            setTyping('project', projectId, true);
        }
    }, [newChatText, id, setTyping]);

    useEffect(() => () => {
        if (typingActiveRef.current) {
            typingActiveRef.current = false;
            setTyping('project', Number(id), false);
        }
    }, [id, setTyping]);

    const typingHere = typingUsers('project', Number(id)).filter(u => u.id !== user?.id);
    const viewingHere = users.filter(u => (
        u.status === 'ONLINE'
        && u.context_type === 'project'
        && String(u.context_id) === String(id)
    ));

    return (
        <>
<div className="flex-1 flex overflow-hidden bg-white">
                            {/* Collaboration Sidebar */}
                            <div className="w-64 border-r border-[#E3E6EB] flex flex-col shrink-0 bg-[#FBFBFC]">
                                <div className="p-4 border-b border-[#E3E6EB]">
                                    <h3 className="text-xs font-bold text-[#697180] uppercase tracking-widest">Project communication</h3>
                                    <p className="text-[11px] text-[#697180] mt-1">Pick the right channel for your message.</p>
                                </div>
                                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                                    <button
                                        onClick={() => setCollaborateMode('chat')}
                                        className={`w-full flex items-center gap-3 px-3 py-2 rounded text-sm font-medium transition-colors text-left ${collaborateMode === 'chat' ? 'bg-[#F0EDFB] text-[#443B8E]' : 'text-[#4B5563] hover:bg-[#EEF0F4]'}`}
                                    >
                                        <MessageSquare size={16} className="shrink-0" />
                                        <span className="flex flex-col items-start">
                                            <span>Team chat</span>
                                            <span className="text-[10px] font-normal opacity-70">Live project room</span>
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => setCollaborateMode('announcements')}
                                        className={`w-full flex items-center gap-3 px-3 py-2 rounded text-sm font-medium transition-colors text-left ${collaborateMode === 'announcements' ? 'bg-[#F0EDFB] text-[#443B8E]' : 'text-[#4B5563] hover:bg-[#EEF0F4]'}`}
                                    >
                                        <Flag size={16} className="shrink-0" />
                                        <span className="flex flex-col items-start">
                                            <span>Announcements</span>
                                            <span className="text-[10px] font-normal opacity-70">Formal updates</span>
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => setCollaborateMode('notifications')}
                                        className={`w-full flex items-center gap-3 px-3 py-2 rounded text-sm font-medium transition-colors text-left ${collaborateMode === 'notifications' ? 'bg-[#F0EDFB] text-[#443B8E]' : 'text-[#4B5563] hover:bg-[#EEF0F4]'}`}
                                    >
                                        <Activity size={16} className="shrink-0" />
                                        <span className="flex flex-col items-start">
                                            <span>Notifications</span>
                                            <span className="text-[10px] font-normal opacity-70">Your alerts</span>
                                        </span>
                                        {notifications.filter(n => !n.is_read).length > 0 && (
                                            <span className="ml-auto bg-[#C0442E] text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                                                {notifications.filter(n => !n.is_read).length}
                                            </span>
                                        )}
                                    </button>
                                </div>
                                <div className="p-2 border-t border-[#E3E6EB]">
                                    <ChannelGuide
                                        active={collaborateMode === 'announcements' ? 'announcements' : collaborateMode === 'chat' ? 'chat' : null}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => navigate('/messages')}
                                        className="w-full mt-2 text-left px-2 py-1.5 text-xs font-bold text-[#3B54D6] hover:underline"
                                    >
                                        Open direct messages →
                                    </button>
                                </div>
                            </div>

                            {/* Collaboration Main Area */}
                            <div className="flex-1 flex flex-col overflow-hidden">
                                {collaborateMode === 'chat' && (
                                    <div className="flex-1 flex flex-col overflow-hidden">
                                        <div className="p-4 border-b border-[#E3E6EB] flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <div>
                                                    <h2 className="text-[15px] font-semibold text-[#1B1F27]">Team Chat</h2>
                                                    <p className="text-[11px] text-[#697180]">Live conversation with this project. Use Announcements for formal updates.</p>
                                                </div>
                                                {viewingHere.length > 0 && (
                                                    <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                                                        {viewingHere.length} viewing this project
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex -space-x-2">
                                                {project.members_details?.slice(0, 5).map((m, i) => (
                                                    <div key={i} className="w-8 h-8 rounded-full border-2 border-white bg-[#3B54D6] text-white flex items-center justify-center text-[10px] font-bold shadow-sm" title={m.username}>
                                                        {m.username[0].toUpperCase()}
                                                    </div>
                                                ))}
                                                {project.members_details?.length > 5 && (
                                                    <div className="w-8 h-8 rounded-full border-2 border-white bg-[#EEF0F4] text-[#4B5563] flex items-center justify-center text-[10px] font-bold">
                                                        +{project.members_details.length - 5}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar" id="chat-stream">
                                            {chatMessages.map((msg, i) => {
                                                const isMe = msg.sender === user?.id;
                                                return (
                                                    <div key={i} className={`flex gap-3 group ${isMe ? 'flex-row-reverse' : ''}`}>
                                                        <div className="w-8 h-8 rounded-full bg-[#E3E6EB] flex items-center justify-center text-xs font-bold shrink-0 shadow-sm border border-white">
                                                            {msg.sender_details?.username?.[0]?.toUpperCase()}
                                                        </div>
                                                        <div className={`max-w-[70%] space-y-1 ${isMe ? 'items-end' : ''}`}>
                                                            <div className={`flex items-baseline gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                                                                <span className="text-[11px] font-bold text-[#1B1F27]">{msg.sender_details?.username}</span>
                                                                <span className="text-[10px] text-[#697180]">{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                            </div>
                                                            <div className={`p-3 rounded-lg text-sm shadow-sm ${isMe ? 'bg-[#3B54D6] text-white rounded-tr-none' : 'bg-[#F6F7F9] text-[#1B1F27] rounded-tl-none'}`}>
                                                                {msg.text && <div>{msg.text}</div>}
                                                                {msg.file && (
                                                                    <a
                                                                        href={msg.file}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className={`mt-2 flex items-center gap-1.5 text-xs underline ${isMe ? 'text-blue-100 hover:text-white' : 'text-[#3B54D6] hover:text-[#2E42B4]'}`}
                                                                    >
                                                                        <Paperclip size={12} />
                                                                        {decodeURIComponent(msg.file.split('?')[0].split('/').pop())}
                                                                    </a>
                                                                )}
                                                            </div>
                                                            {/* Reactions */}
                                                            <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                                                {['LIKE', 'CELEBRATE', 'HEART'].map(emojiType => {
                                                                    const count = msg.reactions?.filter(r => r.emoji === emojiType).length || 0;
                                                                    const hasReacted = msg.reactions?.some(r => r.emoji === emojiType && r.user === user?.id);
                                                                    if (count === 0 && !isMe) return null;
                                                                    return (
                                                                        <button
                                                                            key={emojiType}
                                                                            onClick={() => handleToggleReaction('chatmessage', msg.id, emojiType)}
                                                                            className={`px-1.5 py-0.5 rounded-full text-[10px] flex items-center gap-1 transition-all ${hasReacted ? 'bg-[#F0EDFB] border-[#443B8E] border text-[#443B8E]' : 'bg-white border-[#E3E6EB] border text-[#697180] hover:bg-[#EEF0F4] opacity-0 group-hover:opacity-100'}`}
                                                                        >
                                                                            {emojiType === 'LIKE' ? '👍' : emojiType === 'CELEBRATE' ? '🎉' : '❤️'}
                                                                            {count > 0 && <span className="font-bold">{count}</span>}
                                                                        </button>
                                                                    );
                                                                })}
                                                                <button
                                                                    onClick={() => {/* More reactions? */ }}
                                                                    className="w-5 h-5 rounded-full border border-[#E3E6EB] bg-white text-[10px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[#EEF0F4]"
                                                                >
                                                                    +
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            {chatMessages.length === 0 && (
                                                <div className="flex-1 flex flex-col items-center justify-center text-[#697180] opacity-50 space-y-4">
                                                    <MessageSquare size={48} />
                                                    <p>No messages yet. Start the conversation!</p>
                                                </div>
                                            )}
                                        </div>
                                        {typingHere.length > 0 && (
                                            <div className="px-4 py-1.5 text-xs italic text-[#697180] bg-[#FBFBFC] border-t border-[#E3E6EB]">
                                                {typingText(typingHere)}
                                            </div>
                                        )}
                                        <div className="p-4 border-t border-[#E3E6EB] bg-[#FBFBFC]">
                                            {chatFile && (
                                                <div className="mb-2 flex items-center gap-2 px-3 py-1.5 bg-[#EAEDFB] text-[#3B54D6] rounded-lg text-xs font-medium w-fit">
                                                    <Paperclip size={12} />
                                                    <span className="truncate max-w-[200px]">{chatFile.name}</span>
                                                    <button type="button" onClick={() => setChatFile(null)} className="hover:text-[#C0442E]">
                                                        <X size={12} />
                                                    </button>
                                                </div>
                                            )}
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    id="chat-file-input"
                                                    type="file"
                                                    className="hidden"
                                                    onChange={e => {
                                                        if (e.target.files?.[0]) setChatFile(e.target.files[0]);
                                                        e.target.value = '';
                                                    }}
                                                />
                                                <label
                                                    htmlFor="chat-file-input"
                                                    title="Attach file"
                                                    className="w-10 h-10 rounded-full border border-[#E3E6EB] bg-white text-[#4B5563] flex items-center justify-center hover:bg-[#EEF0F4] cursor-pointer transition-colors shrink-0"
                                                >
                                                    <Paperclip size={18} />
                                                </label>
                                                <input
                                                    type="text"
                                                    placeholder="Message the project team..."
                                                    className="flex-1 px-4 py-2 border-2 border-[#E3E6EB] rounded-full text-sm outline-none focus:border-[#3B54D6] transition-all"
                                                    value={newChatText}
                                                    onChange={e => setNewChatText(e.target.value)}
                                                    onKeyDown={e => e.key === 'Enter' && handleSendChat()}
                                                />
                                                <button
                                                    onClick={handleSendChat}
                                                    disabled={!newChatText.trim() && !chatFile}
                                                    className="w-10 h-10 rounded-full bg-[#3B54D6] text-white flex items-center justify-center hover:bg-[#2E42B4] transition-colors disabled:opacity-50 shadow-md shrink-0"
                                                >
                                                    <ChevronUp className="rotate-90" size={20} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {collaborateMode === 'announcements' && (
                                    <div className="flex-1 overflow-y-auto p-8 space-y-6">
                                        <div className="flex items-start justify-between mb-4 gap-3">
                                            <div>
                                                <h2 className="text-[20px] font-semibold text-[#1B1F27]">Announcements</h2>
                                                <p className="text-xs text-[#697180] mt-0.5">Formal project updates that stay visible. Use Team Chat for live discussion.</p>
                                            </div>
                                            <button
                                                onClick={() => setShowAnnounceModal(true)}
                                                className="px-4 py-2 bg-[#3B54D6] text-white rounded text-sm font-bold flex items-center gap-2 hover:bg-[#2E42B4] transition-colors shadow-md"
                                            >
                                                <Plus size={16} /> New Announcement
                                            </button>
                                        </div>
                                        <div className="grid gap-6">
                                            {announcements.map(ann => (
                                                <div key={ann.id} className={`bg-white border rounded-lg p-6 shadow-sm relative overflow-hidden group ${ann.is_pinned ? 'border-[#3B54D6] bg-blue-50/30' : 'border-[#E3E6EB]'}`}>
                                                    {ann.is_pinned && <div className="absolute top-0 left-0 w-1 h-full bg-[#3B54D6]" />}
                                                    <div className="flex items-start justify-between mb-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-10 h-10 rounded-full bg-[#3B54D6] text-white flex items-center justify-center font-bold">
                                                                {ann.author_details?.username?.[0]?.toUpperCase()}
                                                            </div>
                                                            <div>
                                                                <h4 className="font-bold text-[#1B1F27] flex items-center gap-2">
                                                                    {ann.title}
                                                                    {ann.is_pinned && <Flag size={12} className="text-[#3B54D6] fill-[#3B54D6]" />}
                                                                </h4>
                                                                <p className="text-xs text-[#697180]">By {ann.author_details?.username} • {new Date(ann.created_at).toLocaleDateString()}</p>
                                                            </div>
                                                        </div>
                                                        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            <button type="button" aria-label="Edit comment" className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#697180]"><Edit2 size={14} /></button>
                                                            <button type="button" aria-label="Delete comment" className="p-1.5 hover:bg-[#FBEAE7] rounded text-[#C0442E]"><Trash2 size={14} /></button>
                                                        </div>
                                                    </div>
                                                    <div className="text-sm text-[#4B5563] leading-relaxed whitespace-pre-wrap">
                                                        {ann.content}
                                                    </div>
                                                </div>
                                            ))}
                                            {announcements.length === 0 && (
                                                <div className="text-center py-20 bg-[#F6F7F9] rounded-lg border-2 border-dashed border-[#E3E6EB]">
                                                    <Flag size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                                    <p className="text-[#697180]">No announcements yet. Keep your team informed!</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {collaborateMode === 'notifications' && (
                                    <div className="flex-1 overflow-y-auto p-8 max-w-3xl mx-auto space-y-6">
                                        <div className="flex items-start justify-between mb-4 gap-3">
                                            <div>
                                                <h2 className="text-[20px] font-semibold text-[#1B1F27]">My notifications</h2>
                                                <p className="text-xs text-[#697180] mt-0.5">Your personal alerts. Team chat, announcements and task comments are separate channels.</p>
                                            </div>
                                            <button
                                                onClick={async () => {
                                                    await api.post('/collaboration/notifications/mark_all_as_read/');
                                                    fetchProjectDetails();
                                                }}
                                                className="text-sm font-bold text-[#3B54D6] hover:underline"
                                            >
                                                Mark all as read
                                            </button>
                                        </div>
                                        <div className="space-y-3">
                                            {notifications.map(n => (
                                                <div
                                                    key={n.id}
                                                    onClick={async () => {
                                                        if (!n.is_read) {
                                                            await api.post(`/collaboration/notifications/${n.id}/mark_as_read/`);
                                                            fetchProjectDetails();
                                                        }
                                                        // Navigate to target?
                                                        if (n.content_type === 'task') navigate(`/projects/${id}?task=${n.object_id}`);
                                                    }}
                                                    className={`p-4 rounded-lg border transition-all cursor-pointer hover:shadow-md flex items-start gap-4 ${n.is_read ? 'bg-white border-[#E3E6EB] opacity-75' : 'bg-blue-50 border-[#3B54D6] shadow-sm'}`}
                                                >
                                                    <div className="w-10 h-10 rounded-full bg-white border border-[#E3E6EB] flex items-center justify-center shrink-0">
                                                        <Activity size={20} className={n.is_read ? "text-[#697180]" : "text-[#3B54D6]"} />
                                                    </div>
                                                    <div className="flex-1">
                                                        <div className="flex items-start justify-between mb-1">
                                                            <p className="text-sm text-[#1B1F27]">
                                                                <span className="font-bold">{n.actor_details?.username}</span> {n.verb}
                                                            </p>
                                                            <span className="text-[10px] font-bold text-[#697180] uppercase whitespace-nowrap">{new Date(n.created_at).toLocaleDateString()}</span>
                                                        </div>
                                                        <p className="text-xs text-[#697180] leading-relaxed">{n.description}</p>
                                                    </div>
                                                    {!n.is_read && <div className="w-2 h-2 rounded-full bg-[#C0442E] mt-2" />}
                                                </div>
                                            ))}
                                            {notifications.length === 0 && (
                                                <div className="text-center py-20">
                                                    <Activity size={48} className="mx-auto text-[#E3E6EB] mb-4" />
                                                    <p className="text-[#697180]">All caught up! No new notifications.</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
        </>
    );
}

