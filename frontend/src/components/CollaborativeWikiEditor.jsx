import { useCallback, useEffect, useRef, useState } from 'react';
import {
    AlertTriangle, Check, CircleDot, Loader2, Save, Users, X,
} from 'lucide-react';
import api from '../services/api';
import useAuthStore from '../store/authStore';
import RichTextEditor from './RichTextEditor';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';

const POLL_MS = 2000;
const AUTOSAVE_MS = 1600;
const PRESENCE_MS = 5000;

const CollaborativeWikiEditor = ({ page, files = [], onSaved, onClose }) => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const { user } = useAuthStore();
    const [title, setTitle] = useState(page.title || '');
    const [content, setContent] = useState(page.content || '');
    const [baseRevision, setBaseRevision] = useState(page.edit_revision ?? 1);
    const [savedTitle, setSavedTitle] = useState(page.title || '');
    const [savedContent, setSavedContent] = useState(page.content || '');
    const [status, setStatus] = useState('saved');
    const [conflict, setConflict] = useState(null);
    const [editors, setEditors] = useState([]);
    const [liveMessage, setLiveMessage] = useState('');
    const [pendingFinalVersion, setPendingFinalVersion] = useState(false);
    const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

    const baseRevisionRef = useRef(baseRevision);
    const titleRef = useRef(title);
    const contentRef = useRef(content);
    const savedTitleRef = useRef(savedTitle);
    const savedContentRef = useRef(savedContent);
    const conflictRef = useRef(conflict);
    const savingRef = useRef(false);
    const onSavedRef = useRef(onSaved);

    onSavedRef.current = onSaved;
    baseRevisionRef.current = baseRevision;
    titleRef.current = title;
    contentRef.current = content;
    savedTitleRef.current = savedTitle;
    savedContentRef.current = savedContent;
    conflictRef.current = conflict;

    const isDirty = (
        title.trim() !== savedTitle || content !== savedContent
    );

    const applyRemote = useCallback((remote, message = '') => {
        const nextTitle = remote.title || '';
        const nextContent = remote.content || '';
        baseRevisionRef.current = remote.edit_revision;
        setBaseRevision(remote.edit_revision);
        setTitle(nextTitle);
        setContent(nextContent);
        setSavedTitle(nextTitle);
        setSavedContent(nextContent);
        titleRef.current = nextTitle;
        contentRef.current = nextContent;
        savedTitleRef.current = nextTitle;
        savedContentRef.current = nextContent;
        setConflict(null);
        conflictRef.current = null;
        setPendingFinalVersion(false);
        setStatus('saved');
        if (message) setLiveMessage(message);
        onSavedRef.current?.(remote);
    }, []);

    const saveDraft = useCallback(async ({
        autosave = false, final = false, revision = null, changeSummary = '',
    } = {}) => {
        if (savingRef.current) return false;
        const nextTitle = titleRef.current.trim();
        const nextContent = contentRef.current;
        if (!nextTitle) {
            setStatus('error');
            showToast('Article title is required.', 'error');
            return false;
        }
        const hasLocalChanges = (
            nextTitle !== savedTitleRef.current
            || nextContent !== savedContentRef.current
        );
        if (!hasLocalChanges && revision === null && !final) return true;
        const targetRevision = revision ?? baseRevisionRef.current;
        savingRef.current = true;
        setStatus('saving');
        setLiveMessage('');
        try {
            const res = await api.patch(`/knowledge/wiki/${page.slug}/`, {
                title: nextTitle,
                content: nextContent,
                expected_revision: targetRevision,
                autosave: Boolean(autosave),
                ...(autosave ? {} : {
                    change_summary: changeSummary || 'Updated from collaborative editor',
                }),
            });
            const data = res.data;
            baseRevisionRef.current = data.edit_revision;
            setBaseRevision(data.edit_revision);
            savedTitleRef.current = data.title;
            savedContentRef.current = data.content;
            setSavedTitle(data.title);
            setSavedContent(data.content);
            setConflict(null);
            conflictRef.current = null;
            setPendingFinalVersion(Boolean(autosave));
            const stillDirty = (
                titleRef.current.trim() !== data.title
                || contentRef.current !== data.content
            );
            setStatus(stillDirty ? 'dirty' : 'saved');
            onSavedRef.current?.(data);
            return true;
        } catch (err) {
            if (err.response?.status === 409 && err.response.data?.current) {
                const remote = err.response.data.current;
                setConflict(remote);
                conflictRef.current = remote;
                setStatus('conflict');
                return false;
            }
            setStatus('error');
            if (!autosave) {
                showToast(
                    err.response?.data?.error || 'Failed to save article.',
                    'error',
                );
            }
            return false;
        } finally {
            savingRef.current = false;
        }
    }, [page.slug, showToast]);

    // Save the draft shortly after the user stops typing. Pause while the
    // Close confirmation is open so Discard and close discards the draft.
    useEffect(() => {
        if (conflict || !isDirty || closeConfirmOpen) return undefined;
        const timer = setTimeout(() => {
            if (!savingRef.current && !conflictRef.current) {
                saveDraft({ autosave: true });
            }
        }, AUTOSAVE_MS);
        return () => clearTimeout(timer);
    }, [
        title, content, savedTitle, savedContent, conflict, isDirty,
        closeConfirmOpen, saveDraft,
    ]);

    // Poll the page so teammate saves show up without a page refresh.
    useEffect(() => {
        let cancelled = false;
        const poll = async () => {
            if (savingRef.current) return;
            try {
                const res = await api.get(`/knowledge/wiki/${page.slug}/`);
                if (cancelled) return;
                const remote = res.data;
                if (!remote || remote.edit_revision <= baseRevisionRef.current) {
                    return;
                }
                const dirtyNow = (
                    titleRef.current.trim() !== savedTitleRef.current
                    || contentRef.current !== savedContentRef.current
                );
                if (!dirtyNow && !conflictRef.current) {
                    const name = remote.last_edited_by_details?.username || 'A teammate';
                    applyRemote(
                        remote,
                        `${name} saved a new version. The editor updated live.`,
                    );
                } else if (
                    !conflictRef.current
                    || remote.edit_revision > (conflictRef.current.edit_revision || 0)
                ) {
                    setConflict(remote);
                    conflictRef.current = remote;
                    setStatus('conflict');
                }
            } catch {
                /* Keep editing if a poll fails; the next poll retries. */
            }
        };
        const interval = setInterval(poll, POLL_MS);
        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, [page.slug, applyRemote]);

    // Show other people who have this page open in the editor.
    useEffect(() => {
        let cancelled = false;
        const touch = async () => {
            try {
                const res = await api.post('/collaboration/presence/', {
                    current_page: window.location.pathname,
                    context_type: 'wiki',
                    context_id: page.id,
                });
                if (cancelled) return;
                const others = (res.data?.users || []).filter((row) => (
                    row.context_type === 'wiki'
                    && Number(row.context_id) === Number(page.id)
                    && Number(row.id) !== Number(user?.id)
                ));
                setEditors(others);
            } catch {
                /* Presence is optional and must not block editing. */
            }
        };
        touch();
        const interval = setInterval(touch, PRESENCE_MS);
        return () => {
            cancelled = true;
            clearInterval(interval);
            api.post('/collaboration/presence/', {
                current_page: window.location.pathname,
            }).catch(() => {});
        };
    }, [page.id, user?.id]);

    const handleLoadLatest = () => {
        if (!conflictRef.current) return;
        applyRemote(conflictRef.current, 'Loaded the latest version from your teammate.');
    };

    const handleSaveOnTop = async () => {
        if (!conflictRef.current) return;
        await saveDraft({
            final: true,
            revision: conflictRef.current.edit_revision,
            changeSummary: 'Saved local draft on top of a teammate update',
        });
    };

    const handleFinish = async () => {
        if (conflictRef.current) return;
        if (isDirty || pendingFinalVersion) {
            const ok = await saveDraft({
                final: true,
                changeSummary: 'Updated from collaborative editor',
            });
            if (!ok) return;
        }
        onClose();
    };

    const handleSaveNow = async () => {
        if (conflictRef.current) return;
        await saveDraft({
            final: true,
            changeSummary: 'Updated from collaborative editor',
        });
    };

    const handleClose = async () => {
        if (conflictRef.current) return;
        if (isDirty || pendingFinalVersion) {
            setCloseConfirmOpen(true);
            const ok = await confirm({
                title: 'Close the editor?',
                message: isDirty
                    ? 'You have changes that are not saved. If you close now, this draft will be lost.'
                    : 'Your changes are autosaved, but no version is recorded yet. If you close now, the version history will not include this edit.',
                confirmText: isDirty ? 'Discard and close' : 'Close without version',
                isDanger: true,
            });
            if (!ok) {
                setCloseConfirmOpen(false);
                return;
            }
        }
        onClose();
    };

    const handleTitleChange = (value) => {
        setTitle(value);
        setLiveMessage('');
        if (!conflictRef.current) {
            const dirty = value.trim() !== savedTitle || content !== savedContent;
            setStatus(dirty ? 'dirty' : 'saved');
        }
    };

    const handleContentChange = (value) => {
        setContent(value);
        setLiveMessage('');
        if (!conflictRef.current) {
            const dirty = title.trim() !== savedTitle || value !== savedContent;
            setStatus(dirty ? 'dirty' : 'saved');
        }
    };

    const conflictBy = conflict?.last_edited_by_details?.username || 'A teammate';
    const conflictAt = conflict?.updated_at
        ? new Date(conflict.updated_at).toLocaleString()
        : '';
    const saving = status === 'saving';
    const canSave = (isDirty || pendingFinalVersion) && !saving && !conflict;
    const statusText = conflict
        ? 'Conflict — choose what to keep'
        : saving
            ? 'Saving...'
            : status === 'error'
                ? 'Save failed — try again'
                : isDirty
                    ? 'Unsaved changes'
                    : pendingFinalVersion
                        ? 'Autosaved'
                        : 'All changes saved';
    const statusClass = conflict
        ? 'bg-amber-50 border-amber-200 text-amber-800'
        : status === 'error'
            ? 'bg-red-50 border-red-200 text-red-700'
            : saving || pendingFinalVersion
                ? 'bg-blue-50 border-blue-200 text-blue-700'
                : isDirty
                    ? 'bg-slate-50 border-slate-200 text-slate-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700';

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#E3E6EB] pb-3">
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-[#1B1F27] text-lg">Live Editor</h3>
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${statusClass}`}>
                            {saving ? (
                                <Loader2 size={12} className="animate-spin" />
                            ) : conflict ? (
                                <AlertTriangle size={12} />
                            ) : isDirty ? (
                                <CircleDot size={12} />
                            ) : (
                                <Check size={12} />
                            )}
                            {statusText}
                        </span>
                    </div>
                    <p className="text-xs text-[#697180]">
                        Changes save automatically. Teammates see saved edits live.
                        Versions are recorded when you finish editing.
                    </p>
                    {editors.length > 0 && (
                        <div className="flex items-center gap-2 text-xs text-[#3B54D6]">
                            <Users size={13} />
                            <div className="flex -space-x-1.5">
                                {editors.slice(0, 4).map((person) => (
                                    <span
                                        key={person.id}
                                        title={person.full_name || person.username}
                                        className="w-5 h-5 rounded-full bg-blue-100 border border-white text-[10px] font-bold flex items-center justify-center text-blue-700"
                                    >
                                        {(person.full_name || person.username || '?').slice(0, 1).toUpperCase()}
                                    </span>
                                ))}
                            </div>
                            <span>
                                {editors.map((person) => person.full_name || person.username).join(', ')}
                                {editors.length === 1 ? ' is editing too' : ' are editing too'}
                            </span>
                        </div>
                    )}
                </div>
                <div className="flex gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={saving || Boolean(conflict)}
                        className="px-3 py-1.5 border rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                        <X size={13} className="inline mr-1" /> Close
                    </button>
                    <button
                        type="button"
                        onClick={handleSaveNow}
                        disabled={!canSave}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                        {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                        Save now
                    </button>
                    <button
                        type="button"
                        onClick={handleFinish}
                        disabled={saving || Boolean(conflict)}
                        className="px-3 py-1.5 bg-[#3B54D6] text-white rounded-lg text-xs font-semibold hover:bg-[#2E42B4] disabled:opacity-50"
                    >
                        Finish editing
                    </button>
                </div>
            </div>

            {liveMessage && !conflict && (
                <div className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-2">
                    <Check size={14} /> {liveMessage}
                </div>
            )}

            {conflict && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-3">
                    <div className="flex items-start gap-2 text-amber-900">
                        <AlertTriangle size={17} className="shrink-0 mt-0.5" />
                        <div className="text-xs leading-relaxed">
                            <p className="font-bold text-sm">
                                {conflictBy} saved a newer version{conflictAt ? ` at ${conflictAt}` : ''}.
                            </p>
                            <p className="mt-1">
                                Your draft is still here. Load their version, or save your
                                draft on top of it. Saving on top keeps their edit in the
                                version history.
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={handleLoadLatest}
                            className="px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-amber-900 hover:bg-amber-100"
                        >
                            Load latest version
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveOnTop}
                            className="px-3 py-1.5 bg-[#3B54D6] rounded-lg text-xs font-semibold text-white hover:bg-[#2E42B4]"
                        >
                            Save my draft on top
                        </button>
                    </div>
                    <details className="text-xs text-amber-900">
                        <summary className="cursor-pointer font-semibold">
                            Show their version
                        </summary>
                        <div className="mt-2 p-3 bg-white border border-amber-200 rounded-lg whitespace-pre-wrap font-mono max-h-48 overflow-y-auto">
                            {conflict.content || '(empty)'}
                        </div>
                    </details>
                </div>
            )}

            <form
                onSubmit={(e) => { e.preventDefault(); handleSaveNow(); }}
                className="space-y-4"
            >
                <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Article Title
                    </label>
                    <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => handleTitleChange(e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                </div>

                <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Rich Text Content
                    </label>
                    <RichTextEditor
                        value={content}
                        onChange={handleContentChange}
                        placeholder="Write with headings, tables and file embeds..."
                        minHeight="320px"
                        files={files}
                        emptyText="This article has no content yet."
                    />
                </div>
                <p className="text-[11px] text-[#697180]">
                    Revision {baseRevision}. Saves use this revision to detect conflicts.
                </p>
            </form>
        </div>
    );
};

export default CollaborativeWikiEditor;
