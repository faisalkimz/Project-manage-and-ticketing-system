import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
    ChevronLeft, Send, Paperclip, MoreHorizontal, User,
    Check, ChevronDown, LayoutGrid, Zap, Mail,
    Clock, Tag, Globe, Lock, FileText, Download, ArrowUpRight
} from 'lucide-react';
import api from '../services/api';
import { recordRecent } from '../services/recent';
import { SkeletonList } from '../components/Skeleton';
import { subscribeRealtime } from '../services/realtime';
import useAuthStore from '../store/authStore';
import Breadcrumbs from '../components/Breadcrumbs';

const TicketDetails = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuthStore();
    const [ticket, setTicket] = useState(null);
    const [isInternal, setIsInternal] = useState(false);
    const [newComment, setNewComment] = useState('');
    const [replyingTo, setReplyingTo] = useState(null);
    const [replyText, setReplyText] = useState('');
    const [users, setUsers] = useState([]);
    const [projects, setProjects] = useState([]);
    const [selectedProject, setSelectedProject] = useState('');
    const [isUpdating, setIsUpdating] = useState(false);
    const [isConverting, setIsConverting] = useState(false);
    const [newInternalNote, setNewInternalNote] = useState('');
    const [isPostingNote, setIsPostingNote] = useState(false);

    const fileInputRef = useRef(null);

    const fetchTicket = async () => {
        try {
            const response = await api.get(`/tickets/tickets/${id}/`);
            setTicket(response.data);
        } catch (error) {
            console.error('Failed to fetch ticket', error);
        }
    };

    const fetchMeta = async () => {
        try {
            const [uRes, pRes] = await Promise.all([
                api.get('/users/list/'),
                api.get('/projects/projects/')
            ]);
            setUsers(uRes.data);
            setProjects(pRes.data);
        } catch (e) { }
    };

    useEffect(() => {
        fetchTicket();
        if (user?.role !== 'EMPLOYEE') fetchMeta();
    }, [id]);

    // Follow the shared event stream, so a reply or a comment by another agent
    // shows up without a manual refresh.
    useEffect(() => subscribeRealtime(fetchTicket), [id]);

    useEffect(() => {
        if (ticket?.id) recordRecent('TICKET', ticket.id);
    }, [ticket?.id]);

    const handlePostComment = async (parentId = null) => {
        const isReply = parentId !== null && typeof parentId !== 'object';
        const text = isReply ? replyText : newComment;
        if (!text.trim()) return;
        try {
            const payload = {
                text,
                is_internal: isInternal,
                content_type_name: 'ticket', // Fixed for compatibility
                object_id: id
            };
            if (isReply) payload.parent = parentId;
            await api.post('/activity/comments/', payload);
            fetchTicket();
            if (isReply) {
                setReplyText('');
                setReplyingTo(null);
            } else {
                setNewComment('');
            }
        } catch (error) {
            console.error('Comment failed', error);
        }
    };

    const handleUpdateField = async (field, value) => {
        setIsUpdating(true);
        try {
            const res = await api.patch(`/tickets/tickets/${id}/`, { [field]: value });
            setTicket(res.data);
            setIsUpdating(false);
        } catch (error) {
            setIsUpdating(false);
        }
    };

    const handleConvert = async () => {
        if (!selectedProject) return;
        setIsConverting(true);
        try {
            await api.post(`/tickets/tickets/${id}/convert-to-task/`, { project_id: selectedProject });
            fetchTicket();
            setIsConverting(false);
        } catch (error) {
            setIsConverting(false);
        }
    };

    const handlePostInternalNote = async () => {
        if (!newInternalNote.trim()) return;
        setIsPostingNote(true);
        try {
            await api.post(`/tickets/tickets/${id}/add-note/`, {
                note: newInternalNote.trim()
            });
            setNewInternalNote('');
            fetchTicket();
        } catch (err) {
            console.error('Failed to post internal note', err);
        } finally {
            setIsPostingNote(false);
        }
    };

    if (!ticket) return (
        <div className="p-8 bg-[#FBFBFC] min-h-screen">
            <SkeletonList items={4} />
        </div>
    );

    const allComments = ticket.comments_details || [];
    const combinedFeed = [
        ...(allComments.filter(c => !c.parent).map(c => ({ ...c, type: 'comment' }))),
        ...(ticket.audit_logs_details?.map(l => ({ ...l, type: 'log' })) || [])
    ].sort((a, b) => new Date(a.created_at || a.timestamp) - new Date(b.created_at || b.timestamp));

    const canEdit = user?.role !== 'EMPLOYEE';

    return (
        <div className="min-h-screen bg-[#F8F9FA] text-[#1B1F27] font-sans flex flex-col">
            {/* Header */}
            <header className="h-14 bg-white border-b border-[#E3E6EB] flex items-center justify-between px-6 shrink-0 sticky top-0 z-40">
                <div className="flex items-center gap-4">
                    <button
                        onClick={() => navigate('/tickets')}
                        className="p-2 hover:bg-[#EEF0F4] rounded text-[#697180] transition-colors"
                    >
                        <ChevronLeft size={20} />
                    </button>
                    <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#697180] uppercase tracking-wider mb-0.5">
                            <span>{ticket.ticket_number}</span>
                            <span className="w-1 h-1 rounded-full bg-[#E3E6EB]" />
                            <span>{ticket.category}</span>
                        </div>
                        <h1 className="text-sm font-bold text-[#1B1F27] truncate max-w-md">{ticket.title}</h1>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    {ticket.status !== 'RESOLVED' && canEdit && (
                        <button
                            onClick={() => handleUpdateField('status', 'RESOLVED')}
                            className="px-3 h-8 bg-[#3B54D6] text-white rounded text-sm font-semibold hover:bg-[#026AA7] transition-colors flex items-center gap-2 shadow-sm"
                        >
                            <Check size={14} /> Resolve
                        </button>
                    )}
                    <button className="p-2 hover:bg-[#EEF0F4] rounded text-[#697180]">
                        <MoreHorizontal size={18} />
                    </button>
                </div>
            </header>

            {/* Content Body */}
            <div className="flex flex-1 overflow-hidden">
                {/* Main Thread */}
                <div className="flex-1 overflow-y-auto custom-scrollbar p-8">
                    <div className="max-w-3xl mx-auto space-y-8">
                        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Tickets', to: '/tickets' }, { label: ticket.ticket_number }]} />
                        {/* Description Card */}
                        <div className="bg-white rounded-lg shadow-sm border border-[#E3E6EB] overflow-hidden">
                            <div className="p-4 bg-[#F6F7F9] border-b border-[#E3E6EB] flex justify-between items-center">
                                <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-full bg-[#E3E6EB] flex items-center justify-center text-[#1B1F27] font-bold text-xs ring-2 ring-white">
                                        {ticket.submitted_by_username[0].toUpperCase()}
                                    </div>
                                    <div>
                                        <p className="text-sm font-bold text-[#1B1F27]">{ticket.submitted_by_username}</p>
                                        <p className="text-xs text-[#697180]">{new Date(ticket.created_at).toLocaleString()}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${ticket.status === 'OPEN' ? 'bg-green-100 text-green-700' :
                                            ticket.status === 'RESOLVED' ? 'bg-slate-100 text-slate-700' : 'bg-blue-100 text-blue-700'
                                        }`}>
                                        {ticket.status.replace('_', ' ')}
                                    </span>
                                </div>
                            </div>
                            <div className="p-6">
                                <p className="text-sm text-[#1B1F27] leading-relaxed whitespace-pre-wrap">
                                    {ticket.description}
                                </p>
                            </div>
                            {ticket.attachments_details?.length > 0 && (
                                <div className="px-6 pb-6 pt-0 flex flex-wrap gap-2">
                                    {ticket.attachments_details.map(file => (
                                        <a
                                            key={file.id}
                                            href={file.file}
                                            target="_blank"
                                            className="flex items-center gap-2 px-3 py-2 bg-[#F6F7F9] rounded hover:bg-[#EEF0F4] text-sm text-[#1B1F27] border border-transparent hover:border-[#E3E6EB] transition-all"
                                        >
                                            <FileText size={14} className="text-[#697180]" />
                                            <span className="truncate max-w-[120px]">{file.file.split('?')[0].split('/').pop()}</span>
                                            <Download size={12} className="text-[#697180]" />
                                        </a>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Internal Team Notes (Private to Agents/Staff) */}
                        <div className="bg-amber-50/60 rounded-lg border border-amber-200 overflow-hidden shadow-sm">
                            <div className="p-4 bg-amber-100/60 border-b border-amber-200 flex justify-between items-center">
                                <div className="flex items-center gap-2">
                                    <Lock size={15} className="text-amber-700" />
                                    <h3 className="text-xs font-bold text-amber-900 uppercase tracking-wider">Internal Team Notes ({ticket.internal_notes_details?.length || 0})</h3>
                                </div>
                                <span className="text-[10px] bg-amber-200 text-amber-800 font-bold px-2 py-0.5 rounded">Staff Only</span>
                            </div>
                            
                            <div className="p-4 space-y-3">
                                {ticket.internal_notes_details?.length > 0 ? (
                                    <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                                        {ticket.internal_notes_details.map(n => (
                                            <div key={n.id} className="p-3 bg-white rounded border border-amber-200/80 shadow-xs text-xs">
                                                <div className="flex items-center justify-between text-amber-900 mb-1">
                                                    <span className="font-bold">{n.author_username || 'Agent'}</span>
                                                    <span className="text-[10px] text-amber-700/80">{new Date(n.created_at).toLocaleString()}</span>
                                                </div>
                                                <p className="text-gray-800 whitespace-pre-wrap">{n.note}</p>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-amber-800/70 italic">No internal notes added yet.</p>
                                )}

                                <div className="pt-2 border-t border-amber-200/60 flex gap-2">
                                    <input
                                        type="text"
                                        placeholder="Add private internal note for team members..."
                                        value={newInternalNote}
                                        onChange={e => setNewInternalNote(e.target.value)}
                                        onKeyDown={e => { if (e.key === 'Enter') handlePostInternalNote(); }}
                                        className="flex-1 bg-white border border-amber-300 rounded px-3 py-1.5 text-xs text-gray-800 outline-none focus:ring-1 focus:ring-amber-500"
                                    />
                                    <button
                                        onClick={handlePostInternalNote}
                                        disabled={isPostingNote || !newInternalNote.trim()}
                                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-bold disabled:opacity-50 transition"
                                    >
                                        Post Note
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Activity Feed */}
                        <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-0 before:w-0.5 before:bg-[#EEF0F4]">
                            {combinedFeed.map((item, i) => {
                                const replies = item.type === 'comment'
                                    ? allComments.filter(r => r.parent === item.id).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
                                    : [];
                                return (
                                <div key={item.type === 'comment' ? `c-${item.id}` : `l-${i}`} className="relative animate-fade-in">
                                    {item.type === 'comment' ? (
                                        <div>
                                            <div className={`p-4 rounded-lg border shadow-sm ${item.is_internal
                                                    ? 'bg-[#FAF0D3]/20 border-[#FBF6E7]'
                                                    : 'bg-white border-[#E3E6EB]'
                                                }`}>
                                                <div className="flex items-center justify-between mb-2">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-bold text-sm text-[#1B1F27]">{item.user_details?.username || item.author_email || 'Email'}</span>
                                                        <span className="text-xs text-[#697180]">{new Date(item.created_at).toLocaleString()}</span>
                                                    </div>
                                                    {item.is_internal && (
                                                        <div className="px-1.5 py-0.5 rounded bg-[#FBF6E7] text-[#FF991F] text-[10px] font-bold border border-[#FAF0D3] flex items-center gap-1">
                                                            <Lock size={10} /> Internal
                                                        </div>
                                                    )}
                                                </div>
                                                <p className="text-sm text-[#1B1F27] whitespace-pre-wrap">{item.text}</p>
                                                <div className="mt-2 pt-2 border-t border-[#F6F7F9] flex items-center gap-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setReplyingTo(replyingTo === item.id ? null : item.id);
                                                            setReplyText('');
                                                        }}
                                                        className="text-xs font-semibold text-[#697180] hover:text-[#3B54D6]"
                                                    >
                                                        {replyingTo === item.id ? 'Cancel' : `Reply${replies.length > 0 ? ` (${replies.length})` : ''}`}
                                                    </button>
                                                </div>
                                            </div>

                                            {replies.length > 0 && (
                                                <div className="mt-2 ml-6 pl-4 border-l-2 border-[#E3E6EB] space-y-2">
                                                    {replies.map(reply => (
                                                        <div key={reply.id} className="p-3 rounded-lg border border-[#E3E6EB] bg-[#F8F9FA]">
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <span className="font-bold text-xs text-[#1B1F27]">{reply.user_details?.username || reply.author_email || 'Email'}</span>
                                                                <span className="text-[11px] text-[#697180]">{new Date(reply.created_at).toLocaleString()}</span>
                                                            </div>
                                                            <p className="text-xs text-[#1B1F27] whitespace-pre-wrap">{reply.text}</p>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            {replyingTo === item.id && (
                                                <div className="mt-2 ml-6 pl-4 border-l-2 border-[#3B54D6] flex gap-2">
                                                    <input
                                                        type="text"
                                                        placeholder={`Reply to ${item.user_details?.username}...`}
                                                        className="flex-1 px-3 py-1.5 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                                        value={replyText}
                                                        onChange={e => setReplyText(e.target.value)}
                                                        onKeyDown={e => e.key === 'Enter' && handlePostComment(item.id)}
                                                        autoFocus
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => handlePostComment(item.id)}
                                                        disabled={!replyText.trim()}
                                                        className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-semibold hover:bg-[#026AA7] disabled:opacity-50"
                                                    >
                                                        Reply
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="flex items-center gap-3 ml-2">
                                            <div className="w-2 h-2 rounded-full bg-[#E3E6EB] -ml-[1.4rem] ring-4 ring-[#F8F9FA]" />
                                            <p className="text-xs text-[#697180]">
                                                <span className="font-semibold text-[#1B1F27]">{item.user_details?.username}</span> {item.action}
                                            </p>
                                        </div>
                                    )}
                                </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Sidebar */}
                <aside className="w-80 bg-white border-l border-[#E3E6EB] p-6 space-y-8 overflow-y-auto">
                    {/* Input Area */}
                    <div className="space-y-3">
                        <h3 className="text-xs font-bold text-[#697180] uppercase">Reply</h3>
                        <div className="border border-[#E3E6EB] rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-[#3B54D6] focus-within:border-transparent transition-shadow">
                            <textarea
                                placeholder={isInternal ? "Add an internal note..." : "Reply to customer..."}
                                className={`w-full min-h-[100px] p-3 text-sm outline-none resize-none ${isInternal ? 'bg-[#FAF0D3]/10' : 'bg-white'}`}
                                value={newComment}
                                onChange={e => setNewComment(e.target.value)}
                            />
                            <div className={`px-2 py-2 border-t border-[#E3E6EB] bg-[#F6F7F9] flex items-center justify-between ${isInternal ? 'bg-[#FAF0D3]/20' : ''}`}>
                                <div className="flex items-center gap-1">
                                    <button
                                        onClick={() => setIsInternal(!isInternal)}
                                        className={`p-1.5 rounded transition-colors ${isInternal ? 'bg-[#FBF6E7] text-[#FF991F]' : 'hover:bg-[#EEF0F4] text-[#697180]'}`}
                                        title="Toggle Internal Note"
                                    >
                                        {isInternal ? <Lock size={16} /> : <Globe size={16} />}
                                    </button>
                                    <button className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#697180]">
                                        <Paperclip size={16} />
                                    </button>
                                </div>
                                <button
                                    onClick={handlePostComment}
                                    disabled={!newComment.trim()}
                                    className="px-3 py-1.5 bg-[#3B54D6] text-white rounded text-xs font-semibold hover:bg-[#026AA7] disabled:opacity-50 transition-colors"
                                >
                                    Send
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="h-px bg-[#E3E6EB]" />

                    {/* Metadata */}
                    <div className="space-y-4">
                        <h3 className="text-xs font-bold text-[#697180] uppercase">Details</h3>

                        <div className="space-y-1">
                            <label className="text-xs text-[#697180]">Status</label>
                            {canEdit ? (
                                <select
                                    className="w-full h-9 px-2 bg-[#F6F7F9] border border-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                    value={ticket.status}
                                    onChange={e => handleUpdateField('status', e.target.value)}
                                >
                                    <option value="OPEN">Open</option>
                                    <option value="IN_PROGRESS">In Progress</option>
                                    <option value="RESOLVED">Resolved</option>
                                    <option value="CLOSED">Closed</option>
                                </select>
                            ) : (
                                <div className="text-sm font-medium text-[#1B1F27]">{ticket.status.replace('_', ' ')}</div>
                            )}
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs text-[#697180]">Priority</label>
                            {canEdit ? (
                                <select
                                    className="w-full h-9 px-2 bg-[#F6F7F9] border border-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                    value={ticket.priority}
                                    onChange={e => handleUpdateField('priority', e.target.value)}
                                >
                                    <option value="LOW">Low</option>
                                    <option value="MEDIUM">Medium</option>
                                    <option value="HIGH">High</option>
                                    <option value="CRITICAL">Critical</option>
                                </select>
                            ) : (
                                <div className="text-sm font-medium text-[#1B1F27]">{ticket.priority}</div>
                            )}
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs text-[#697180]">Assignee</label>
                            {canEdit ? (
                                <select
                                    className="w-full h-9 px-2 bg-[#F6F7F9] border border-[#E3E6EB] rounded text-sm font-medium text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                                    value={ticket.assigned_to || ''}
                                    onChange={e => handleUpdateField('assigned_to', e.target.value)}
                                >
                                    <option value="">Unassigned</option>
                                    {users.map(u => (
                                        <option key={u.id} value={u.id}>{u.username}</option>
                                    ))}
                                </select>
                            ) : (
                                <div className="text-sm font-medium text-[#1B1F27]">{ticket.assigned_to_details?.username || 'Unassigned'}</div>
                            )}
                        </div>
                    </div>

                    {/* Developer Tools */}
                    {canEdit && (
                        <div className="bg-[#EEF0F4]/50 p-4 rounded-lg border border-[#E3E6EB]">
                            <h4 className="text-xs font-bold text-[#1B1F27] uppercase mb-3 flex items-center gap-2">
                                <LayoutGrid size={14} /> Developer Actions
                            </h4>
                            {!ticket.project_task ? (
                                <div className="space-y-2">
                                    <p className="text-xs text-[#697180] mb-2">Convert this ticket to a task to start tracking work.</p>
                                    <select
                                        className="w-full h-9 px-2 bg-white border border-[#E3E6EB] rounded text-xs outline-none focus:border-[#3B54D6]"
                                        value={selectedProject}
                                        onChange={e => setSelectedProject(e.target.value)}
                                    >
                                        <option value="">Select Project...</option>
                                        {projects.map(p => (
                                            <option key={p.id} value={p.id}>{p.name}</option>
                                        ))}
                                    </select>
                                    <button
                                        onClick={handleConvert}
                                        disabled={!selectedProject || isConverting}
                                        className="w-full h-8 bg-[#1B1F27] text-white rounded text-xs font-bold hover:bg-[#253858] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                                    >
                                        {isConverting ? 'Linking...' : 'Convert to Task'}
                                    </button>
                                </div>
                            ) : (
                                <Link to={`/projects/${ticket.project_task_details?.project}`} className="block group">
                                    <p className="text-xs text-[#697180] mb-1">Linked Task</p>
                                    <div className="flex items-center justify-between p-2 bg-white rounded border border-[#E3E6EB] group-hover:border-[#3B54D6] transition-colors">
                                        <span className="text-xs font-medium text-[#1B1F27] truncate">{ticket.project_task_details?.title}</span>
                                        <ArrowUpRight size={14} className="text-[#697180]" />
                                    </div>
                                </Link>
                            )}
                        </div>
                    )}
                </aside>
            </div>
        </div>
    );
};

export default TicketDetails;
