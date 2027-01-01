import { useState, useEffect } from 'react';
import {
    BookOpen, FileText, Folder as FolderIcon, Plus, Search, Pin, History,
    Edit3, Trash2, Download, Eye, Check, Clock, User, Upload, ChevronRight, X,
    FileCode, FileSpreadsheet, FileCheck, Shield, MessageSquare, Link2, ListTodo,
    ExternalLink
} from 'lucide-react';
import api from '../../services/api';
import CollaborativeWikiEditor from '../../components/CollaborativeWikiEditor';
import MarkdownContent from '../../components/MarkdownContent';
import RichTextEditor from '../../components/RichTextEditor';
import { SkeletonList } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/ConfirmModal';
import { DOCUMENT_CATEGORIES } from './constants';

const KnowledgeModals = ({ DOCUMENT_CATEGORIES, allUsers, commentDoc, commentsLoading, docComments, docVersions, documents, embedFiles, folders, handleAddDocComment, handleCreateFolder, handleDeleteTemplate, handleRestoreDocVersion, handleRestoreVersion, handleSaveLink, handleSaveTemplate, handleSaveWiki, handleUploadDoc, handleUploadNewVersion, handleUseTemplate, historyDoc, linkDoc, linkForm, linkTargets, loadingDocVersions, loadingVersions, newCommentText, newDoc, newFolder, openEditTemplate, openNewTemplate, pageVersions, permDoc, permPublic, permUsers, restoringVersionId, savingTemplate, selectedPage, setCommentDoc, setDocuments, setHistoryDoc, setLinkDoc, setLinkForm, setNewCommentText, setNewDoc, setNewFolder, setPermDoc, setPermPublic, setPermUsers, setShowNewFolderModal, setShowNewWikiModal, setShowTemplatesModal, setShowUploadModal, setShowVersionsModal, setTemplateForm, setUploadVersionDoc, setUploadVersionFile, setUploadVersionNote, setWikiForm, showNewFolderModal, showNewWikiModal, showTemplatesModal, showToast, showUploadModal, showVersionsModal, templateForm, templates, uploadVersionDoc, uploadVersionFile, uploadVersionNote, wikiForm }) => (
    <>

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
                                                    {!version.is_latest && version.file_url && historyDoc.can_manage && (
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
    </>
);

export default KnowledgeModals;
