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
import { DOCUMENT_CATEGORIES } from './knowledge/constants';
import WikiTab from './knowledge/WikiTab';
import DocumentsTab from './knowledge/DocumentsTab';
import KnowledgeModals from './knowledge/KnowledgeModals';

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
                                        ({folder.document_count ?? 0} docs{subfolderCount(folder) > 0 ? `, ${subfolderCount(folder)} subfolders` : ''})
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
                    <div className="w-10 h-10 rounded-lg bg-[#3B54D6] flex items-center justify-center text-white">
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
                <WikiTab activeTab={activeTab} embedFiles={embedFiles} filteredWikiPages={filteredWikiPages} handleDeleteWiki={handleDeleteWiki} handleLinkWikiProject={handleLinkWikiProject} handleOpenVersions={handleOpenVersions} handleSelectPage={handleSelectPage} handleTogglePin={handleTogglePin} isEditingWiki={isEditingWiki} linkTargets={linkTargets} loadingWiki={loadingWiki} selectedPage={selectedPage} setIsEditingWiki={setIsEditingWiki} setSelectedPage={setSelectedPage} setWikiPages={setWikiPages} setWikiSearch={setWikiSearch} wikiSearch={wikiSearch} />
            )}

            {/* TAB 2: DOCUMENTS VAULT */}
            {activeTab === 'documents' && (
                <DocumentsTab activeTab={activeTab} docSearch={docSearch} documents={documents} filteredDocs={filteredDocs} folders={folders} handleDeleteDoc={handleDeleteDoc} handleExportDocPdf={handleExportDocPdf} handleMoveDoc={handleMoveDoc} loadingDocs={loadingDocs} openDocComments={openDocComments} openDocVersions={openDocVersions} openLinkDoc={openLinkDoc} openNewFolder={openNewFolder} openUploadVersion={openUploadVersion} renderFolderTree={renderFolderTree} rootFolders={rootFolders} setDocSearch={setDocSearch} setPermDoc={setPermDoc} setPermPublic={setPermPublic} setPermUsers={setPermUsers} setShowUploadModal={setShowUploadModal} />
            )}
            <KnowledgeModals DOCUMENT_CATEGORIES={DOCUMENT_CATEGORIES} allUsers={allUsers} commentDoc={commentDoc} commentsLoading={commentsLoading} docComments={docComments} docVersions={docVersions} documents={documents} embedFiles={embedFiles} folders={folders} handleAddDocComment={handleAddDocComment} handleCreateFolder={handleCreateFolder} handleDeleteTemplate={handleDeleteTemplate} handleRestoreDocVersion={handleRestoreDocVersion} handleRestoreVersion={handleRestoreVersion} handleSaveLink={handleSaveLink} handleSaveTemplate={handleSaveTemplate} handleSaveWiki={handleSaveWiki} handleUploadDoc={handleUploadDoc} handleUploadNewVersion={handleUploadNewVersion} handleUseTemplate={handleUseTemplate} historyDoc={historyDoc} linkDoc={linkDoc} linkForm={linkForm} linkTargets={linkTargets} loadingDocVersions={loadingDocVersions} loadingVersions={loadingVersions} newCommentText={newCommentText} newDoc={newDoc} newFolder={newFolder} openEditTemplate={openEditTemplate} openNewTemplate={openNewTemplate} pageVersions={pageVersions} permDoc={permDoc} permPublic={permPublic} permUsers={permUsers} restoringVersionId={restoringVersionId} savingTemplate={savingTemplate} selectedPage={selectedPage} setCommentDoc={setCommentDoc} setDocuments={setDocuments} setHistoryDoc={setHistoryDoc} setLinkDoc={setLinkDoc} setLinkForm={setLinkForm} setNewCommentText={setNewCommentText} setNewDoc={setNewDoc} setNewFolder={setNewFolder} setPermDoc={setPermDoc} setPermPublic={setPermPublic} setPermUsers={setPermUsers} setShowNewFolderModal={setShowNewFolderModal} setShowNewWikiModal={setShowNewWikiModal} setShowTemplatesModal={setShowTemplatesModal} setShowUploadModal={setShowUploadModal} setShowVersionsModal={setShowVersionsModal} setTemplateForm={setTemplateForm} setUploadVersionDoc={setUploadVersionDoc} setUploadVersionFile={setUploadVersionFile} setUploadVersionNote={setUploadVersionNote} setWikiForm={setWikiForm} showNewFolderModal={showNewFolderModal} showNewWikiModal={showNewWikiModal} showTemplatesModal={showTemplatesModal} showToast={showToast} showUploadModal={showUploadModal} showVersionsModal={showVersionsModal} templateForm={templateForm} templates={templates} uploadVersionDoc={uploadVersionDoc} uploadVersionFile={uploadVersionFile} uploadVersionNote={uploadVersionNote} wikiForm={wikiForm} />
        </div>
    );
};

export default Knowledge;
