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

const WikiTab = ({ activeTab, embedFiles, filteredWikiPages, handleDeleteWiki, handleLinkWikiProject, handleOpenVersions, handleSelectPage, handleTogglePin, isEditingWiki, linkTargets, loadingWiki, selectedPage, setIsEditingWiki, setSelectedPage, setWikiPages, setWikiSearch, wikiSearch }) => (
    <>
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
    </>
);

export default WikiTab;
