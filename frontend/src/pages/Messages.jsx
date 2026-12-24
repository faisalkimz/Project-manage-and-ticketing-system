import { useState, useEffect, useRef } from 'react';
import { Send, Users, Hash, MessageSquare, Plus, Search, Lock } from 'lucide-react';
import api from '../services/api';
import useAuthStore from '../store/authStore';
import { usePresence, typingText } from '../components/PresenceProvider';
import ChannelGuide from '../components/ChannelGuide';
import Breadcrumbs from '../components/Breadcrumbs';

const Messages = () => {
    const { user } = useAuthStore();
    const { presenceById, typingUsers, setTyping } = usePresence();
    const [mode, setMode] = useState('workspace'); // 'workspace' | 'dm'
    const [users, setUsers] = useState([]);
    const [directory, setDirectory] = useState([]);
    const [selectedPeer, setSelectedPeer] = useState(null);
    const [messages, setMessages] = useState([]);
    const [text, setText] = useState('');
    const [showNewDm, setShowNewDm] = useState(false);
    const [peopleSearch, setPeopleSearch] = useState('');
    const bottomRef = useRef(null);
    const lastTypingRef = useRef(0);
    const typingContextRef = useRef(null);

    const loadConversationPeers = async () => {
        try {
            const res = await api.get('/collaboration/dms/');
            const dms = Array.isArray(res.data) ? res.data : (res.data?.results || []);
            const peerMap = new Map();
            dms.forEach(dm => {
                const senderId = dm.sender_details?.id ?? dm.sender;
                const recipientId = dm.recipient_details?.id ?? dm.recipient;
                const isMine = String(senderId) === String(user?.id);
                const peerId = isMine ? recipientId : senderId;
                const peerData = isMine
                    ? (dm.recipient_details || { id: recipientId, username: `User ${recipientId}` })
                    : (dm.sender_details || { id: senderId, username: `User ${senderId}` });
                if (peerId && String(peerId) !== String(user?.id) && !peerMap.has(String(peerId))) {
                    peerMap.set(String(peerId), peerData);
                }
            });
            setUsers(Array.from(peerMap.values()));
        } catch {
            setUsers([]);
        }
    };

    useEffect(() => {
        loadConversationPeers();
    }, [user]);

    useEffect(() => {
        api.get('/users/list/')
            .then(res => {
                const rows = Array.isArray(res.data) ? res.data : (res.data?.results || []);
                setDirectory(rows.filter(person => String(person.id) !== String(user?.id)));
            })
            .catch(() => setDirectory([]));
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
            } else {
                setMessages([]);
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
                setUsers(prev => (
                    prev.some(person => String(person.id) === String(selectedPeer.id))
                        ? prev
                        : [...prev, selectedPeer]
                ));
            }
            setText('');
            fetchMessages();
        } catch (err) {
            console.error(err);
        }
    };

    const startDm = (person) => {
        setMode('dm');
        setSelectedPeer(person);
        setShowNewDm(false);
        setPeopleSearch('');
    };

    const filteredDirectory = directory.filter(person => {
        const query = peopleSearch.trim().toLowerCase();
        if (!query) return true;
        return (person.username || '').toLowerCase().includes(query)
            || (person.email || '').toLowerCase().includes(query);
    });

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
                    <h2 className="font-bold text-sm uppercase tracking-wider text-[#697180]">Messages</h2>
                    <p className="text-[11px] text-[#697180] mt-1">Team chat and private DMs</p>
                </div>

                <div className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase text-[#697180] flex items-center gap-1">
                    <Hash size={12} /> Team chat
                </div>
                <p className="px-4 pb-1 text-[10px] text-[#697180]">Shared room for everyone in the workspace</p>
                <div className="p-2 pt-1">
                    <button
                        onClick={() => { setMode('workspace'); setSelectedPeer(null); }}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded text-sm font-medium ${mode === 'workspace' ? 'bg-[#3B54D6] text-white' : 'hover:bg-[#EEF0F4] text-[#1B1F27]'}`}
                    >
                        <Hash size={15} /> # general-workspace
                    </button>
                </div>

                <div className="px-4 pt-3 pb-1 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase text-[#697180] flex items-center gap-1">
                        <Lock size={11} /> Direct messages
                    </span>
                    <button
                        type="button"
                        onClick={() => setShowNewDm(prev => !prev)}
                        className="p-1 rounded text-[#3B54D6] hover:bg-[#F0F3FE]"
                        title="Start a direct message"
                    >
                        <Plus size={13} />
                    </button>
                </div>
                <p className="px-4 pb-1 text-[10px] text-[#697180]">Private 1:1 chats</p>

                {showNewDm && (
                    <div className="mx-2 mb-2 p-2 bg-white border border-[#E3E6EB] rounded-lg shrink-0">
                        <div className="flex items-center gap-1.5 px-2 py-1.5 border border-[#E3E6EB] rounded mb-1.5">
                            <Search size={12} className="text-[#697180] shrink-0" />
                            <input
                                autoFocus
                                value={peopleSearch}
                                onChange={(e) => setPeopleSearch(e.target.value)}
                                placeholder="Search teammates..."
                                className="w-full text-xs outline-none bg-transparent text-[#1B1F27]"
                            />
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-0.5">
                            {filteredDirectory.length > 0 ? filteredDirectory.map(person => (
                                <button
                                    key={person.id}
                                    type="button"
                                    onClick={() => startDm(person)}
                                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left hover:bg-[#F6F7F9] text-[#1B1F27]"
                                >
                                    <span className="w-5 h-5 rounded-full bg-[#3B54D6] text-white text-[10px] flex items-center justify-center font-bold shrink-0">
                                        {person.username?.[0]?.toUpperCase()}
                                    </span>
                                    <span className="truncate">{person.username}</span>
                                </button>
                            )) : (
                                <p className="px-2 py-2 text-[11px] text-[#697180]">No teammates found.</p>
                            )}
                        </div>
                    </div>
                )}

                <div className="flex-1 overflow-y-auto p-2 pt-1 space-y-1">
                    {users.length === 0 && (
                        <p className="px-2 py-1 text-[11px] text-[#697180]">
                            No conversations yet. Click + to message a teammate.
                        </p>
                    )}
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

                <ChannelGuide active={mode === 'dm' ? 'dm' : 'chat'} className="m-2 shrink-0" />
            </div>

            {/* Chat Panel */}
            <div className="flex-1 flex flex-col">
                <div className="px-6 pt-3">
                    <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Messages' }]} />
                </div>
                <div className="px-6 py-4 border-b border-[#E3E6EB] flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#F0F3FE] text-[#3B54D6] flex items-center justify-center shrink-0">
                        {mode === 'workspace' ? <Hash size={18} /> : <Lock size={16} />}
                    </div>
                    <div className="min-w-0">
                        <h3 className="font-bold text-base truncate">
                            {mode === 'workspace' ? '# general-workspace (Team chat)' : (selectedPeer ? `Direct message with ${selectedPeer.username}` : 'Direct messages')}
                        </h3>
                        <p className="text-xs text-[#697180] mt-0.5">
                            {mode === 'workspace'
                                ? 'Shared workspace room. Use project chat for project talk and task comments for one task.'
                                : selectedPeer
                                    ? `Private 1:1 chat with ${selectedPeer.username}. Task details belong in task comments.`
                                    : 'Pick a teammate from Direct messages to start a private chat.'}
                        </p>
                    </div>
                </div>

                {typingHere.length > 0 && (
                    <div className="px-6 py-1.5 text-xs italic text-[#697180] border-b border-[#E3E6EB] bg-[#FBFBFC]">
                        {typingText(typingHere)}
                    </div>
                )}

                <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-[#FBFBFC]">
                    {messages.length === 0 ? (
                        <p className="text-center text-sm text-[#697180] py-12">
                            {mode === 'workspace'
                                ? 'No messages yet. Start the team conversation!'
                                : selectedPeer
                                    ? `No direct messages with ${selectedPeer.username} yet.`
                                    : 'Choose a teammate to start a direct message.'}
                        </p>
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
                        placeholder={mode === 'workspace' ? 'Message team chat...' : `Message ${selectedPeer?.username || ''} privately...`}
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
