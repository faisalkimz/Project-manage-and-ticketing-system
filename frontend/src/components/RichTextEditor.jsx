import React, { useRef, useState } from 'react';
import {
    Bold, Italic, Code, List, Eye, Edit3, AtSign, Link as LinkIcon,
    Heading2, Table as TableIcon, Paperclip
} from 'lucide-react';
import MarkdownContent from './MarkdownContent';

const TABLE_TEMPLATE = [
    '| Column 1 | Column 2 | Column 3 |',
    '| --- | --- | --- |',
    '| Cell 1 | Cell 2 | Cell 3 |',
    '| Cell 4 | Cell 5 | Cell 6 |',
].join('\n');

const RichTextEditor = ({
    value = '',
    onChange,
    placeholder = 'Add a detailed description (Markdown supported)...',
    members = [],
    files = [],
    minHeight = '110px',
    emptyText = 'No content yet.'
}) => {
    const [mode, setMode] = useState('edit'); // 'edit' | 'preview'
    const [showMentionPicker, setShowMentionPicker] = useState(false);
    const [showEmbedPicker, setShowEmbedPicker] = useState(false);
    const textareaRef = useRef(null);

    const insertFormatting = (prefix, suffix = '') => {
        const textarea = textareaRef.current;
        if (!textarea) {
            onChange(value + prefix + suffix);
            return;
        }
        const start = textarea.selectionStart || 0;
        const end = textarea.selectionEnd || 0;
        const selected = value.substring(start, end);
        const replacement = prefix + (selected || 'text') + suffix;
        const newValue = value.substring(0, start) + replacement + value.substring(end);
        onChange(newValue);
    };

    const insertBlock = (snippet) => {
        const textarea = textareaRef.current;
        const start = textarea?.selectionStart ?? value.length;
        const end = textarea?.selectionEnd ?? value.length;
        const before = value.substring(0, start);
        const after = value.substring(end);
        const leading = before && !before.endsWith('\n') ? '\n\n' : '';
        const trailing = after && !after.startsWith('\n') ? '\n\n' : '';
        onChange(before + leading + snippet + trailing + after);
    };

    const insertMention = (username) => {
        insertBlock(`@${username} `);
        setShowMentionPicker(false);
    };

    const insertEmbed = (file) => {
        insertBlock(`{{file:${file.id}}}`);
        setShowEmbedPicker(false);
    };

    return (
        <div className="border border-[#E3E6EB] rounded-md overflow-hidden bg-white focus-within:border-[#3B54D6] transition-colors">
            {/* Toolbar */}
            <div className="flex items-center justify-between p-1.5 bg-[#FBFBFC] border-b border-[#E3E6EB] text-xs">
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => insertFormatting('**', '**')}
                        className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#4B5563]"
                        title="Bold (**text**)"
                    >
                        <Bold size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={() => insertFormatting('*', '*')}
                        className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#4B5563]"
                        title="Italic (*text*)"
                    >
                        <Italic size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={() => insertFormatting('`', '`')}
                        className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#4B5563]"
                        title="Inline Code (`code`)"
                    >
                        <Code size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={() => insertFormatting('```\n', '\n```')}
                        className="px-1.5 py-0.5 hover:bg-[#EEF0F4] rounded text-[11px] font-mono text-[#4B5563]"
                        title="Code Block"
                    >
                        &lt;/&gt;
                    </button>
                    <button
                        type="button"
                        onClick={() => insertFormatting('\n- ')}
                        className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#4B5563]"
                        title="Bullet List (- item)"
                    >
                        <List size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={() => insertFormatting('\n## ')}
                        className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#4B5563]"
                        title="Heading (## text)"
                    >
                        <Heading2 size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={() => insertBlock(TABLE_TEMPLATE)}
                        className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#4B5563]"
                        title="Insert table"
                    >
                        <TableIcon size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={() => insertFormatting('[', '](https://)')}
                        className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#4B5563]"
                        title="Link ([text](url))"
                    >
                        <LinkIcon size={13} />
                    </button>
                    <div className="h-4 w-px bg-[#E3E6EB] mx-1" />
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => { setShowEmbedPicker(!showEmbedPicker); setShowMentionPicker(false); }}
                            className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#4B5563]"
                            title="Embed a document file"
                        >
                            <Paperclip size={13} />
                        </button>
                        {showEmbedPicker && (
                            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-[#E3E6EB] shadow-lg rounded-md py-1 z-30 max-h-60 overflow-y-auto">
                                <span className="text-[10px] uppercase font-bold text-[#697180] px-3 py-1 block">Embed file</span>
                                {files.length === 0 ? (
                                    <p className="px-3 py-2 text-xs text-[#697180]">Upload a document first.</p>
                                ) : files.map((file) => (
                                    <button
                                        key={file.id}
                                        type="button"
                                        onClick={() => insertEmbed(file)}
                                        className="w-full text-left px-3 py-1.5 text-xs text-[#1B1F27] hover:bg-[#F6F7F9] flex items-center gap-2"
                                    >
                                        <Paperclip size={12} className="text-[#3B54D6] shrink-0" />
                                        <span className="truncate flex-1">{file.title}</span>
                                        <span className="text-[10px] text-[#697180] shrink-0">v{file.version || 1}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => { setShowMentionPicker(!showMentionPicker); setShowEmbedPicker(false); }}
                            className="p-1.5 hover:bg-[#EEF0F4] rounded text-[#3B54D6] flex items-center gap-1 font-bold"
                            title="@Mention user"
                        >
                            <AtSign size={13} />
                        </button>
                        {showMentionPicker && members.length > 0 && (
                            <div className="absolute left-0 top-full mt-1 w-44 bg-white border border-[#E3E6EB] shadow-lg rounded-md py-1 z-30">
                                <span className="text-[10px] uppercase font-bold text-[#697180] px-3 py-1 block">Mention user</span>
                                {members.map((m, i) => (
                                    <button
                                        key={i}
                                        type="button"
                                        onClick={() => insertMention(m.username)}
                                        className="w-full text-left px-3 py-1.5 text-xs text-[#1B1F27] hover:bg-[#F6F7F9] flex items-center gap-1.5"
                                    >
                                        <span className="w-4 h-4 rounded-full bg-[#3B54D6] text-white text-[9px] font-bold flex items-center justify-center">
                                            {m.username[0].toUpperCase()}
                                        </span>
                                        <span>@{m.username}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex bg-[#EEF0F4] p-0.5 rounded">
                    <button
                        type="button"
                        onClick={() => setMode('edit')}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all flex items-center gap-1 ${mode === 'edit' ? 'bg-white text-[#3B54D6] shadow-xs' : 'text-[#697180]'}`}
                    >
                        <Edit3 size={11} /> Edit
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('preview')}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all flex items-center gap-1 ${mode === 'preview' ? 'bg-white text-[#3B54D6] shadow-xs' : 'text-[#697180]'}`}
                    >
                        <Eye size={11} /> Preview
                    </button>
                </div>
            </div>

            {/* Content Area */}
            {mode === 'edit' ? (
                <textarea
                    ref={textareaRef}
                    id="rich-text-textarea"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                    className="w-full p-3 text-sm text-[#1B1F27] outline-none resize-y bg-white font-sans"
                    style={{ minHeight }}
                />
            ) : (
                <div
                    className="p-3 overflow-y-auto bg-white custom-scrollbar"
                    style={{ minHeight }}
                >
                    <MarkdownContent text={value} files={files} emptyText={emptyText} />
                </div>
            )}
        </div>
    );
};

export default RichTextEditor;

