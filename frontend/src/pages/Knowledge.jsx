import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
    BookOpen, 
    FileText, 
    Folder as FolderIcon, 
    Plus, 
    Search, 
    Pin, 
    History, 
    Edit3, 
    Trash2, 
    Download, 
    Eye, 
    Check, 
    Clock, 
    User, 
    Upload, 
    ChevronRight, 
    X, 
    Sparkles,
    FileCode,
    FileSpreadsheet,
    FileCheck,
    Shield,
    MessageSquare,
    Link2,
    ListTodo,
    ExternalLink
} from 'lucide-react';
import api from '../services/api';
import CollaborativeWikiEditor from '../components/CollaborativeWikiEditor';
import MarkdownContent from '../components/MarkdownContent';
import RichTextEditor from '../components/RichTextEditor';
import { SkeletonList } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmModal';
import Breadcrumbs from '../components/Breadcrumbs';

const DOCUMENT_CATEGORIES = [
    { value: 'PROJECT_DOC', label: 'Project Document' },
    { value: 'WIKI', label: 'Wiki Page' },
    { value: 'NOTE', label: 'Note' },
    { value: 'ATTACHMENT', label: 'Attachment' },
    { value: 'RESOURCE', label: 'Resource' },
];

const Knowledge = () => {
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [searchParams] = useSearchParams();
    const requestedWikiSlug = searchParams.get('wiki');
    const [activeTab, setActiveTab] = useState('wiki'); // 'wiki' or 'documents'
    
    // Wiki states
    const [wikiPages, setWikiPages] = useState([]);
    const [selectedPage, setSelectedPage] = useState(null);
    const [loadingWiki, setLoadingWiki] = useState(true);
    const [wikiSearch, setWikiSearch] = useState('');
    const [isEditingWiki, setIsEditingWiki] = useState(false);
    const [wikiForm, setWikiForm] = useState({ title: '', content: '', parent_page: null, is_public: true, project: null });
    const [showNewWikiModal, setShowNewWikiModal] = useState(false);
    
    // Versions modal
    const [showVersionsModal, setShowVersionsModal] = useState(false);
    const [pageVersions, setPageVersions] = useState([]);
    const [loadingVersions, setLoadingVersions] = useState(false);

    // Documents states
    const [documents, setDocuments] = useState([]);
    const [loadingDocs, setLoadingDocs] = useState(true);
    const [docSearch, setDocSearch] = useState('');
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [showTemplatesModal, setShowTemplatesModal] = useState(false);
    const [templates, setTemplates] = useState([]);
    const [templateForm, setTemplateForm] = useState(null);
    const [savingTemplate, setSavingTemplate] = useState(false);
    const [newDoc, setNewDoc] = useState({
        title: '', description: '', category: 'PROJECT_DOC', file: null, folder: '',
        link_type: '', link_project: '', link_task: '', task_project: '',
    });
    const [linkTargets, setLinkTargets] = useState({ projects: [], tasks: [] });
    const [linkDoc, setLinkDoc] = useState(null);
    const [linkForm, setLinkForm] = useState({ type: '', project_id: '', task_id: '', task_project: '' });

    // Document version history states
    const [historyDoc, setHistoryDoc] = useState(null);
    const [docVersions, setDocVersions] = useState([]);
    const [loadingDocVersions, setLoadingDocVersions] = useState(false);
    const [restoringVersionId, setRestoringVersionId] = useState(null);
    const [uploadVersionDoc, setUploadVersionDoc] = useState(null);
    const [uploadVersionFile, setUploadVersionFile] = useState(null);
    const [uploadVersionNote, setUploadVersionNote] = useState('');

    // Folders states
    const [folders, setFolders] = useState([]);
    const [showNewFolderModal, setShowNewFolderModal] = useState(false);
    const [newFolder, setNewFolder] = useState({ name: '', description: '', parent_folder: null });

    // Document Permissions states
    const [allUsers, setAllUsers] = useState([]);
    const [permDoc, setPermDoc] = useState(null);
    const [permPublic, setPermPublic] = useState(true);
    const [permUsers, setPermUsers] = useState([]);

    // Document comments
    const [commentDoc, setCommentDoc] = useState(null);
    const [docComments, setDocComments] = useState([]);
    const [commentsLoading, setCommentsLoading] = useState(false);
    const [newCommentText, setNewCommentText] = useState('');

    useEffect(() => {
        fetchWikiPages();
        fetchDocuments();
        fetchFolders();
        fetchTemplates();
        fetchLinkTargets();
        api.get('/users/list/').then(r => setAllUsers(r.data.results || r.data || [])).catch(() => {});
    }, []);

    const fetchWikiPages = async () => {
        try {
            setLoadingWiki(true);
            const res = await api.get('/knowledge/wiki/');
            const pages = res.data.results || res.data || [];
            setWikiPages(pages);
            const requested = requestedWikiSlug
                ? pages.find((page) => page.slug === requestedWikiSlug)
                : null;
            if (requested) {
                setSelectedPage(requested);
            } else if (pages.length > 0 && !selectedPage) {
                setSelectedPage(pages[0]);
            }
        } catch (err) {
            console.error('Failed to fetch wiki pages:', err);
        } finally {
            setLoadingWiki(false);
        }
    };

    const fetchDocuments = async () => {
        try {
            setLoadingDocs(true);
            const res = await api.get('/knowledge/documents/');
            setDocuments(res.data.results || res.data || []);
        } catch (err) {
            console.error('Failed to fetch documents:', err);
        } finally {
            setLoadingDocs(false);
        }
    };

    const fetchFolders = async () => {
        try {
            const res = await api.get('/knowledge/folders/');
            setFolders(res.data.results || res.data || []);
        } catch (err) {
            console.error('Failed to fetch folders:', err);
        }
    };

    const fetchTemplates = async () => {
        try {
            const res = await api.get('/knowledge/document-templates/');
            setTemplates(res.data.results || res.data || []);
        } catch (err) {
            /* Templates are optional; the document list still loads. */
        }
    };

    const fetchLinkTargets = async () => {
        try {
            const res = await api.get('/knowledge/documents/link-targets/');
            setLinkTargets({
                projects: res.data.projects || [],
                tasks: res.data.tasks || [],
            });
        } catch (err) {
            /* Linking targets are optional; the document list still loads. */
        }
    };

    const linkPayload = (type, projectId, taskId) => {
        if (type === 'project' && projectId) {
            return { content_type_name: 'project', object_id: Number(projectId) };
        }
        if (type === 'task' && taskId) {
            return { content_type_name: 'task', object_id: Number(taskId) };
        }
        return { content_type_name: '', object_id: null };
    };

    const openNewFolder = (parentId = null) => {
        setNewFolder({ name: '', description: '', parent_folder: parentId });
        setShowNewFolderModal(true);
    };

    const handleCreateFolder = async (e) => {
        e.preventDefault();
        if (!newFolder.name.trim()) return;
        try {
            const res = await api.post('/knowledge/folders/', {
                name: newFolder.name.trim(),
                description: newFolder.description,
                parent_folder: newFolder.parent_folder || null,
            });
            setFolders([...folders, res.data]);
            setNewFolder({ name: '', description: '', parent_folder: null });
            setShowNewFolderModal(false);
            showToast('Folder created!', 'success');
        } catch (err) {
            showToast(err.response?.data?.name?.[0] || err.response?.data?.parent_folder?.[0] || 'Failed to create folder', 'error');
        }
    };

    const handleMoveDoc = async (doc, folderId) => {
        try {
            const res = await api.patch(`/knowledge/documents/${doc.id}/`, {
                folder: folderId || null,
            });
            setDocuments(docs => docs.map(d => d.id === doc.id ? res.data : d));
            fetchFolders();
            showToast('Document moved', 'success');
        } catch (err) {
            showToast('Failed to move document', 'error');
        }
    };

    const handleDeleteFolder = async (folderId) => {
        const ok = await confirm({
            title: 'Delete Folder',
            message: 'Are you sure you want to delete this folder?',
            confirmText: 'Delete',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/knowledge/folders/${folderId}/`);
            setFolders(folders.filter(f => f.id !== folderId));
            showToast('Folder deleted', 'info');
        } catch (err) {
            showToast('Failed to delete folder', 'error');
        }
    };

    const openUploadVersion = (doc) => {
        setUploadVersionDoc(doc);
        setUploadVersionFile(null);
        setUploadVersionNote('');
    };

    const handleUploadNewVersion = async (e) => {
        e.preventDefault();
        if (!uploadVersionDoc || !uploadVersionFile) {
            showToast('Please select a file to upload', 'info');
            return;
        }
        const formData = new FormData();
        formData.append('file', uploadVersionFile);
        if (uploadVersionNote.trim()) formData.append('version_note', uploadVersionNote.trim());
        try {
            const res = await api.post(
                `/knowledge/documents/${uploadVersionDoc.id}/create_version/`,
                formData,
                { headers: { 'Content-Type': 'multipart/form-data' } },
            );
            setUploadVersionDoc(null);
            setUploadVersionFile(null);
            setUploadVersionNote('');
            await fetchDocuments();
            showToast(`Uploaded v${res.data.version}!`, 'success');
        } catch (err) {
            showToast(err.response?.data?.detail || err.response?.data?.error || 'Failed to upload new version', 'error');
        }
    };

    const fetchDocVersions = async (docId) => {
        const res = await api.get(`/knowledge/documents/${docId}/versions/`);
        setDocVersions(res.data.results || res.data || []);
    };

    const openDocVersions = async (doc) => {
        setHistoryDoc(doc);
        setDocVersions([]);
        setLoadingDocVersions(true);
        try {
            await fetchDocVersions(doc.id);
        } catch (err) {
            showToast('Failed to load version history', 'error');
        } finally {
            setLoadingDocVersions(false);
        }
    };

    const handleRestoreDocVersion = async (version) => {
        if (!historyDoc) return;
        const ok = await confirm({
            title: 'Restore this version?',
            message: `v${version.version || 1} will be copied into a new latest version. Current files stay in version history.`,
            confirmText: 'Restore as new version',
        });
        if (!ok) return;
        setRestoringVersionId(version.id);
        try {
            const res = await api.post(`/knowledge/documents/${version.id}/restore_version/`);
            await fetchDocuments();
            await fetchDocVersions(historyDoc.id);
            showToast(`Restored v${version.version || 1} as v${res.data.version}`, 'success');
        } catch (err) {
            showToast(err.response?.data?.detail || err.response?.data?.error || 'Failed to restore version', 'error');
        } finally {
            setRestoringVersionId(null);
        }
    };

    const handleExportDocPdf = async (doc) => {
        try {
            const res = await api.get(`/knowledge/documents/${doc.id}/export_pdf/`, { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = `document-${doc.id}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            showToast('Failed to export PDF', 'error');
        }
    };

    const openDocComments = async (doc) => {
        setCommentDoc(doc);
        setNewCommentText('');
        setDocComments([]);
        setCommentsLoading(true);
        try {
            const res = await api.get('/activity/comments/', {
                params: { content_type: 'document', object_id: doc.id },
            });
            setDocComments(res.data.results || res.data || []);
        } catch (err) {
            showToast('Failed to load comments', 'error');
        } finally {
            setCommentsLoading(false);
        }
    };

    const handleAddDocComment = async (e) => {
        e.preventDefault();
        if (!commentDoc || !newCommentText.trim()) return;
        try {
            const res = await api.post('/activity/comments/', {
                content_type_name: 'document',
                object_id: commentDoc.id,
                text: newCommentText.trim(),
            });
            setDocComments(prev => [res.data, ...prev]);
            setNewCommentText('');
            showToast('Comment added', 'success');
        } catch (err) {
            showToast('Failed to add comment', 'error');
        }
    };

    const handleDeleteDoc = async (docId) => {
        const ok = await confirm({
            title: 'Delete Document',
            message: 'Permanently delete this document?',
            confirmText: 'Delete',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/knowledge/documents/${docId}/`);
            setDocuments(documents.filter(d => d.id !== docId));
            showToast('Document deleted', 'info');
        } catch (err) {
            showToast('Failed to delete document', 'error');
        }
    };

    const handleSelectPage = async (page) => {
        setSelectedPage(page);
        setIsEditingWiki(false);
        try {
            const res = await api.get(`/knowledge/wiki/${page.slug}/view/`);
            setSelectedPage(res.data);
            setWikiPages(prev => prev.map(p => p.slug === page.slug ? res.data : p));
        } catch (err) { /* silent */ }
    };

    const handleTogglePin = async (slug) => {
        try {
            const res = await api.post(`/knowledge/wiki/${slug}/toggle_pin/`);
            setWikiPages(prev => prev.map(p => p.slug === slug ? { ...p, is_pinned: res.data.is_pinned } : p));
            if (selectedPage?.slug === slug) {
                setSelectedPage(prev => ({ ...prev, is_pinned: res.data.is_pinned }));
            }
            showToast(res.data.message || 'Pin updated', 'success');
        } catch (err) {
            showToast('Failed to toggle pin', 'error');
        }
    };

    const handleSaveWiki = async (e) => {
        e.preventDefault();
        if (!wikiForm.content.trim()) {
            showToast('Write some content before publishing.', 'info');
            return;
        }
        try {
            const res = await api.post('/knowledge/wiki/', wikiForm);
            setWikiPages([res.data, ...wikiPages]);
            setSelectedPage(res.data);
            setShowNewWikiModal(false);
            setWikiForm({ title: '', content: '', parent_page: null, is_public: true, project: null });
            showToast('New wiki article published!', 'success');
        } catch (err) {
            console.error('Save wiki failed:', err);
            showToast('Failed to save article', 'error');
        }
    };

    const handleDeleteWiki = async (slug) => {
        const ok = await confirm({
            title: 'Delete Wiki Article',
            message: 'Are you sure you want to permanently delete this wiki article? This action cannot be undone.',
            confirmText: 'Delete Article',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/knowledge/wiki/${slug}/`);
            const updated = wikiPages.filter(p => p.slug !== slug);
            setWikiPages(updated);
            setSelectedPage(updated[0] || null);
            showToast('Article deleted', 'success');
        } catch (err) {
            showToast('Failed to delete article', 'error');
        }
    };

    const handleOpenVersions = async (slug) => {
        setShowVersionsModal(true);
        setLoadingVersions(true);
        try {
            const res = await api.get(`/knowledge/wiki/${slug}/versions/`);
            setPageVersions(res.data || []);
        } catch (err) {
            showToast('Failed to load version history', 'error');
        } finally {
            setLoadingVersions(false);
        }
    };

    const handleRestoreVersion = async (versionId) => {
        try {
            const res = await api.post(`/knowledge/wiki/${selectedPage.slug}/restore_version/`, {
                version_id: versionId,
                expected_revision: selectedPage.edit_revision,
            });
            setSelectedPage(res.data);
            setWikiPages(prev => prev.map(p => p.slug === selectedPage.slug ? res.data : p));
            setShowVersionsModal(false);
            showToast('Version restored successfully!', 'success');
        } catch (err) {
            if (err.response?.status === 409) {
                const latest = err.response.data?.current;
                if (latest) {
                    setSelectedPage(latest);
                    setWikiPages(prev => prev.map(p => p.slug === latest.slug ? latest : p));
                }
                showToast('This page changed. Reload the article and try again.', 'error');
                setShowVersionsModal(false);
                return;
            }
            showToast('Failed to restore version', 'error');
        }
    };

    const handleUploadDoc = async (e) => {
        e.preventDefault();
        if (!newDoc.file) {
            showToast('Please select a file to upload', 'info');
            return;
        }
        if (newDoc.link_type === 'project' && !newDoc.link_project) {
            showToast('Choose a project to link, or set the link to None.', 'info');
            return;
        }
        if (newDoc.link_type === 'task' && !newDoc.link_task) {
            showToast('Choose a task to link, or set the link to None.', 'info');
            return;
        }
        const formData = new FormData();
        formData.append('title', newDoc.title);
        formData.append('description', newDoc.description);
        formData.append('category', newDoc.category);
        formData.append('file', newDoc.file);
        if (newDoc.folder) formData.append('folder', newDoc.folder);
        const link = linkPayload(newDoc.link_type, newDoc.link_project, newDoc.link_task);
        formData.append('content_type_name', link.content_type_name);
        if (link.object_id !== null) formData.append('object_id', link.object_id);

        try {
            const res = await api.post('/knowledge/documents/', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setDocuments([res.data, ...documents]);
            setShowUploadModal(false);
            setNewDoc({
                title: '', description: '', category: 'PROJECT_DOC', file: null, folder: '',
                link_type: '', link_project: '', link_task: '', task_project: '',
            });
            fetchFolders();
            showToast('Document uploaded successfully!', 'success');
        } catch (err) {
            console.error('Doc upload failed:', err);
            showToast('Upload failed', 'error');
        }
    };

    const openTemplatesModal = () => {
        setTemplateForm(null);
        setShowTemplatesModal(true);
        fetchTemplates();
    };

    const openNewTemplate = () => {
        setTemplateForm({
            id: null, name: '', description: '', category: 'PROJECT_DOC', content: '',
        });
    };

    const openEditTemplate = (template) => {
        setTemplateForm({
            id: template.id,
            name: template.name || '',
            description: template.description || '',
            category: template.category || 'PROJECT_DOC',
            content: template.content || '',
        });
    };

    const handleSaveTemplate = async (e) => {
        e.preventDefault();
        if (!templateForm?.name.trim()) {
            showToast('Template name is required.', 'info');
            return;
        }
        setSavingTemplate(true);
        const payload = {
            name: templateForm.name.trim(),
            description: templateForm.description || '',
            category: templateForm.category,
            content: templateForm.content || '',
        };
        try {
            if (templateForm.id) {
                const res = await api.patch(`/knowledge/document-templates/${templateForm.id}/`, payload);
                setTemplates(prev => prev.map(t => t.id === res.data.id ? res.data : t));
                showToast('Template updated', 'success');
            } else {
                const res = await api.post('/knowledge/document-templates/', payload);
                setTemplates(prev => [...prev, res.data].sort((a, b) => a.name.localeCompare(b.name)));
                showToast('Template created', 'success');
            }
            setTemplateForm(null);
        } catch (err) {
            showToast(
                err.response?.data?.name?.[0]
                || err.response?.data?.detail
                || 'Failed to save template',
                'error',
            );
        } finally {
            setSavingTemplate(false);
        }
    };

    const handleDeleteTemplate = async (template) => {
        const ok = await confirm({
            title: 'Delete Template',
            message: `Delete the template "${template.name}"? Existing pages are not changed.`,
            confirmText: 'Delete Template',
            isDanger: true,
        });
        if (!ok) return;
        try {
            await api.delete(`/knowledge/document-templates/${template.id}/`);
            setTemplates(prev => prev.filter(t => t.id !== template.id));
            if (templateForm?.id === template.id) setTemplateForm(null);
            showToast('Template deleted', 'info');
        } catch (err) {
            showToast(err.response?.data?.detail || 'Failed to delete template', 'error');
        }
    };

    const handleUseTemplate = (template) => {
        setShowTemplatesModal(false);
        setTemplateForm(null);
        setActiveTab('wiki');
        setWikiForm({
            title: template.name,
            content: template.content || '',
            parent_page: null,
            is_public: true,
            project: null,
        });
        setShowNewWikiModal(true);
        showToast('Template loaded. Edit the page and publish it.', 'info');
    };

    const openLinkDoc = (doc) => {
        setLinkForm({
            type: doc.linked_type || '',
            project_id: doc.linked_project_id ? String(doc.linked_project_id) : '',
            task_id: doc.linked_type === 'task' ? String(doc.linked_id) : '',
            task_project: doc.linked_type === 'task' && doc.linked_project_id
                ? String(doc.linked_project_id) : '',
        });
        setLinkDoc(doc);
    };

    const handleSaveLink = async (e) => {
        e.preventDefault();
        if (!linkDoc) return;
        if (linkForm.type === 'project' && !linkForm.project_id) {
            showToast('Choose a project to link, or set the link to None.', 'info');
            return;
        }
        if (linkForm.type === 'task' && !linkForm.task_id) {
            showToast('Choose a task to link, or set the link to None.', 'info');
            return;
        }
        const payload = linkPayload(linkForm.type, linkForm.project_id, linkForm.task_id);
        try {
            const res = await api.patch(`/knowledge/documents/${linkDoc.id}/`, payload);
            setDocuments(prev => prev.map(d => d.id === linkDoc.id ? res.data : d));
            setLinkDoc(null);
            showToast(payload.content_type_name ? 'Document link updated' : 'Document unlinked', 'success');
        } catch (err) {
            showToast(err.response?.data?.detail || err.response?.data?.error || 'Failed to update document link', 'error');
        }
    };

    const handleLinkWikiProject = async (projectId) => {
        if (!selectedPage) return;
        try {
            const res = await api.patch(`/knowledge/wiki/${selectedPage.slug}/`, {
                project: projectId ? Number(projectId) : null,
            });
            setSelectedPage(res.data);
            setWikiPages(prev => prev.map(p => p.slug === res.data.slug ? res.data : p));
            showToast(projectId ? 'Wiki page linked to project' : 'Wiki page unlinked from project', 'success');
        } catch (err) {
            showToast(err.response?.data?.detail || 'Failed to update wiki project link', 'error');
        }
    };

    const filteredWikiPages = wikiPages.filter(p =>
        p.title.toLowerCase().includes(wikiSearch.toLowerCase()) ||
        p.content.toLowerCase().includes(wikiSearch.toLowerCase())
    );

    const filteredDocs = documents.filter(d =>
        d.is_latest !== false && (
            d.title.toLowerCase().includes(docSearch.toLowerCase()) ||
            (d.description && d.description.toLowerCase().includes(docSearch.toLowerCase()))
        )
    );
    const embedFiles = documents.filter(d => d.file_url);

    const childFolders = (parentId) => folders.filter(f => (f.parent_folder || null) === parentId);
    const rootFolders = folders.filter(f => {
        if (!f.parent_folder) return true;
        return !folders.some(parent => parent.id === f.parent_folder);
    });
    const renderFolderTree = (list) => (
        <div className="space-y-2">
            {list.map(folder => {
                const children = childFolders(folder.id);
                return (
                    <div key={folder.id}>
                        <div className="p-3 rounded-lg border border-[#E3E6EB] bg-[#FBFBFC] hover:border-[#3B54D6] transition-colors flex items-start justify-between gap-2 group">
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5 font-semibold text-sm text-[#1B1F27] truncate">
                                    <FolderIcon size={15} className="text-[#3B54D6] shrink-0" />
                                    <span className="truncate">{folder.name}</span>
                                    <span className="text-[10px] font-normal text-[#697180] shrink-0">
                                        ({folder.document_count ?? 0} docs{subfolder_count(folder) > 0 ? `, ${subfolder_count(folder)} subfolders` : ''})
                                    </span>
                                </div>
                                {folder.description && (
                                    <p className="text-[11px] text-[#697180] truncate mt-0.5">{folder.description}</p>
                                )}
                            </div>
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                    onClick={() => openNewFolder(folder.id)}
                                    className="p-1 text-[#697180] hover:text-[#3B54D6] rounded"
                                    title="New subfolder"
                                >
                                    <Plus size={12} />
                                </button>
                                <button
                                    onClick={() => handleDeleteFolder(folder.id)}
                                    className="p-1 text-[#697180] hover:text-[#C0442E] rounded"
                                    title="Delete folder"
                                >
                                    <Trash2 size={12} />
                                </button>
                            </div>
                        </div>
                        {children.length > 0 && (
                            <div className="ml-4 mt-2 pl-3 border-l border-[#E3E6EB]">
                                {renderFolderTree(children)}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
    const subfolderCount = (folder) => folder.subfolder_count ?? childFolders(folder.id).length;

    return (
        <div className="p-8 max-w-7xl mx-auto space-y-8">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Knowledge' }]} />
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-600 flex items-center justify-center text-white shadow-sm">
                        <BookOpen size={22} />
                    </div>
                    <div>
                        <h1 className="text-[22px] font-semibold text-[#1B1F27]">Knowledge Base & Team Wiki</h1>
                        <p className="text-[#697180] text-sm mt-0.5">
                            Centralized project documentation, architectural specs, versioned guides, and assets.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={openTemplatesModal}
                        className="px-3 py-2 border border-[#E3E6EB] bg-white hover:border-[#3B54D6] text-[#1B1F27] rounded-lg text-sm font-semibold flex items-center gap-2 transition-all"
                        title="Create and reuse document templates"
                    >
                        <FileCheck size={16} /> Templates
                    </button>
                    {activeTab === 'wiki' ? (
                        <button
                            onClick={() => {
                                setWikiForm({ title: '', content: '', parent_page: null, is_public: true, project: null });
                                setShowNewWikiModal(true);
                            }}
                            className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold flex items-center gap-2 shadow-sm transition-all"
                        >
                            <Plus size={16} /> New Wiki Page
                        </button>
                    ) : (
                        <button
                            onClick={() => setShowUploadModal(true)}
                            className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-sm font-semibold flex items-center gap-2 shadow-sm transition-all"
                        >
                            <Upload size={16} /> Upload Document
                        </button>
                    )}
                </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-[#E3E6EB] gap-8">
                <button
                    onClick={() => setActiveTab('wiki')}
                    className={`pb-3 text-sm font-semibold flex items-center gap-2 transition-colors relative ${
                        activeTab === 'wiki' ? 'text-[#3B54D6]' : 'text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    <FileText size={16} /> Documentation Wiki ({wikiPages.length})
                    {activeTab === 'wiki' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3B54D6]" />}
                </button>
                <button
                    onClick={() => setActiveTab('documents')}
                    className={`pb-3 text-sm font-semibold flex items-center gap-2 transition-colors relative ${
                        activeTab === 'documents' ? 'text-[#3B54D6]' : 'text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    <FolderIcon size={16} /> Document Vault & Assets ({documents.length})
                    {activeTab === 'documents' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#3B54D6]" />}
                </button>
            </div>

            {/* TAB 1: WIKI PAGES */}
            {activeTab === 'wiki' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Left Sidebar: Pages List */}
                    <div className="lg:col-span-4 bg-white rounded-lg border border-[#E3E6EB] shadow-sm p-4 space-y-4">
                        <div className="relative">
                            <Search size={16} className="absolute left-3 top-2.5 text-[#697180]" />
                            <input
                                type="text"
                                placeholder="Search articles..."
                                value={wikiSearch}
                                onChange={e => setWikiSearch(e.target.value)}
                                className="w-full pl-9 pr-3 py-1.5 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6]"
                            />
                        </div>

                        {loadingWiki ? (
                            <div className="p-4"><SkeletonList items={4} /></div>
                        ) : filteredWikiPages.length === 0 ? (
                            <div className="py-8 text-center text-xs text-[#697180] border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                No articles found. Click "New Wiki Page" to create one.
                            </div>
                        ) : (
                            <div className="space-y-1 max-h-[550px] overflow-y-auto pr-1">
                                {filteredWikiPages.map(page => {
                                    const isSelected = selectedPage?.slug === page.slug;
                                    return (
                                        <div
                                            key={page.slug}
                                            onClick={() => handleSelectPage(page)}
                                            className={`p-3 rounded-lg cursor-pointer transition-all flex items-start justify-between gap-2 ${
                                                isSelected 
                                                    ? 'bg-blue-50/80 border border-blue-200 text-[#3B54D6]' 
                                                    : 'hover:bg-slate-50 text-[#1B1F27]'
                                            }`}
                                        >
                                            <div className="flex items-start gap-2.5 min-w-0">
                                                <FileText size={16} className={`shrink-0 mt-0.5 ${isSelected ? 'text-[#3B54D6]' : 'text-[#697180]'}`} />
                                                <div className="min-w-0">
                                                    <h4 className="text-sm font-semibold truncate leading-tight">{page.title}</h4>
                                                    <p className="text-[11px] text-[#697180] mt-1 flex items-center gap-2">
                                                        <span>{new Date(page.updated_at).toLocaleDateString()}</span>
                                                        {page.view_count > 0 && <span>• {page.view_count} views</span>}
                                                    </p>
                                                </div>
                                            </div>
                                            {page.is_pinned && (
                                                <Pin size={13} className="text-amber-500 fill-amber-500 shrink-0 mt-1" />
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Right Area: Article Reader & Editor */}
                    <div className="lg:col-span-8 bg-white rounded-lg border border-[#E3E6EB] shadow-sm p-6">
                        {selectedPage ? (
                            isEditingWiki ? (
                                <CollaborativeWikiEditor
                                    page={selectedPage}
                                    files={embedFiles}
                                    onSaved={(updated) => {
                                        setSelectedPage(updated);
                                        setWikiPages(prev => prev.map(p => p.slug === updated.slug ? updated : p));
                                    }}
                                    onClose={() => setIsEditingWiki(false)}
                                />
                            ) : (
                                /* ARTICLE VIEWER */
                                <div className="space-y-6">
                                    {/* Action Bar */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E3E6EB] gap-3">
                                        <div className="space-y-1">
                                            <h2 className="text-[20px] font-semibold text-[#1B1F27]">{selectedPage.title}</h2>
                                            <div className="flex items-center gap-3 text-xs text-[#697180]">
                                                <span className="flex items-center gap-1">
                                                    <Clock size={12} /> Last updated {new Date(selectedPage.updated_at).toLocaleString()}
                                                </span>
                                                {selectedPage.last_edited_by_details && (
                                                    <span className="flex items-center gap-1">
                                                        <User size={12} /> by {selectedPage.last_edited_by_details.username}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#697180]">
                                                <Link2 size={12} />
                                                <label className="flex items-center gap-1.5">
                                                    Linked project:
                                                    <select
                                                        value={selectedPage.project || ''}
                                                        onChange={e => handleLinkWikiProject(e.target.value)}
                                                        title="Link wiki page to a project"
                                                        className="px-2 py-1 border border-[#E3E6EB] rounded text-[11px] text-[#1B1F27] bg-white outline-none focus:border-[#3B54D6]"
                                                    >
                                                        <option value="">None</option>
                                                        {linkTargets.projects.map(project => (
                                                            <option key={project.id} value={project.id}>{project.name}</option>
                                                        ))}
                                                    </select>
                                                </label>
                                                {selectedPage.project && (
                                                    <a
                                                        href={`/projects/${selectedPage.project}`}
                                                        className="inline-flex items-center gap-1 font-semibold text-[#3B54D6] hover:underline"
                                                    >
                                                        Open project <ExternalLink size={11} />
                                                    </a>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => handleTogglePin(selectedPage.slug)}
                                                className={`p-2 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
                                                    selectedPage.is_pinned 
                                                        ? 'bg-amber-50 text-amber-700 border-amber-200' 
                                                        : 'hover:bg-slate-50 text-[#697180]'
                                                }`}
                                                title={selectedPage.is_pinned ? 'Unpin' : 'Pin to top'}
                                            >
                                                <Pin size={15} className={selectedPage.is_pinned ? 'fill-amber-500 text-amber-500' : ''} />
                                            </button>
                                            <button
                                                onClick={() => handleOpenVersions(selectedPage.slug)}
                                                className="px-3 py-1.5 border rounded-lg text-xs font-semibold text-[#697180] hover:bg-slate-50 flex items-center gap-1.5"
                                                title="View revision history"
                                            >
                                                <History size={14} /> History
                                            </button>
                                            <button
                                                onClick={() => setIsEditingWiki(true)}
                                                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                                            >
                                                <Edit3 size={14} /> Live edit
                                            </button>
                                            <button
                                                onClick={() => handleDeleteWiki(selectedPage.slug)}
                                                className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"
                                                title="Delete article"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Article Body */}
                                    <MarkdownContent
                                        text={selectedPage.content}
                                        files={embedFiles}
                                        emptyText="This article has no content yet."
                                    />
                                </div>
                            )
                        ) : (
                            <div className="py-16 text-center text-[#697180] text-sm">
                                Select an article from the left or create a new wiki page.
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 2: DOCUMENTS VAULT */}
            {activeTab === 'documents' && (
                <div className="space-y-6">
                    {/* Folders Strip */}
                    <div className="bg-white p-4 rounded-lg border border-[#E3E6EB] shadow-sm">
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="text-xs font-bold text-[#697180] uppercase tracking-wider flex items-center gap-1.5">
                                <FolderIcon size={14} className="text-[#3B54D6]" /> Shared Folders ({folders.length})
                            </h3>
                            <button
                                onClick={() => openNewFolder(null)}
                                className="px-2.5 py-1 bg-[#F6F7F9] hover:bg-[#EEF0F4] text-[#1B1F27] rounded text-xs font-semibold flex items-center gap-1"
                            >
                                <Plus size={12} /> New Folder
                            </button>
                        </div>
                        {folders.length === 0 ? (
                            <p className="text-xs text-[#697180] italic">No shared folders yet. Create one to organize workspace documents.</p>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                {renderFolderTree(rootFolders)}
                            </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between">
                        <div className="relative max-w-md w-full">
                            <Search size={16} className="absolute left-3 top-2.5 text-[#697180]" />
                            <input
                                type="text"
                                placeholder="Search documents & assets..."
                                value={docSearch}
                                onChange={e => setDocSearch(e.target.value)}
                                className="w-full pl-9 pr-3 py-2 border border-[#E3E6EB] rounded-lg text-sm outline-none focus:border-[#3B54D6]"
                            />
                        </div>
                    </div>

                    {loadingDocs ? (
                        <div className="p-4"><SkeletonList items={4} /></div>
                    ) : filteredDocs.length === 0 ? (
                        <div className="py-12 text-center bg-white border-2 border-dashed border-[#E3E6EB] rounded-lg p-8">
                            <FolderIcon size={32} className="mx-auto text-blue-500 mb-3" />
                            <h3 className="text-base font-bold text-[#1B1F27]">No Documents Uploaded Yet</h3>
                            <p className="text-sm text-[#697180] mt-1 max-w-md mx-auto">
                                Securely store architectural diagrams, product requirement PDFs, and shared assets.
                            </p>
                            <button
                                onClick={() => setShowUploadModal(true)}
                                className="mt-4 px-4 py-2 bg-[#3B54D6] text-white hover:bg-[#2E42B4] rounded-lg text-xs font-bold"
                            >
                                Upload First Document
                            </button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                            {filteredDocs.map(doc => (
                                <div key={doc.id} className="bg-white p-5 rounded-lg border border-[#E3E6EB] shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
                                    <div className="space-y-3">
                                        <div className="flex items-start justify-between">
                                            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                                                <FileText size={20} />
                                            </div>
                                            <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">
                                                v{doc.version || 1}
                                            </span>
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-[#1B1F27] text-base truncate">{doc.title}</h3>
                                            <p className="text-xs text-[#697180] mt-1 line-clamp-2">{doc.description || 'No description provided.'}</p>
                                        </div>
                                        <div className="text-[11px] text-[#697180] flex items-center justify-between border-t pt-2">
                                            <span>{Math.round((doc.file_size || 0) / 1024)} KB</span>
                                            <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                                        </div>
                                        <select
                                            value={doc.folder || ''}
                                            onChange={e => handleMoveDoc(doc, e.target.value)}
                                            title="Folder"
                                            className="w-full px-2 py-1 border border-[#E3E6EB] rounded text-[11px] text-[#697180] bg-white outline-none focus:border-[#3B54D6]"
                                        >
                                            <option value="">No folder</option>
                                            {folders.map(folder => (
                                                <option key={folder.id} value={folder.id}>{folder.path || folder.name}</option>
                                            ))}
                                        </select>
                                        {doc.linked_type && doc.linked_title ? (
                                            <a
                                                href={doc.linked_url || '#'}
                                                className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-blue-50/70 border border-blue-100 text-[11px] font-semibold text-[#3B54D6] hover:bg-blue-50"
                                                title="Open linked work item"
                                            >
                                                {doc.linked_type === 'task'
                                                    ? <ListTodo size={12} className="shrink-0" />
                                                    : <FolderIcon size={12} className="shrink-0" />}
                                                <span className="truncate">
                                                    {doc.linked_type === 'task' ? 'Task: ' : doc.linked_type === 'project' ? 'Project: ' : `${doc.linked_type}: `}
                                                    {doc.linked_key ? `${doc.linked_key} · ` : ''}{doc.linked_title}
                                                </span>
                                                <ExternalLink size={11} className="shrink-0" />
                                            </a>
                                        ) : (
                                            <p className="text-[11px] text-[#697180]">Not linked to a project or task.</p>
                                        )}
                                    </div>

                                    <div className="pt-4 mt-2 flex items-center gap-2">
                                        {doc.file_url ? (
                                            <a
                                                href={doc.file_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                                            >
                                                <Download size={14} /> Download
                                            </a>
                                        ) : (
                                            <button disabled className="flex-1 py-2 bg-slate-50 text-slate-500 rounded-lg text-xs font-medium cursor-not-allowed">
                                                No Attachment
                                            </button>
                                        )}
                                        <button
                                            onClick={() => openUploadVersion(doc)}
                                            title="Upload new version"
                                            className="px-2.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1 transition-colors"
                                        >
                                            <Upload size={13} /> v{(doc.version || 1) + 1}
                                        </button>
                                        <button
                                            onClick={() => openDocVersions(doc)}
                                            title="Version history"
                                            className="p-2 text-slate-500 hover:text-[#3B54D6] hover:bg-blue-50 rounded-lg transition-colors"
                                        >
                                            <History size={14} />
                                        </button>
                                        <button
                                            onClick={() => openLinkDoc(doc)}
                                            title="Link to project or task"
                                            className={`p-2 rounded-lg transition-colors ${doc.linked_type ? 'text-[#3B54D6] bg-blue-50 hover:bg-blue-100' : 'text-slate-500 hover:text-[#3B54D6] hover:bg-blue-50'}`}
                                        >
                                            <Link2 size={14} />
                                        </button>
                                        <button
                                            onClick={() => handleExportDocPdf(doc)}
                                            title="Export document summary as PDF"
                                            className="p-2 text-slate-500 hover:text-[#3B54D6] hover:bg-blue-50 rounded-lg transition-colors"
                                        >
                                            <FileText size={14} />
                                        </button>
                                        <button
                                            onClick={() => openDocComments(doc)}
                                            title="Document comments"
                                            className="p-2 text-slate-500 hover:text-[#3B54D6] hover:bg-blue-50 rounded-lg transition-colors"
                                        >
                                            <MessageSquare size={14} />
                                        </button>
                                        <button
                                            onClick={() => {
                                                setPermDoc(doc);
                                                setPermPublic(doc.is_public ?? true);
                                                setPermUsers(doc.allowed_users || []);
                                            }}
                                            title="Manage permissions"
                                            className="p-2 text-slate-500 hover:text-[#3B54D6] hover:bg-blue-50 rounded-lg transition-colors"
                                        >
                                            <Shield size={14} />
                                        </button>
                                        <button
                                            onClick={() => handleDeleteDoc(doc.id)}
                                            title="Delete document"
                                            className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Modal: New Wiki Article */}
            {showNewWikiModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden animate-scale-in">
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <FileText size={18} className="text-blue-600" /> Publish New Wiki Page
                            </h3>
                            <button onClick={() => setShowNewWikiModal(false)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <form onSubmit={handleSaveWiki} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Article Title</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. Architecture Overview & API Contracts"
                                    value={wikiForm.title}
                                    onChange={e => setWikiForm({ ...wikiForm, title: e.target.value })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Linked Project (optional)</label>
                                <select
                                    value={wikiForm.project || ''}
                                    onChange={e => setWikiForm({ ...wikiForm, project: e.target.value ? Number(e.target.value) : null })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="">No project</option>
                                    {linkTargets.projects.map(project => (
                                        <option key={project.id} value={project.id}>{project.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Content (Rich Text / Markdown)</label>
                                <RichTextEditor
                                    value={wikiForm.content}
                                    onChange={value => setWikiForm({ ...wikiForm, content: value })}
                                    placeholder="Write with headings, tables and file embeds..."
                                    minHeight="220px"
                                    files={embedFiles}
                                    emptyText="Nothing to preview yet."
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <button
                                    type="button"
                                    onClick={() => setShowNewWikiModal(false)}
                                    className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold"
                                >
                                    Publish Article
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal: Document Templates */}
            {showTemplatesModal && (
                <div
                    className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
                    onClick={() => setShowTemplatesModal(false)}
                >
                    <div
                        className="bg-white rounded-lg shadow-2xl w-full max-w-3xl overflow-hidden animate-scale-in"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50 gap-3">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2 min-w-0">
                                <FileCheck size={18} className="text-[#3B54D6] shrink-0" />
                                <span className="truncate">
                                    {templateForm
                                        ? (templateForm.id ? 'Edit Template' : 'New Template')
                                        : 'Document Templates'}
                                </span>
                            </h3>
                            <div className="flex items-center gap-2 shrink-0">
                                {!templateForm && (
                                    <button
                                        type="button"
                                        onClick={openNewTemplate}
                                        className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold flex items-center gap-1"
                                    >
                                        <Plus size={13} /> New Template
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setShowTemplatesModal(false)}
                                    className="p-1 hover:bg-slate-200 rounded"
                                >
                                    <X size={18} className="text-[#697180]" />
                                </button>
                            </div>
                        </div>
                        <div className="p-6">
                            {templateForm ? (
                                <form onSubmit={handleSaveTemplate} className="space-y-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-700 mb-1">Template Name</label>
                                            <input
                                                type="text"
                                                required
                                                autoFocus
                                                placeholder="e.g. Project Charter"
                                                value={templateForm.name}
                                                onChange={e => setTemplateForm({ ...templateForm, name: e.target.value })}
                                                className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                                            <select
                                                value={templateForm.category}
                                                onChange={e => setTemplateForm({ ...templateForm, category: e.target.value })}
                                                className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            >
                                                {DOCUMENT_CATEGORIES.map(category => (
                                                    <option key={category.value} value={category.value}>{category.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                                        <textarea
                                            rows={2}
                                            placeholder="What is this template for?"
                                            value={templateForm.description}
                                            onChange={e => setTemplateForm({ ...templateForm, description: e.target.value })}
                                            className="w-full p-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">Template Content (Rich Text / Markdown)</label>
                                        <RichTextEditor
                                            value={templateForm.content}
                                            onChange={value => setTemplateForm({ ...templateForm, content: value })}
                                            placeholder="Write headings, tables, file embeds and starter text..."
                                            minHeight="200px"
                                            files={embedFiles}
                                            emptyText="Nothing to preview yet."
                                        />
                                    </div>
                                    <div className="flex justify-between items-center gap-2 pt-3 border-t">
                                        <button
                                            type="button"
                                            onClick={() => setTemplateForm(null)}
                                            className="px-3 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                        >
                                            Back to templates
                                        </button>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setShowTemplatesModal(false)}
                                                className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="submit"
                                                disabled={savingTemplate}
                                                className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold disabled:opacity-50"
                                            >
                                                {savingTemplate ? 'Saving...' : 'Save Template'}
                                            </button>
                                        </div>
                                    </div>
                                </form>
                            ) : templates.length === 0 ? (
                                <div className="py-10 text-center text-xs text-[#697180] border-2 border-dashed border-[#E3E6EB] rounded-lg">
                                    No document templates yet. Click "New Template" to create one.
                                </div>
                            ) : (
                                <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                                    {templates.map(template => (
                                        <div
                                            key={template.id}
                                            className="p-4 border border-[#E3E6EB] rounded-lg hover:border-[#3B54D6] transition-colors"
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <h4 className="text-sm font-semibold text-[#1B1F27] truncate">{template.name}</h4>
                                                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#3B54D6] text-[10px] font-bold uppercase">
                                                            {(DOCUMENT_CATEGORIES.find(c => c.value === template.category)?.label) || template.category}
                                                        </span>
                                                    </div>
                                                    {template.description && (
                                                        <p className="text-xs text-[#697180] whitespace-pre-line">{template.description}</p>
                                                    )}
                                                    <p className="text-[11px] text-[#697180]">
                                                        Updated {new Date(template.updated_at).toLocaleDateString()}
                                                        {template.created_by_details?.username ? ` by ${template.created_by_details.username}` : ''}
                                                    </p>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleUseTemplate(template)}
                                                        className="px-2.5 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold"
                                                    >
                                                        Use Template
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditTemplate(template)}
                                                        className="px-2.5 py-1.5 border border-[#E3E6EB] hover:border-[#3B54D6] rounded-lg text-xs font-bold text-[#1B1F27]"
                                                    >
                                                        Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteTemplate(template)}
                                                        className="p-1.5 text-[#697180] hover:text-[#C0442E] rounded"
                                                        title="Delete template"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Upload Document */}
            {showUploadModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <Upload size={18} className="text-blue-600" /> Upload Document
                            </h3>
                            <button onClick={() => setShowUploadModal(false)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <form onSubmit={handleUploadDoc} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. Q4 System Roadmap Spec"
                                    value={newDoc.title}
                                    onChange={e => setNewDoc({ ...newDoc, title: e.target.value })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                                <textarea
                                    rows={3}
                                    placeholder="Brief description of this file..."
                                    value={newDoc.description}
                                    onChange={e => setNewDoc({ ...newDoc, description: e.target.value })}
                                    className="w-full p-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Folder</label>
                                <select
                                    value={newDoc.folder}
                                    onChange={e => setNewDoc({ ...newDoc, folder: e.target.value })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="">No folder</option>
                                    {folders.map(folder => (
                                        <option key={folder.id} value={folder.id}>{folder.path || folder.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Link to (optional)</label>
                                <select
                                    value={newDoc.link_type}
                                    onChange={e => setNewDoc({
                                        ...newDoc,
                                        link_type: e.target.value,
                                        link_project: '', link_task: '', task_project: '',
                                    })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="">No project or task</option>
                                    <option value="project">Project</option>
                                    <option value="task">Task</option>
                                </select>
                            </div>
                            {newDoc.link_type === 'project' && (
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">Project</label>
                                    <select
                                        required
                                        value={newDoc.link_project}
                                        onChange={e => setNewDoc({ ...newDoc, link_project: e.target.value })}
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        <option value="">Choose a project</option>
                                        {linkTargets.projects.map(project => (
                                            <option key={project.id} value={project.id}>
                                                {project.key ? `${project.key} · ` : ''}{project.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {newDoc.link_type === 'task' && (
                                <>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">Filter tasks by project (optional)</label>
                                        <select
                                            value={newDoc.task_project}
                                            onChange={e => setNewDoc({ ...newDoc, task_project: e.target.value, link_task: '' })}
                                            className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            <option value="">All projects</option>
                                            {linkTargets.projects.map(project => (
                                                <option key={project.id} value={project.id}>{project.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">Task</label>
                                        <select
                                            required
                                            value={newDoc.link_task}
                                            onChange={e => setNewDoc({ ...newDoc, link_task: e.target.value })}
                                            className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            <option value="">Choose a task</option>
                                            {linkTargets.tasks
                                                .filter(task => !newDoc.task_project || String(task.project_id) === String(newDoc.task_project))
                                                .map(task => (
                                                    <option key={task.id} value={task.id}>
                                                        {task.key ? `[${task.key}] ` : ''}{task.title} — {task.project_name}
                                                    </option>
                                                ))}
                                        </select>
                                    </div>
                                </>
                            )}
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Select File</label>
                                <input
                                    type="file"
                                    required
                                    onChange={e => setNewDoc({ ...newDoc, file: e.target.files[0] })}
                                    className="w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <button
                                    type="button"
                                    onClick={() => setShowUploadModal(false)}
                                    className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold"
                                >
                                    Upload Asset
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal: Upload New Document Version */}
            {uploadVersionDoc && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setUploadVersionDoc(null)}>
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <Upload size={17} className="text-[#3B54D6]" /> Upload New Version
                            </h3>
                            <button onClick={() => setUploadVersionDoc(null)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <form onSubmit={handleUploadNewVersion} className="p-6 space-y-4">
                            <p className="text-xs text-[#697180]">
                                <span className="font-semibold text-[#1B1F27]">{uploadVersionDoc.title}</span>
                                <span className="block mt-1">
                                    This creates v{(uploadVersionDoc.version || 1) + 1}. Older versions stay in history.
                                </span>
                            </p>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">File</label>
                                <input
                                    type="file"
                                    required
                                    onChange={e => setUploadVersionFile(e.target.files?.[0] || null)}
                                    className="w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Version note (optional)</label>
                                <input
                                    type="text"
                                    maxLength={255}
                                    placeholder="e.g. Updated budget and timeline"
                                    value={uploadVersionNote}
                                    onChange={e => setUploadVersionNote(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <button
                                    type="button"
                                    onClick={() => setUploadVersionDoc(null)}
                                    className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={!uploadVersionFile}
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold disabled:opacity-50"
                                >
                                    Upload Version
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal: Document Version History */}
            {historyDoc && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setHistoryDoc(null)}>
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden animate-scale-in" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2 min-w-0">
                                <History size={18} className="text-[#3B54D6] shrink-0" />
                                <span className="truncate">Version History: {historyDoc.title}</span>
                            </h3>
                            <button onClick={() => setHistoryDoc(null)} className="p-1 hover:bg-slate-200 rounded shrink-0">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <div className="p-6">
                            {loadingDocVersions ? (
                                <div className="py-8 text-center text-xs text-[#697180]">Loading versions...</div>
                            ) : docVersions.length === 0 ? (
                                <div className="py-8 text-center text-xs text-[#697180]">
                                    No versions recorded for this document.
                                </div>
                            ) : (
                                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                                    {docVersions.map(version => (
                                        <div
                                            key={version.id}
                                            className={`p-4 border rounded-lg ${version.is_latest ? 'border-blue-200 bg-blue-50/40' : 'border-[#E3E6EB]'}`}
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                                <div className="min-w-0 space-y-1.5">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-bold text-sm text-[#1B1F27]">v{version.version || 1}</span>
                                                        {version.is_latest && (
                                                            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold uppercase">Latest</span>
                                                        )}
                                                        {version.id === historyDoc.id && (
                                                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">Opened</span>
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-[#697180] flex flex-wrap gap-x-3 gap-y-1">
                                                        <span>{new Date(version.created_at).toLocaleString()}</span>
                                                        <span>by {version.uploaded_by_details?.username || 'Unknown'}</span>
                                                        <span>{Math.round((version.file_size || 0) / 1024)} KB</span>
                                                    </div>
                                                    {version.version_note && (
                                                        <p className="text-xs text-[#1B1F27] whitespace-pre-line">{version.version_note}</p>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    {version.file_url ? (
                                                        <a
                                                            href={version.file_url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                                                        >
                                                            <Download size={13} /> Download
                                                        </a>
                                                    ) : (
                                                        <span className="text-[11px] text-[#697180]">No file</span>
                                                    )}
                                                    {!version.is_latest && version.file_url && (
                                                        <button
                                                            onClick={() => handleRestoreDocVersion(version)}
                                                            disabled={restoringVersionId === version.id}
                                                            className="px-2.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold disabled:opacity-50"
                                                            title="Copy this file into a new latest version"
                                                        >
                                                            {restoringVersionId === version.id ? 'Restoring...' : 'Restore as new'}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Version History */}
            {showVersionsModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in">
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <History size={18} className="text-blue-600" /> Revision History: {selectedPage?.title}
                            </h3>
                            <button onClick={() => setShowVersionsModal(false)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <div className="p-6">
                            {loadingVersions ? (
                                <div className="py-8 text-center text-xs text-[#697180]">Loading revisions...</div>
                            ) : pageVersions.length === 0 ? (
                                <div className="py-8 text-center text-xs text-[#697180]">
                                    No previous revisions recorded. Revisions are created every time an article is edited.
                                </div>
                            ) : (
                                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                                    {pageVersions.map((v, i) => (
                                        <div key={v.id} className="p-3 border rounded-lg flex items-center justify-between text-xs hover:bg-slate-50">
                                            <div>
                                                <span className="font-bold text-[#1B1F27]">Revision #{pageVersions.length - i}</span>
                                                <div className="text-[#697180] mt-0.5">{new Date(v.created_at).toLocaleString()}</div>
                                            </div>
                                            <button
                                                onClick={() => handleRestoreVersion(v.id)}
                                                className="px-3 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded font-semibold text-xs transition-colors"
                                            >
                                                Restore This Version
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
            {/* Modal: New Folder */}
            {showNewFolderModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-sm overflow-hidden animate-scale-in">
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <FolderIcon size={18} className="text-blue-600" /> {newFolder.parent_folder ? 'New Subfolder' : 'New Shared Folder'}
                            </h3>
                            <button onClick={() => setShowNewFolderModal(false)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <form onSubmit={handleCreateFolder} className="p-5 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Folder Name</label>
                                <input
                                    type="text"
                                    required
                                    autoFocus
                                    placeholder="e.g. Architecture Specs"
                                    value={newFolder.name}
                                    onChange={e => setNewFolder({ ...newFolder, name: e.target.value })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Parent Folder</label>
                                <select
                                    value={newFolder.parent_folder || ''}
                                    onChange={e => setNewFolder({ ...newFolder, parent_folder: e.target.value ? Number(e.target.value) : null })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="">None (top level)</option>
                                    {folders.map(folder => (
                                        <option key={folder.id} value={folder.id}>{folder.path || folder.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                                <input
                                    type="text"
                                    placeholder="Optional description"
                                    value={newFolder.description}
                                    onChange={e => setNewFolder({ ...newFolder, description: e.target.value })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <button type="button" onClick={() => setShowNewFolderModal(false)} className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50">
                                    Cancel
                                </button>
                                <button type="submit" className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold">
                                    Create Folder
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal: Link Document to Project or Task */}
            {linkDoc && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setLinkDoc(null)}>
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-scale-in" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <Link2 size={17} className="text-[#3B54D6]" /> Link Document
                            </h3>
                            <button onClick={() => setLinkDoc(null)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <form onSubmit={handleSaveLink} className="p-5 space-y-4">
                            <p className="text-xs text-[#697180]">
                                <span className="font-semibold text-[#1B1F27]">{linkDoc.title}</span>
                                {linkDoc.linked_type && linkDoc.linked_title && (
                                    <span className="block mt-1">
                                        Current link: {linkDoc.linked_type === 'task' ? 'Task' : linkDoc.linked_type === 'project' ? 'Project' : linkDoc.linked_type} · {linkDoc.linked_title}
                                    </span>
                                )}
                            </p>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Link type</label>
                                <select
                                    value={linkForm.type}
                                    onChange={e => setLinkForm({
                                        ...linkForm,
                                        type: e.target.value,
                                        project_id: '', task_id: '', task_project: '',
                                    })}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="">No link</option>
                                    <option value="project">Project</option>
                                    <option value="task">Task</option>
                                </select>
                            </div>
                            {linkForm.type === 'project' && (
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">Project</label>
                                    <select
                                        required
                                        value={linkForm.project_id}
                                        onChange={e => setLinkForm({ ...linkForm, project_id: e.target.value })}
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        <option value="">Choose a project</option>
                                        {linkTargets.projects.map(project => (
                                            <option key={project.id} value={project.id}>
                                                {project.key ? `${project.key} · ` : ''}{project.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {linkForm.type === 'task' && (
                                <>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">Filter tasks by project (optional)</label>
                                        <select
                                            value={linkForm.task_project}
                                            onChange={e => setLinkForm({ ...linkForm, task_project: e.target.value, task_id: '' })}
                                            className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            <option value="">All projects</option>
                                            {linkTargets.projects.map(project => (
                                                <option key={project.id} value={project.id}>{project.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">Task</label>
                                        <select
                                            required
                                            value={linkForm.task_id}
                                            onChange={e => setLinkForm({ ...linkForm, task_id: e.target.value })}
                                            className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            <option value="">Choose a task</option>
                                            {linkTargets.tasks
                                                .filter(task => !linkForm.task_project || String(task.project_id) === String(linkForm.task_project))
                                                .map(task => (
                                                    <option key={task.id} value={task.id}>
                                                        {task.key ? `[${task.key}] ` : ''}{task.title} — {task.project_name}
                                                    </option>
                                                ))}
                                        </select>
                                    </div>
                                </>
                            )}
                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <button
                                    type="button"
                                    onClick={() => setLinkDoc(null)}
                                    className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold"
                                >
                                    Save Link
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal: Document Comments */}
            {commentDoc && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setCommentDoc(null)}>
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-lg overflow-hidden animate-scale-in" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b flex items-center justify-between bg-slate-50">
                            <h3 className="font-bold text-[#1B1F27] text-base flex items-center gap-2">
                                <MessageSquare size={16} className="text-[#3B54D6]" /> Comments: {commentDoc.title}
                            </h3>
                            <button onClick={() => setCommentDoc(null)} className="p-1 hover:bg-slate-200 rounded">
                                <X size={18} className="text-[#697180]" />
                            </button>
                        </div>
                        <div className="p-4 space-y-3">
                            <form onSubmit={handleAddDocComment} className="space-y-2">
                                <textarea
                                    rows={3}
                                    value={newCommentText}
                                    onChange={e => setNewCommentText(e.target.value)}
                                    placeholder="Write a comment..."
                                    className="w-full p-2 border border-[#E3E6EB] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <div className="flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={!newCommentText.trim()}
                                        className="px-3 py-1.5 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold disabled:opacity-50"
                                    >
                                        Add Comment
                                    </button>
                                </div>
                            </form>
                            <div className="max-h-64 overflow-y-auto space-y-2 border-t pt-3">
                                {commentsLoading ? (
                                    <p className="text-xs text-[#697180]">Loading comments...</p>
                                ) : docComments.length === 0 ? (
                                    <p className="text-xs text-[#697180] italic">No comments yet.</p>
                                ) : docComments.map(comment => (
                                    <div key={comment.id} className="p-2.5 rounded-lg bg-[#F6F7F9] border border-[#E3E6EB]">
                                        <div className="flex items-center justify-between text-[11px] text-[#697180]">
                                            <span className="font-semibold text-[#1B1F27]">{comment.user_details?.username || comment.author_email || 'User'}</span>
                                            <span>{new Date(comment.created_at).toLocaleString()}</span>
                                        </div>
                                        <p className="mt-1 text-xs text-[#1B1F27] whitespace-pre-line">{comment.text}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Document Permissions Modal */}
            {permDoc && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setPermDoc(null)}>
                    <div className="bg-white rounded-lg shadow-2xl w-full max-w-md p-6 space-y-4" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between border-b pb-3">
                            <h3 className="text-sm font-bold text-[#1B1F27] flex items-center gap-2">
                                <Shield size={16} className="text-[#3B54D6]" /> Permissions: {permDoc.title}
                            </h3>
                            <button onClick={() => setPermDoc(null)} className="text-slate-500 hover:text-slate-600"><X size={18} /></button>
                        </div>

                        <label className="flex items-center gap-2 cursor-pointer p-3 bg-slate-50 rounded-lg border">
                            <input
                                type="checkbox"
                                checked={permPublic}
                                onChange={e => setPermPublic(e.target.checked)}
                                className="rounded text-[#3B54D6]"
                            />
                            <div>
                                <p className="text-xs font-bold text-[#1B1F27]">Public to Workspace</p>
                                <p className="text-[11px] text-[#697180]">All team members can view and download this document.</p>
                            </div>
                        </label>

                        {!permPublic && (
                            <div>
                                <p className="text-xs font-bold text-[#697180] uppercase mb-2">Allowed Users</p>
                                <div className="max-h-48 overflow-y-auto border rounded-lg divide-y">
                                    {allUsers.map(u => {
                                        const checked = permUsers.includes(u.id);
                                        return (
                                            <label key={u.id} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 cursor-pointer text-xs">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => {
                                                        setPermUsers(prev => checked ? prev.filter(id => id !== u.id) : [...prev, u.id]);
                                                    }}
                                                    className="rounded text-[#3B54D6]"
                                                />
                                                <span className="font-semibold text-[#1B1F27]">{u.username}</span>
                                                <span className="text-[#697180]">({u.email})</span>
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="flex justify-end gap-2 pt-2 border-t">
                            <button type="button" onClick={() => setPermDoc(null)} className="px-4 py-2 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50">
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    try {
                                        const res = await api.patch(`/knowledge/documents/${permDoc.id}/`, {
                                            is_public: permPublic,
                                            allowed_users: permPublic ? [] : permUsers
                                        });
                                        setDocuments(prev => prev.map(d => d.id === permDoc.id ? res.data : d));
                                        setPermDoc(null);
                                        showToast('Document permissions updated!', 'success');
                                    } catch (err) {
                                        showToast('Failed to update permissions', 'error');
                                    }
                                }}
                                className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded-lg text-xs font-bold"
                            >
                                Save Permissions
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Knowledge;
