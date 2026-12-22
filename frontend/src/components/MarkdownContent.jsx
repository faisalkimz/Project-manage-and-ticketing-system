import React from 'react';
import { Check, Download, FileText } from 'lucide-react';

const SAFE_URL = /^(https?:\/\/|mailto:|\/(?!\/)|#)/i;

const safeUrl = (raw) => {
    const url = (raw || '').trim();
    return SAFE_URL.test(url) ? url : '';
};

const findFile = (files, id) => {
    if (Array.isArray(files)) {
        return files.find((file) => String(file.id) === String(id)) || null;
    }
    if (files && typeof files === 'object') {
        return files[String(id)] || null;
    }
    return null;
};

const isImageFile = (file) => {
    const type = (file.file_type || '').toLowerCase();
    const url = (file.file_url || file.file || '').split('?')[0].toLowerCase();
    return type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/.test(url);
};

const EmbeddedFile = ({ id, files, inline = false }) => {
    const file = findFile(files, id);
    if (!file || !file.file_url) {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-dashed border-[#E3E6EB] text-xs text-[#697180] align-middle">
                <FileText size={12} /> File unavailable
            </span>
        );
    }
    const title = file.title || `File ${id}`;
    const image = isImageFile(file);
    if (inline) {
        if (image) {
            return (
                <img
                    src={file.file_url}
                    alt={title}
                    className="inline-block max-h-24 align-middle rounded border border-[#E3E6EB] mx-1"
                />
            );
        }
        return (
            <a
                href={file.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#3B54D6] underline align-middle"
            >
                <FileText size={12} /> {title}
            </a>
        );
    }
    if (image) {
        return (
            <figure className="my-3 border border-[#E3E6EB] rounded-lg bg-[#FBFBFC] p-3 space-y-2">
                <img
                    src={file.file_url}
                    alt={title}
                    className="max-w-full rounded-md border border-[#E3E6EB] bg-white"
                />
                <figcaption className="flex items-center justify-between gap-2 text-xs text-[#697180]">
                    <span className="font-semibold text-[#1B1F27] truncate">{title}</span>
                    <a
                        href={file.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#3B54D6] font-semibold hover:underline shrink-0"
                    >
                        <Download size={12} /> Download
                    </a>
                </figcaption>
            </figure>
        );
    }
    return (
        <div className="my-3 border border-[#E3E6EB] rounded-lg bg-[#FBFBFC] p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#3B54D6] flex items-center justify-center shrink-0">
                <FileText size={17} />
            </div>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#1B1F27] truncate">{title}</p>
                <p className="text-[11px] text-[#697180]">
                    {file.file_type || 'File'} · {Math.max(1, Math.round((file.file_size || 0) / 1024))} KB
                    {file.version ? ` · v${file.version}` : ''}
                </p>
            </div>
            <a
                href={file.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 bg-white border border-[#E3E6EB] hover:border-[#3B54D6] rounded-lg text-xs font-bold text-[#3B54D6] flex items-center gap-1 shrink-0"
            >
                <Download size={12} /> Download
            </a>
        </div>
    );
};

const renderPlain = (text, keyPrefix) => {
    const nodes = [];
    const mentionRe = /@([a-zA-Z0-9_.-]+)/g;
    let last = 0;
    let index = 0;
    let match;
    while ((match = mentionRe.exec(text)) !== null) {
        if (match.index > last) {
            nodes.push(text.slice(last, match.index));
        }
        nodes.push(
            <span
                key={`${keyPrefix}-mention-${index++}`}
                className="bg-[#EAEDFB] text-[#3B54D6] font-bold px-1.5 py-0.5 rounded text-xs"
            >
                @{match[1]}
            </span>,
        );
        last = mentionRe.lastIndex;
    }
    if (last < text.length) nodes.push(text.slice(last));
    return nodes;
};

const INLINE_RE = /(\{\{file:(\d+)(?:\|[^}]*)?\}\}|!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|~~([^~]+)~~)/;

const renderInline = (text, files, keyPrefix = 'inline') => {
    if (!text) return null;
    const nodes = [];
    let last = 0;
    let index = 0;
    let match;
    const regex = new RegExp(INLINE_RE.source, 'g');
    while ((match = regex.exec(text)) !== null) {
        if (match.index > last) {
            nodes.push(...renderPlain(text.slice(last, match.index), `${keyPrefix}-${index++}`));
        }
        const key = `${keyPrefix}-${index++}`;
        if (match[1].startsWith('{{file:')) {
            nodes.push(<EmbeddedFile key={key} id={match[2]} files={files} inline />);
        } else if (match[3] !== undefined) {
            const url = safeUrl(match[4]);
            nodes.push(
                url ? (
                    <img
                        key={key}
                        src={url}
                        alt={match[3]}
                        className="max-w-full rounded-lg border border-[#E3E6EB] my-2"
                    />
                ) : <span key={key}>{match[3]}</span>,
            );
        } else if (match[5] !== undefined) {
            const url = safeUrl(match[6]);
            const content = renderInline(match[5], files, key);
            nodes.push(
                url ? (
                    <a
                        key={key}
                        href={url}
                        target={/^https?:/i.test(url) ? '_blank' : undefined}
                        rel="noopener noreferrer"
                        className="text-[#3B54D6] underline hover:text-[#2E42B4]"
                    >
                        {content}
                    </a>
                ) : <span key={key}>{content}</span>,
            );
        } else if (match[7] !== undefined) {
            nodes.push(
                <code key={key} className="bg-[#14181D0F] px-1.5 py-0.5 rounded font-mono text-xs text-[#E5493A]">
                    {match[7]}
                </code>,
            );
        } else if (match[8] !== undefined) {
            nodes.push(<strong key={key}>{renderInline(match[8], files, key)}</strong>);
        } else if (match[9] !== undefined) {
            nodes.push(<em key={key}>{renderInline(match[9], files, key)}</em>);
        } else if (match[10] !== undefined) {
            nodes.push(<del key={key} className="line-through text-[#697180]">{renderInline(match[10], files, key)}</del>);
        }
        last = match.index + match[0].length;
    }
    if (last < text.length) {
        nodes.push(...renderPlain(text.slice(last), `${keyPrefix}-${index++}`));
    }
    return nodes;
};

const parseTableRow = (line) => (
    line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
);

const isTableSeparator = (line) => {
    if (!line || !line.includes('|')) return false;
    const cells = parseTableRow(line);
    return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
};

const isBlockStart = (lines, index) => {
    const line = lines[index] || '';
    if (/^```/.test(line)) return true;
    if (/^#{1,6}\s+/.test(line)) return true;
    if (/^\{\{file:\d+(?:\|[^}]*)?\}\}$/.test(line.trim())) return true;
    if (/^\s*[-*+]\s+/.test(line)) return true;
    if (/^\s*\d+\.\s+/.test(line)) return true;
    if (/^\s*>\s?/.test(line)) return true;
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) return true;
    if (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
        return true;
    }
    return false;
};

const headingClasses = {
    1: 'text-2xl font-bold mt-4 mb-2 text-[#1B1F27]',
    2: 'text-xl font-bold mt-4 mb-2 text-[#1B1F27]',
    3: 'text-lg font-semibold mt-3 mb-1.5 text-[#1B1F27]',
    4: 'text-base font-semibold mt-3 mb-1 text-[#1B1F27]',
    5: 'text-sm font-semibold mt-2 mb-1 text-[#1B1F27]',
    6: 'text-xs font-bold uppercase tracking-wide mt-2 mb-1 text-[#697180]',
};

const MarkdownContent = ({ text = '', files = [], className = '', emptyText = 'No content yet.' }) => {
    if (!String(text || '').trim()) {
        return <p className={`text-sm text-[#697180] italic ${className}`}>{emptyText}</p>;
    }
    const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) {
            i += 1;
            continue;
        }

        const fence = line.match(/^```(\w+)?\s*$/);
        if (fence) {
            i += 1;
            const codeLines = [];
            while (i < lines.length && !/^```\s*$/.test(lines[i])) {
                codeLines.push(lines[i]);
                i += 1;
            }
            if (i < lines.length) i += 1;
            blocks.push(
                <pre
                    key={`block-${key++}`}
                    className="bg-[#14181D0F] p-3 rounded font-mono text-xs my-3 overflow-x-auto whitespace-pre"
                >
                    <code>{codeLines.join('\n')}</code>
                </pre>,
            );
            continue;
        }

        const embed = line.trim().match(/^\{\{file:(\d+)(?:\|[^}]*)?\}\}$/);
        if (embed) {
            blocks.push(<EmbeddedFile key={`block-${key++}`} id={embed[1]} files={files} />);
            i += 1;
            continue;
        }

        const heading = line.match(/^(#{1,6})\s+(.*)$/);
        if (heading) {
            const level = heading[1].length;
            const Tag = `h${level}`;
            blocks.push(
                <Tag key={`block-${key++}`} className={headingClasses[level]}>
                    {renderInline(heading[2], files, `h${level}-${key}`)}
                </Tag>,
            );
            i += 1;
            continue;
        }

        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
            blocks.push(<hr key={`block-${key++}`} className="border-[#E3E6EB] my-4" />);
            i += 1;
            continue;
        }

        if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            const header = parseTableRow(line);
            const align = parseTableRow(lines[i + 1]).map((cell) => (
                cell.startsWith(':') && cell.endsWith(':') ? 'center'
                    : cell.endsWith(':') ? 'right'
                        : cell.startsWith(':') ? 'left' : undefined
            ));
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
                rows.push(parseTableRow(lines[i]));
                i += 1;
            }
            const tableKey = `block-${key++}`;
            blocks.push(
                <div key={tableKey} className="my-3 overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr className="bg-[#F6F7F9]">
                                {header.map((cell, cellIndex) => (
                                    <th
                                        key={cellIndex}
                                        style={{ textAlign: align[cellIndex] }}
                                        className="border border-[#E3E6EB] px-3 py-2 text-left font-semibold text-[#1B1F27]"
                                    >
                                        {renderInline(cell, files, `${tableKey}-h${cellIndex}`)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, rowIndex) => (
                                <tr key={rowIndex} className="align-top">
                                    {header.map((_, cellIndex) => (
                                        <td
                                            key={cellIndex}
                                            style={{ textAlign: align[cellIndex] }}
                                            className="border border-[#E3E6EB] px-3 py-2 text-[#1B1F27]"
                                        >
                                            {renderInline(row[cellIndex] || '', files, `${tableKey}-r${rowIndex}c${cellIndex}`)}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>,
            );
            continue;
        }

        if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[i])) {
                const itemMatch = lines[i].match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
                items.push({ checked: itemMatch[1].toLowerCase() === 'x', text: itemMatch[2] });
                i += 1;
            }
            const listKey = `block-${key++}`;
            blocks.push(
                <ul key={listKey} className="space-y-1 my-2 list-none">
                    {items.map((item, itemIndex) => (
                        <li key={itemIndex} className="flex items-start gap-2">
                            <span
                                className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${item.checked ? 'bg-[#3B54D6] border-[#3B54D6] text-white' : 'border-[#C9CED8] bg-white text-transparent'}`}
                            >
                                <Check size={11} />
                            </span>
                            <span className={item.checked ? 'line-through text-[#697180]' : ''}>
                                {renderInline(item.text, files, `${listKey}-${itemIndex}`)}
                            </span>
                        </li>
                    ))}
                </ul>,
            );
            continue;
        }

        if (/^\s*[-*+]\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
                items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
                i += 1;
            }
            const listKey = `block-${key++}`;
            blocks.push(
                <ul key={listKey} className="list-disc ml-5 space-y-1 my-2">
                    {items.map((item, itemIndex) => (
                        <li key={itemIndex} className="pl-1">
                            {renderInline(item, files, `${listKey}-${itemIndex}`)}
                        </li>
                    ))}
                </ul>,
            );
            continue;
        }

        if (/^\s*\d+\.\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
                items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
                i += 1;
            }
            const listKey = `block-${key++}`;
            blocks.push(
                <ol key={listKey} className="list-decimal ml-5 space-y-1 my-2">
                    {items.map((item, itemIndex) => (
                        <li key={itemIndex} className="pl-1">
                            {renderInline(item, files, `${listKey}-${itemIndex}`)}
                        </li>
                    ))}
                </ol>,
            );
            continue;
        }

        if (/^\s*>\s?/.test(line)) {
            const quoteLines = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
                i += 1;
            }
            const quoteKey = `block-${key++}`;
            blocks.push(
                <blockquote
                    key={quoteKey}
                    className="border-l-4 border-[#3B54D6] bg-blue-50/50 pl-3 pr-2 py-2 my-3 rounded-r text-[#4B5563]"
                >
                    {quoteLines.map((quoteLine, lineIndex) => (
                        <React.Fragment key={lineIndex}>
                            {lineIndex > 0 && <br />}
                            {renderInline(quoteLine, files, `${quoteKey}-${lineIndex}`)}
                        </React.Fragment>
                    ))}
                </blockquote>,
            );
            continue;
        }

        const paragraphLines = [];
        while (i < lines.length && lines[i].trim() && !isBlockStart(lines, i)) {
            paragraphLines.push(lines[i]);
            i += 1;
        }
        if (paragraphLines.length === 0) {
            paragraphLines.push(lines[i]);
            i += 1;
        }
        const paragraphKey = `block-${key++}`;
        blocks.push(
            <p key={paragraphKey} className="my-2 whitespace-pre-line">
                {paragraphLines.map((paragraphLine, lineIndex) => (
                    <React.Fragment key={lineIndex}>
                        {lineIndex > 0 && <br />}
                        {renderInline(paragraphLine, files, `${paragraphKey}-${lineIndex}`)}
                    </React.Fragment>
                ))}
            </p>,
        );
    }

    return <div className={`text-sm text-[#1B1F27] leading-relaxed ${className}`}>{blocks}</div>;
};

export default MarkdownContent;
