import { useEffect, useRef, useState } from 'react';
import {
    MousePointer2, Pencil, Square, Circle, ArrowUpRight, Type, StickyNote,
    Undo2, Redo2, Trash2, Eraser, Loader2,
} from 'lucide-react';
import api from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';

const WIDTH = 1600;
const HEIGHT = 1000;
const INK_COLORS = ['#1B1F27', '#3B54D6', '#2F9E63', '#C24734', '#B7791F'];
const NOTE_COLORS = ['#FDE68A', '#BFDBFE', '#BBF7D0', '#FECACA', '#E9D5FF'];

const newId = () => `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const wrapText = (text, maxChars) => {
    const lines = [];
    String(text || '').split('\n').forEach((raw) => {
        if (raw.length <= maxChars) {
            lines.push(raw);
            return;
        }
        let line = '';
        raw.split(' ').forEach((word) => {
            if (!line) {
                line = word.slice(0, maxChars);
                while (word.length > maxChars) {
                    lines.push(word.slice(0, maxChars));
                    word = word.slice(maxChars);
                }
                if (word) line = word;
                return;
            }
            if ((line + ' ' + word).length <= maxChars) {
                line += ' ' + word;
            } else {
                lines.push(line);
                line = word.slice(0, maxChars);
            }
        });
        lines.push(line);
    });
    return lines.slice(0, 8);
};

const shapesEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function shapeBounds(shape) {
    if (shape.type === 'pen') {
        const xs = shape.points.map((p) => p[0]);
        const ys = shape.points.map((p) => p[1]);
        const pad = (shape.strokeWidth || 2) / 2;
        return {
            x: Math.min(...xs) - pad,
            y: Math.min(...ys) - pad,
            w: Math.max(4, Math.max(...xs) - Math.min(...xs) + pad * 2),
            h: Math.max(4, Math.max(...ys) - Math.min(...ys) + pad * 2),
        };
    }
    if (shape.type === 'text') {
        const lines = String(shape.text || '').split('\n');
        const longest = Math.max(1, ...lines.map((line) => line.length));
        return {
            x: shape.x - 4,
            y: shape.y - 4,
            w: longest * (shape.fontSize || 18) * 0.62 + 10,
            h: lines.length * (shape.fontSize || 18) * 1.3 + 8,
        };
    }
    return {
        x: Math.min(shape.x, shape.x + shape.w),
        y: Math.min(shape.y, shape.y + shape.h),
        w: Math.abs(shape.w),
        h: Math.abs(shape.h),
    };
}

function WhiteboardShape({ shape, selected }) {
    const color = shape.color || '#1B1F27';
    const strokeWidth = shape.strokeWidth || 2;
    let body = null;

    if (shape.type === 'pen') {
        const points = shape.points.map((p) => `${p[0]},${p[1]}`).join(' ');
        body = (
            <g>
                <polyline
                    points={points}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={Math.max(14, strokeWidth + 10)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
                <polyline
                    points={points}
                    fill="none"
                    stroke={color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </g>
        );
    } else if (shape.type === 'rect') {
        body = (
            <rect
                x={Math.min(shape.x, shape.x + shape.w)}
                y={Math.min(shape.y, shape.y + shape.h)}
                width={Math.abs(shape.w)}
                height={Math.abs(shape.h)}
                rx={8}
                fill="transparent"
                stroke={color}
                strokeWidth={strokeWidth}
            />
        );
    } else if (shape.type === 'ellipse') {
        body = (
            <ellipse
                cx={shape.x + shape.w / 2}
                cy={shape.y + shape.h / 2}
                rx={Math.abs(shape.w) / 2}
                ry={Math.abs(shape.h) / 2}
                fill="transparent"
                stroke={color}
                strokeWidth={strokeWidth}
            />
        );
    } else if (shape.type === 'arrow') {
        const ex = shape.x + shape.w;
        const ey = shape.y + shape.h;
        const angle = Math.atan2(shape.h, shape.w);
        const head = 13;
        const p1 = [ex - head * Math.cos(angle - 0.45), ey - head * Math.sin(angle - 0.45)];
        const p2 = [ex - head * Math.cos(angle + 0.45), ey - head * Math.sin(angle + 0.45)];
        body = (
            <g>
                <line
                    x1={shape.x} y1={shape.y} x2={ex} y2={ey}
                    stroke="transparent" strokeWidth={14} strokeLinecap="round"
                />
                <line
                    x1={shape.x} y1={shape.y} x2={ex} y2={ey}
                    stroke={color} strokeWidth={strokeWidth} strokeLinecap="round"
                />
                <polygon
                    points={`${ex},${ey} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}`}
                    fill={color}
                />
            </g>
        );
    } else if (shape.type === 'text') {
        const fontSize = shape.fontSize || 18;
        const lines = String(shape.text || '').split('\n');
        const hitWidth = Math.max(1, ...lines.map((line) => line.length)) * fontSize * 0.62 + 12;
        const hitHeight = lines.length * fontSize * 1.3 + 8;
        body = (
            <g>
                <rect
                    x={shape.x - 4} y={shape.y - 4}
                    width={hitWidth} height={hitHeight}
                    fill="transparent"
                />
                <text
                    x={shape.x}
                    y={shape.y}
                    fill={color}
                    fontSize={fontSize}
                    fontWeight={500}
                    style={{ userSelect: 'none' }}
                >
                    {lines.map((line, i) => (
                        <tspan key={i} x={shape.x} dy={i === 0 ? fontSize : fontSize * 1.25}>
                            {line || ' '}
                        </tspan>
                    ))}
                </text>
            </g>
        );
    } else if (shape.type === 'note') {
        const lines = wrapText(shape.text || '', 21);
        body = (
            <g>
                <rect
                    x={shape.x} y={shape.y} width={shape.w} height={shape.h}
                    rx={4}
                    fill={color || '#FDE68A'}
                    stroke="#1B1F27" strokeOpacity={0.25} strokeWidth={1}
                />
                <text x={shape.x + 12} y={shape.y + 16} fill="#1B1F27" fontSize={13}>
                    {lines.map((line, i) => (
                        <tspan key={i} x={shape.x + 12} dy={i === 0 ? 0 : 17}>
                            {line || ' '}
                        </tspan>
                    ))}
                </text>
            </g>
        );
    }

    const bounds = shapeBounds(shape);
    return (
        <g data-shape-id={shape.id}>
            {body}
            {selected && (
                <rect
                    x={bounds.x} y={bounds.y} width={bounds.w} height={bounds.h}
                    fill="none" stroke="#3B54D6" strokeWidth={1.5}
                    strokeDasharray="6 4" pointerEvents="none"
                />
            )}
        </g>
    );
}

export function WhiteboardView({ project }) {
    const { confirm } = useConfirm();
    const projectId = project?.id;
    const svgRef = useRef(null);
    const dragRef = useRef(null);
    const draftRef = useRef(null);
    const editSnapshotRef = useRef(null);
    const loadedRef = useRef(false);
    const lastSavedRef = useRef('[]');

    const [shapes, setShapes] = useState([]);
    const [draft, setDraft] = useState(null);
    const [tool, setTool] = useState('select');
    const [color, setColor] = useState(INK_COLORS[0]);
    const [noteColor, setNoteColor] = useState(NOTE_COLORS[0]);
    const [selectedId, setSelectedId] = useState(null);
    const [history, setHistory] = useState([]);
    const [future, setFuture] = useState([]);
    const [canEdit, setCanEdit] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [saveState, setSaveState] = useState('saved');
    const [savedInfo, setSavedInfo] = useState({ updated_at: null, updated_by_username: '' });

    const selected = shapes.find((shape) => shape.id === selectedId) || null;
    const editingText = selected && (selected.type === 'text' || selected.type === 'note');

    useEffect(() => {
        loadedRef.current = false;
        setShapes([]);
        setDraft(null);
        setSelectedId(null);
        setHistory([]);
        setFuture([]);
        setTool('select');
        setSaveState('saved');
        setSavedInfo({ updated_at: null, updated_by_username: '' });
        setLoadError('');
        if (!projectId) return undefined;
        let active = true;
        setLoading(true);
        api.get(`/projects/projects/${projectId}/whiteboard/`)
            .then((res) => {
                if (!active) return;
                const rows = Array.isArray(res.data?.shapes) ? res.data.shapes : [];
                setShapes(rows);
                setCanEdit(Boolean(res.data?.can_edit));
                setSavedInfo({
                    updated_at: res.data?.updated_at || null,
                    updated_by_username: res.data?.updated_by_username || '',
                });
                lastSavedRef.current = JSON.stringify(rows);
                loadedRef.current = true;
            })
            .catch(() => {
                if (active) setLoadError('Could not load the whiteboard. Try again later.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [projectId]);

    useEffect(() => {
        if (!loadedRef.current || !canEdit) return undefined;
        const serialized = JSON.stringify(shapes);
        if (serialized === lastSavedRef.current) return undefined;
        setSaveState('dirty');
        const timer = setTimeout(async () => {
            setSaveState('saving');
            try {
                const res = await api.put(
                    `/projects/projects/${projectId}/whiteboard/`,
                    { shapes },
                );
                const stored = Array.isArray(res.data?.shapes) ? res.data.shapes : shapes;
                lastSavedRef.current = JSON.stringify(stored);
                setSavedInfo({
                    updated_at: res.data?.updated_at || null,
                    updated_by_username: res.data?.updated_by_username || '',
                });
                setSaveState('saved');
            } catch {
                setSaveState('error');
            }
        }, 800);
        return () => clearTimeout(timer);
    }, [shapes, projectId, canEdit]);

    const commitShapes = (next) => {
        setHistory((prev) => [...prev.slice(-49), shapes]);
        setFuture([]);
        setShapes(next);
    };

    const undo = () => {
        if (!history.length) return;
        setFuture((prev) => [shapes, ...prev].slice(0, 50));
        setShapes(history[history.length - 1]);
        setHistory((prev) => prev.slice(0, -1));
        setSelectedId(null);
    };

    const redo = () => {
        if (!future.length) return;
        setHistory((prev) => [...prev.slice(-49), shapes]);
        setShapes(future[0]);
        setFuture((prev) => prev.slice(1));
        setSelectedId(null);
    };

    const deleteSelected = () => {
        if (!selectedId || !canEdit) return;
        commitShapes(shapes.filter((shape) => shape.id !== selectedId));
        setSelectedId(null);
    };

    const clearBoard = async () => {
        if (!canEdit || !shapes.length) return;
        const ok = await confirm({
            title: 'Clear the whiteboard?',
            message: 'All shapes on this board will be removed.',
            confirmText: 'Clear board',
            isDanger: true,
        });
        if (!ok) return;
        commitShapes([]);
        setSelectedId(null);
    };

    const toPoint = (event) => {
        const svg = svgRef.current;
        if (!svg) return { x: 0, y: 0 };
        const point = svg.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const matrix = svg.getScreenCTM();
        if (!matrix) return { x: 0, y: 0 };
        const local = point.matrixTransform(matrix.inverse());
        return {
            x: Math.round(local.x * 100) / 100,
            y: Math.round(local.y * 100) / 100,
        };
    };

    const handlePointerDown = (event) => {
        if (!canEdit || loading || event.button !== 0) return;
        const point = toPoint(event);
        const target = event.target?.closest?.('[data-shape-id]');

        if (tool === 'select') {
            if (target) {
                const id = target.getAttribute('data-shape-id');
                setSelectedId(id);
                dragRef.current = { id, start: point, snapshot: shapes, moved: false };
                svgRef.current?.setPointerCapture?.(event.pointerId);
                event.preventDefault();
            } else {
                setSelectedId(null);
            }
            return;
        }

        if (tool === 'text') {
            const shape = {
                id: newId(), type: 'text', x: point.x, y: point.y,
                text: 'Text', fontSize: 18, color, strokeWidth: 2,
            };
            commitShapes([...shapes, shape]);
            setSelectedId(shape.id);
            setTool('select');
            return;
        }

        if (tool === 'note') {
            const shape = {
                id: newId(), type: 'note', x: point.x - 90, y: point.y - 55,
                w: 180, h: 110, text: 'Note', color: noteColor,
            };
            commitShapes([...shapes, shape]);
            setSelectedId(shape.id);
            setTool('select');
            return;
        }

        svgRef.current?.setPointerCapture?.(event.pointerId);
        if (tool === 'pen') {
            const next = {
                id: newId(), type: 'pen', color, strokeWidth: 2,
                points: [[point.x, point.y], [point.x + 0.1, point.y + 0.1]],
            };
            draftRef.current = next;
            setDraft(next);
        } else {
            const next = {
                id: newId(), type: tool, x: point.x, y: point.y,
                w: 0, h: 0, color, strokeWidth: 2,
            };
            draftRef.current = next;
            setDraft(next);
        }
    };

    const handlePointerMove = (event) => {
        const point = toPoint(event);
        if (dragRef.current) {
            const { id, start, snapshot } = dragRef.current;
            const dx = point.x - start.x;
            const dy = point.y - start.y;
            if (Math.abs(dx) + Math.abs(dy) > 1) dragRef.current.moved = true;
            setShapes(snapshot.map((shape) => {
                if (shape.id !== id) return shape;
                if (shape.type === 'pen') {
                    return {
                        ...shape,
                        points: shape.points.map((p) => [p[0] + dx, p[1] + dy]),
                    };
                }
                return { ...shape, x: shape.x + dx, y: shape.y + dy };
            }));
            return;
        }
        if (!draftRef.current) return;
        const current = draftRef.current;
        if (current.type === 'pen') {
            const last = current.points[current.points.length - 1];
            if (Math.hypot(point.x - last[0], point.y - last[1]) < 3) return;
            if (current.points.length >= 2000) return;
            const next = { ...current, points: [...current.points, [point.x, point.y]] };
            draftRef.current = next;
            setDraft(next);
        } else {
            const next = { ...current, w: point.x - current.x, h: point.y - current.y };
            draftRef.current = next;
            setDraft(next);
        }
    };

    const finishPointer = (event) => {
        if (dragRef.current) {
            if (dragRef.current.moved) {
                setHistory((prev) => [...prev.slice(-49), dragRef.current.snapshot]);
                setFuture([]);
            }
            dragRef.current = null;
            try { svgRef.current?.releasePointerCapture?.(event.pointerId); } catch { /* ignore */ }
            return;
        }
        if (!draftRef.current) return;
        const drawn = draftRef.current;
        draftRef.current = null;
        setDraft(null);
        try { svgRef.current?.releasePointerCapture?.(event.pointerId); } catch { /* ignore */ }

        if (drawn.type === 'pen') {
            if (drawn.points.length >= 2) commitShapes([...shapes, drawn]);
            return;
        }
        if (drawn.type === 'arrow') {
            if (Math.hypot(drawn.w, drawn.h) >= 6) commitShapes([...shapes, drawn]);
            return;
        }
        if (Math.abs(drawn.w) >= 4 && Math.abs(drawn.h) >= 4) {
            commitShapes([...shapes, {
                ...drawn,
                x: Math.min(drawn.x, drawn.x + drawn.w),
                y: Math.min(drawn.y, drawn.y + drawn.h),
                w: Math.abs(drawn.w),
                h: Math.abs(drawn.h),
            }]);
        }
    };

    const handleColor = (value) => {
        if (selected && canEdit) {
            commitShapes(shapes.map((shape) => (
                shape.id === selected.id ? { ...shape, color: value } : shape
            )));
        }
        if (tool === 'note') setNoteColor(value);
        else setColor(value);
    };

    const updateSelectedText = (value) => {
        setShapes((prev) => prev.map((shape) => (
            shape.id === selectedId ? { ...shape, text: value } : shape
        )));
    };

    const finishTextEdit = () => {
        const snapshot = editSnapshotRef.current;
        editSnapshotRef.current = null;
        if (snapshot && !shapesEqual(snapshot, shapes)) {
            setHistory((prev) => [...prev.slice(-49), snapshot]);
            setFuture([]);
        }
    };

    useEffect(() => {
        const onKeyDown = (event) => {
            const tag = (event.target?.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || event.target?.isContentEditable) return;
            if (!canEdit) return;
            if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
                event.preventDefault();
                commitShapes(shapes.filter((shape) => shape.id !== selectedId));
                setSelectedId(null);
            } else if (event.key === 'Escape') {
                setSelectedId(null);
                draftRef.current = null;
                setDraft(null);
            } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                if (event.shiftKey) redo();
                else undo();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    const tools = [
        { key: 'select', label: 'Select and move', icon: MousePointer2 },
        { key: 'pen', label: 'Draw freehand', icon: Pencil },
        { key: 'rect', label: 'Rectangle', icon: Square },
        { key: 'ellipse', label: 'Ellipse', icon: Circle },
        { key: 'arrow', label: 'Arrow', icon: ArrowUpRight },
        { key: 'text', label: 'Text', icon: Type },
        { key: 'note', label: 'Sticky note', icon: StickyNote },
    ];
    const palette = tool === 'note' ? NOTE_COLORS : INK_COLORS;
    const activeColor = tool === 'note' ? noteColor : color;

    const saveLabel = saveState === 'saving' ? 'Saving...'
        : saveState === 'dirty' ? 'Unsaved changes'
        : saveState === 'error' ? 'Could not save. Change the board to try again.'
        : 'All changes saved';
    const updatedLabel = savedInfo.updated_at
        ? `Last saved ${new Date(savedInfo.updated_at).toLocaleString()}${savedInfo.updated_by_username ? ` by ${savedInfo.updated_by_username}` : ''}`
        : 'Not saved yet';

    return (
        <div className="flex-1 p-4 bg-white flex flex-col gap-3 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded border border-[#E3E6EB] bg-[#FBFBFC]" role="toolbar" aria-label="Whiteboard tools">
                    {tools.map(({ key, label, icon: Icon }) => (
                        <button
                            key={key}
                            type="button"
                            aria-label={label}
                            aria-pressed={tool === key}
                            title={label}
                            disabled={!canEdit}
                            onClick={() => { setTool(key); if (key === 'select') setSelectedId(selectedId); }}
                            className={`h-8 w-8 rounded flex items-center justify-center transition-colors disabled:opacity-40 ${tool === key ? 'bg-[#3B54D6] text-white' : 'text-[#4B5563] hover:bg-[#EAEDFB]'}`}
                        >
                            <Icon size={15} />
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-1 p-1 rounded border border-[#E3E6EB] bg-[#FBFBFC]" role="group" aria-label="Colour">
                    {palette.map((value) => (
                        <button
                            key={value}
                            type="button"
                            aria-label={`Colour ${value}`}
                            aria-pressed={activeColor === value}
                            title={value}
                            disabled={!canEdit}
                            onClick={() => handleColor(value)}
                            className={`h-6 w-6 rounded-full border-2 disabled:opacity-40 ${activeColor === value ? 'border-[#3B54D6]' : 'border-transparent'}`}
                            style={{ backgroundColor: value }}
                        />
                    ))}
                </div>

                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={undo}
                        disabled={!canEdit || !history.length}
                        title="Undo"
                        aria-label="Undo"
                        className="h-8 w-8 rounded border border-[#E3E6EB] flex items-center justify-center text-[#4B5563] hover:bg-[#F6F7F9] disabled:opacity-40"
                    >
                        <Undo2 size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={redo}
                        disabled={!canEdit || !future.length}
                        title="Redo"
                        aria-label="Redo"
                        className="h-8 w-8 rounded border border-[#E3E6EB] flex items-center justify-center text-[#4B5563] hover:bg-[#F6F7F9] disabled:opacity-40"
                    >
                        <Redo2 size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={deleteSelected}
                        disabled={!canEdit || !selectedId}
                        title="Delete selected shape"
                        aria-label="Delete selected shape"
                        className="h-8 w-8 rounded border border-[#E3E6EB] flex items-center justify-center text-[#C24734] hover:bg-[#FEF2F2] disabled:opacity-40"
                    >
                        <Trash2 size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={clearBoard}
                        disabled={!canEdit || !shapes.length}
                        title="Clear board"
                        aria-label="Clear board"
                        className="h-8 px-2 rounded border border-[#E3E6EB] flex items-center gap-1 text-[12px] font-semibold text-[#4B5563] hover:bg-[#F6F7F9] disabled:opacity-40"
                    >
                        <Eraser size={13} /> Clear
                    </button>
                </div>

                {editingText && canEdit && (
                    <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                        <label htmlFor="whiteboard-text" className="text-[11px] font-bold text-[#697180] uppercase">
                            Text
                        </label>
                        <input
                            id="whiteboard-text"
                            type="text"
                            value={selected.text || ''}
                            maxLength={2000}
                            onFocus={() => { editSnapshotRef.current = shapes; }}
                            onChange={(e) => updateSelectedText(e.target.value)}
                            onBlur={finishTextEdit}
                            className="flex-1 min-w-0 h-8 px-2 rounded border border-[#D5D9E0] text-sm text-[#1B1F27] outline-none focus:border-[#3B54D6]"
                        />
                    </div>
                )}

                <div className="ml-auto text-right">
                    <p className={`text-[11px] font-semibold ${saveState === 'error' ? 'text-[#C24734]' : saveState === 'saved' ? 'text-[#2F9E63]' : 'text-[#697180]'}`}>
                        {canEdit ? saveLabel : 'Read-only view'}
                    </p>
                    <p className="text-[10px] text-[#697180]">{updatedLabel}</p>
                </div>
            </div>

            {loadError && (
                <div className="px-3 py-2 rounded border border-red-200 bg-red-50 text-red-700 text-xs">
                    {loadError}
                </div>
            )}

            <div className="relative flex-1 border border-[#E3E6EB] rounded-lg overflow-auto bg-white">
                {loading ? (
                    <div className="flex items-center justify-center h-[70vh] text-sm text-[#697180] gap-2">
                        <Loader2 size={16} className="animate-spin" /> Loading whiteboard...
                    </div>
                ) : (
                    <svg
                        ref={svgRef}
                        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                        className="w-full h-auto min-h-[70vh] block touch-none"
                        style={{ cursor: !canEdit ? 'default' : tool === 'select' ? 'default' : 'crosshair' }}
                        role="application"
                        aria-label="Project whiteboard"
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={finishPointer}
                        onPointerCancel={finishPointer}
                    >
                        <defs>
                            <pattern id="wb-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#EEF0F4" strokeWidth="1" />
                            </pattern>
                        </defs>
                        <rect x="0" y="0" width={WIDTH} height={HEIGHT} fill="url(#wb-grid)" />

                        {shapes.map((shape) => (
                            <WhiteboardShape
                                key={shape.id}
                                shape={shape}
                                selected={shape.id === selectedId}
                            />
                        ))}
                        {draft && <WhiteboardShape shape={draft} selected={false} />}

                        {!shapes.length && !draft && (
                            <text
                                x={WIDTH / 2}
                                y={HEIGHT / 2}
                                textAnchor="middle"
                                fill="#697180"
                                fontSize="22"
                                pointerEvents="none"
                            >
                                {canEdit
                                    ? 'Pick a tool above and start drawing. Your board saves automatically.'
                                    : 'This whiteboard is empty.'}
                            </text>
                        )}
                    </svg>
                )}
            </div>

            <p className="text-[11px] text-[#697180]">
                Select a shape to move it, edit its text or press Delete. Ctrl+Z undoes and Ctrl+Shift+Z redoes.
            </p>
        </div>
    );
}
