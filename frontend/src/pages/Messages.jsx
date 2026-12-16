import { useState, useEffect, useRef } from 'react';
import { Send, Users, Hash, MessageSquare } from 'lucide-react';
import api from '../services/api';
import useAuthStore from '../store/authStore';
import { usePresence, typingText } from '../components/PresenceProvider';

const Messages = () => {
    const { user } = useAuthStore();
    const { presenceById, typingUsers, setTyping } = usePresence();
    const [mode, setMode] = useState('workspace'); // 'workspace' | 'dm'
    const [users, setUsers] = useState([]);
    const [selectedPeer, setSelectedPeer] = useState(null);
    const [messages, setMessages] = useState([]);
    const [text, setText] = useState('');
    const bottomRef = useRef(null);
    const lastTypingRef = useRef(0);
    const typingContextRef = useRef(null);

    useEffect(() => {
        // Only fetch users you've actually messaged
        api.get('/collaboration/dms/')
            .then(res => {
                const dms = Array.isArray(res.data) ? res.data : (res.data?.results || []);
                // Extract unique users from conversations
                const peerIds = new Set();
                const peerMap = new Map();
                
                dms.forEach(dm => {
                    const peerId = dm.sender.id === user?.id ? dm.recipient.id : dm.sender.id;
                    const peerData = dm.sender.id === user?.id ? dm.recipient : dm.sender;
                    
                    if (peerId !== user?.id && !peerIds.has(peerId)) {
                        peerIds.add(peerId);
                        peerMap.set(peerId, peerData);
                    }
                });
                
                setUsers(Array.from(peerMap.values()));
            })
            .catch(() => setUsers([]));
    }, [user]);

    const fetchMessages = async () => {
        try {
            if (mode === 'workspace') {
                const res = await api.get('/collaboration/chat/', {
                    params: { content_type: 'team', object_id: 1 }
                });
                setMessages(Array.isArray(res.data) ? res.data : []);
            } else if (selectedPeer) {
                const res = await api.get('/collaboration/dms/', {
                    params: { peer_id: selectedPeer.id }
                });
                setMessages(Array.isArray(res.data) ? res.data : []);
            }
        } catch (err) {
            console.error(err);
        }
    };

    useEffect(() => {
        fetchMessages();
        const interval = setInterval(fetchMessages, 8000);
        return () => clearInterval(interval);
    }, [mode, selectedPeer]);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    // Tell the workspace when this user is typing in the open chat room.
    useEffect(() => {
        const ctx = mode === 'workspace'
            ? { type: 'team', id: 1 }
            : (selectedPeer ? { type: 'dm', id: selectedPeer.id } : null);
        const prev = typingContextRef.current;
        if (prev && (!ctx || prev.type !== ctx.type || prev.id !== ctx.id)) {
            setTyping(prev.type, prev.id, false);
            typingContextRef.current = null;
            lastTypingRef.current = 0;
        }
        if (!ctx) return;
        if (!text.trim()) {
            if (typingContextRef.current) {
                setTyping(ctx.type, ctx.id, false);
                typingContextRef.current = null;
            }
            lastTypingRef.current = 0;
            return;
        }
        const now = Date.now();
        if (!typingContextRef.current || now - lastTypingRef.current > 2500) {
            lastTypingRef.current = now;
            typingContextRef.current = ctx;
            setTyping(ctx.type, ctx.id, true);
        }
    }, [text, mode, selectedPeer, setTyping]);

    useEffect(() => () => {
        const ctx = typingContextRef.current;
        if (ctx) {
            typingContextRef.current = null;
            setTyping(ctx.type, ctx.id, false);
        }
    }, [setTyping]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        try {
            if (mode === 'workspace') {
                await api.post('/collaboration/chat/', {
                    content_type: 'team',
                    object_id: 1,
                    text: text.trim(),
                });
            } else if (selectedPeer) {
                await api.post('/collaboration/dms/', {
                    recipient: selectedPeer.id,
                    text: text.trim(),
                });
            }
            setText('');
            fetchMessages();
        } catch (err) {
            console.error(err);
        }
    };

    const activeContext = mode === 'workspace'
        ? { type: 'team', id: 1 }
        : (selectedPeer ? { type: 'dm', id: selectedPeer.id } : null);
    const typingHere = activeContext
        ? typingUsers(activeContext.type, activeContext.id).filter(u => u.id !== user?.id)
        : [];

    return (
        <div className="h-[calc(100vh-2rem)] m-4 bg-white border border-[#E3E6EB] rounded-lg flex overflow-hidden font-sans text-[#1B1F27]">
            {/* Left Sidebar */}
            <div className="w-64 border-r border-[#E3E6EB] bg-[#F6F7F9] flex flex-col">
                <div className="p-4 border-b border-[#E3E6EB]">
                    <h2 className="font-bold text-sm uppercase tracking-wider text-[#697180]">Channels & DMs</h2>
                </div>
                <div className="p-2 space-y-1">
                    <button
                        onClick={() => { setMode('workspace'); setSelectedPeer(null); }}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded text-sm font-medium ${mode === 'workspace' ? 'bg-[#3B54D6] text-white' : 'hover:bg-[#EEF0F4] text-[#1B1F27]'}`}
                    >
                        <Hash size={15} /> # general-workspace
                    </button>
                </div>
                <div className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase text-[#697180] flex items-center gap-1">
                    <Users size={12} /> Direct Messages
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                    {users.map(u => (
                        <button
                            key={u.id}
                            onClick={() => { setMode('dm'); setSelectedPeer(u); }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded text-sm ${mode === 'dm' && selectedPeer?.id === u.id ? 'bg-[#3B54D6] text-white font-semibold' : 'hover:bg-[#EEF0F4] text-[#1B1F27]'}`}
                        >
                            <div className="relative w-6 h-6 rounded-full bg-indigo-500 text-white text-xs flex items-center justify-center font-bold shrink-0">
                                {u.username?.[0]?.toUpperCase()}
                                <span
                                    className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-white ${presenceById[String(u.id)]?.status === 'ONLINE' ? 'bg-emerald-500' : 'bg-gray-300'}`}
                                    title={presenceById[String(u.id)]?.status === 'ONLINE' ? 'Online' : 'Offline'}
                                />
                            </div>
                            <span className="truncate">{u.username}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* Chat Panel */}
            <div className="flex-1 flex flex-col">
                <div className="px-6 py-4 border-b border-[#E3E6EB] flex items-center gap-2">
                    <MessageSquare size={18} className="text-[#3B54D6]" />
                    <h3 className="font-bold text-base">
                        {mode === 'workspace' ? '# general-workspace (Org Chat)' : (selectedPeer ? `Direct Message with ${selectedPeer.username}` : 'Select a teammate')}
                    </h3>
                </div>

                {typingHere.length > 0 && (
                    <div className="px-6 py-1.5 text-xs italic text-[#697180] border-b border-[#E3E6EB] bg-[#FBFBFC]">
                        {typingText(typingHere)}
                    </div>
                )}

                <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-[#FBFBFC]">
                    {messages.length === 0 ? (
                        <p className="text-center text-sm text-[#697180] py-12">No messages yet. Start the conversation!</p>
                    ) : (
                        messages.map(m => {
                            const isMe = m.sender === user?.id || m.sender_details?.id === user?.id;
                            return (
                                <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                                    <span className="text-[11px] text-[#697180] mb-0.5">
                                        {m.sender_details?.username || 'User'} • {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                    <div className={`px-3.5 py-2 rounded-lg text-sm max-w-md ${isMe ? 'bg-[#3B54D6] text-white' : 'bg-white border border-[#E3E6EB] text-[#1B1F27]'}`}>
                                        {m.text}
                                    </div>
                                </div>
                            );
                        })
                    )}
                    <div ref={bottomRef} />
                </div>

                <form onSubmit={handleSend} className="p-4 border-t border-[#E3E6EB] bg-white flex gap-2">
                    <input
                        type="text"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder={mode === 'workspace' ? 'Message #general-workspace...' : `Message ${selectedPeer?.username || ''}...`}
                        disabled={mode === 'dm' && !selectedPeer}
                        className="flex-1 px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                    />
                    <button
                        type="submit"
                        disabled={!text.trim() || (mode === 'dm' && !selectedPeer)}
                        className="px-4 py-2 bg-[#3B54D6] hover:bg-[#026AA7] text-white rounded text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                        <Send size={14} /> Send
                    </button>
                </form>
            </div>
        </div>
    );
};

export default Messages;
