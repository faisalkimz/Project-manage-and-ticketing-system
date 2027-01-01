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

const DocumentsTab = ({ activeTab, docSearch, documents, filteredDocs, folders, handleDeleteDoc, handleExportDocPdf, handleMoveDoc, loadingDocs, openDocComments, openDocVersions, openLinkDoc, openNewFolder, openUploadVersion, renderFolderTree, rootFolders, setDocSearch, setPermDoc, setPermPublic, setPermUsers, setShowUploadModal }) => (
    <>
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
                                        {doc.can_manage && (
                                            <button
                                                onClick={() => openUploadVersion(doc)}
                                                title="Upload new version"
                                                className="px-2.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1 transition-colors"
                                            >
                                                <Upload size={13} /> v{(doc.version || 1) + 1}
                                            </button>
                                        )}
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
    </>
);

export default DocumentsTab;
