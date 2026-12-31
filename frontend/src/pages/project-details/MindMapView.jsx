import { useMemo, useState } from 'react';

const ROW_HEIGHT = 42;
const BRANCH_WIDTH = 170;
const BRANCH_HEIGHT = 36;
const TASK_WIDTH = 210;
const TASK_HEIGHT = 30;
const ROOT_WIDTH = 210;
const ROOT_HEIGHT = 52;
const BRANCH_EDGE = 150;
const TASK_EDGE = 370;
const DEPTH_STEP = 230;
const BRANCH_GAP = 24;
const PAD_Y = 28;

const CATEGORY_COLORS = {
    TODO: { fill: '#EEF0F4', stroke: '#C9CFD8', dot: '#697180' },
    IN_PROGRESS: { fill: '#E0E7FF', stroke: '#A5B4FC', dot: '#3B54D6' },
    DONE: { fill: '#DCFCE7', stroke: '#86EFAC', dot: '#2F9E63' },
};

const categoryOf = (status) => {
    const category = String(status?.category || '').toUpperCase();
    if (CATEGORY_COLORS[category]) return category;
    const name = String(status?.name || '').toUpperCase();
    if (name === 'TODO' || name === 'BACKLOG') return 'TODO';
    if (name === 'DONE' || name === 'COMPLETED') return 'DONE';
    return 'IN_PROGRESS';
};

const clip = (text, max) => {
    const value = String(text || '');
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

// Curve from a parent edge toward a child edge. The side is 1 for the right
// half of the map and -1 for the left half.
const curves = (x1, y1, x2, y2, side) => {
    const bend = Math.max(30, Math.abs(x2 - x1) / 2);
    return `M ${x1} ${y1} C ${x1 + side * bend} ${y1}, ${x2 - side * bend} ${y2}, ${x2} ${y2}`;
};

function collectRows(task, byParent, depth, rows, visited) {
    if (visited.has(task.id)) return;
    visited.add(task.id);
    rows.push({ task, depth, parentId: null });
    (byParent.get(task.id) || []).forEach((child) => {
        const before = rows.length;
        collectRows(child, byParent, depth + 1, rows, visited);
        for (let i = before; i < rows.length; i += 1) {
            if (rows[i].parentId === null) rows[i].parentId = task.id;
        }
    });
}

export function MindMapView({ project, tasks, setSelectedTask }) {
    const [collapsed, setCollapsed] = useState({});

    const { branches, totalHeight, rootY, rootX, taskCount, svgWidth } = useMemo(() => {
        const list = Array.isArray(tasks) ? tasks : [];
        const taskIds = new Set(list.map((task) => task.id));
        const byParent = new Map();
        list.forEach((task) => {
            const parentId = task.parent_task && taskIds.has(task.parent_task)
                ? task.parent_task
                : null;
            if (!parentId) return;
            if (!byParent.has(parentId)) byParent.set(parentId, []);
            byParent.get(parentId).push(task);
        });
        const roots = list.filter((task) => !task.parent_task || !taskIds.has(task.parent_task));

        const custom = Array.isArray(project?.custom_statuses)
            ? [...project.custom_statuses].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
            : [];
        const statuses = custom.length
            ? custom.map((status) => ({ name: status.name, category: status.category }))
            : [
                { name: 'TODO', category: 'TODO' },
                { name: 'IN_PROGRESS', category: 'IN_PROGRESS' },
                { name: 'DONE', category: 'DONE' },
            ];

        const groups = statuses.map((status) => ({ ...status, tasks: [] }));
        const byName = new Map(groups.map((group) => [group.name.toLowerCase(), group]));
        const other = { name: 'Other statuses', category: 'TODO', tasks: [] };
        roots.forEach((task) => {
            const match = byName.get(String(task.status || '').toLowerCase());
            if (match) match.tasks.push(task);
            else other.tasks.push(task);
        });
        if (other.tasks.length) groups.push(other);

        const prepared = groups
            .map((group) => {
                const rows = [];
                const visited = new Set();
                group.tasks.forEach((task) => collectRows(task, byParent, 0, rows, visited));
                return { ...group, rows };
            })
            .filter((group) => group.rows.length);

        // Spread branches on both sides of the project node so the map grows
        // outward like a mind map, not as one column.
        const sideRows = { right: 0, left: 0 };
        const sideDepth = { right: 0, left: 0 };
        const withSides = prepared.map((group) => {
            const side = sideRows.right <= sideRows.left ? 'right' : 'left';
            sideRows[side] += group.rows.length;
            sideDepth[side] = Math.max(
                sideDepth[side],
                ...group.rows.map((row) => row.depth + 1),
            );
            return { ...group, side };
        });

        const cursor = { right: PAD_Y, left: PAD_Y };
        const built = withSides.map((group) => {
            const isCollapsed = Boolean(collapsed[group.name]);
            const rowCount = isCollapsed ? 0 : group.rows.length;
            const blockHeight = Math.max(56, rowCount * ROW_HEIGHT + 14);
            const top = cursor[group.side];
            const centerY = top + blockHeight / 2;
            cursor[group.side] += blockHeight + BRANCH_GAP;
            const firstY = top + (blockHeight - rowCount * ROW_HEIGHT) / 2 + ROW_HEIGHT / 2;
            const positioned = rowCount
                ? group.rows.map((row, index) => ({ ...row, y: firstY + index * ROW_HEIGHT }))
                : [];
            return {
                ...group,
                rows: positioned,
                hiddenCount: group.rows.length,
                isCollapsed,
                centerY,
            };
        });

        const height = Math.max(360, Math.max(cursor.right, cursor.left) + PAD_Y);
        const extentRight = TASK_EDGE + sideDepth.right * DEPTH_STEP + TASK_WIDTH;
        const extentLeft = TASK_EDGE + sideDepth.left * DEPTH_STEP + TASK_WIDTH;
        const halfWidth = Math.max(520, extentLeft, extentRight) + 30;
        return {
            branches: built,
            totalHeight: height,
            rootY: height / 2,
            rootX: halfWidth,
            taskCount: list.length,
            svgWidth: halfWidth * 2,
        };
    }, [tasks, project, collapsed]);

    if (!taskCount) {
        return (
            <div className="flex-1 overflow-auto p-8 bg-[#F6F7F9]">
                <div className="max-w-xl mx-auto mt-16 bg-white border border-[#E3E6EB] rounded-lg p-8 text-center">
                    <h3 className="text-[15px] font-semibold text-[#1B1F27]">No tasks to map yet</h3>
                    <p className="text-sm text-[#697180] mt-1">
                        Add tasks to this project and they will branch out from the project node by status and subtasks.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 overflow-auto p-4 bg-[#F6F7F9]">
            <div className="max-w-6xl mx-auto">
                <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
                    <div>
                        <h2 className="text-[15px] font-semibold text-[#1B1F27]">Mind map</h2>
                        <p className="text-xs text-[#697180]">
                            The project sits in the middle. Status branches fan out to tasks and subtasks. Click a branch to fold it, or a task to open it.
                        </p>
                    </div>
                    {Object.values(collapsed).some(Boolean) && (
                        <button
                            type="button"
                            onClick={() => setCollapsed({})}
                            className="h-8 px-3 rounded border border-[#E3E6EB] bg-white text-xs font-semibold text-[#4B5563] hover:bg-[#FBFBFC]"
                        >
                            Expand all
                        </button>
                    )}
                </div>

                <div className="bg-white border border-[#E3E6EB] rounded-lg overflow-auto">
                    <svg
                        viewBox={`0 0 ${svgWidth} ${totalHeight}`}
                        width={svgWidth}
                        height={totalHeight}
                        className="block max-w-none"
                        role="img"
                        aria-label={`Mind map for ${project?.name || 'project'}`}
                    >
                        {branches.map((branch) => {
                            const colors = CATEGORY_COLORS[categoryOf(branch)];
                            const side = branch.side === 'right' ? 1 : -1;
                            const branchX = side === 1
                                ? rootX + BRANCH_EDGE
                                : rootX - BRANCH_EDGE - BRANCH_WIDTH;
                            const branchInner = side === 1 ? branchX : branchX + BRANCH_WIDTH;
                            const branchOuter = side === 1 ? branchX + BRANCH_WIDTH : branchX;
                            const rowX = (depth) => (
                                side === 1
                                    ? rootX + TASK_EDGE + depth * DEPTH_STEP
                                    : rootX - TASK_EDGE - depth * DEPTH_STEP - TASK_WIDTH
                            );
                            const yById = new Map(branch.rows.map((row) => [row.task.id, row.y]));
                            return (
                                <g key={branch.name}>
                                    <path
                                        d={curves(
                                            rootX + side * (ROOT_WIDTH / 2),
                                            rootY,
                                            branchInner,
                                            branch.centerY,
                                            side,
                                        )}
                                        fill="none"
                                        stroke={colors.stroke}
                                        strokeWidth={2}
                                    />
                                    {branch.rows.map((row) => {
                                        const x = rowX(row.depth);
                                        const inner = side === 1 ? x : x + TASK_WIDTH;
                                        const outer = side === 1 ? x + TASK_WIDTH : x;
                                        const parentId = row.parentId;
                                        const sourceX = parentId
                                            ? rowX(row.depth - 1) + (side === 1 ? TASK_WIDTH : 0)
                                            : branchOuter;
                                        const sourceY = parentId
                                            ? (yById.get(parentId) ?? branch.centerY)
                                            : branch.centerY;
                                        return (
                                            <g key={row.task.id}>
                                                <path
                                                    d={curves(sourceX, sourceY, inner, row.y, side)}
                                                    fill="none"
                                                    stroke="#D5D9E0"
                                                    strokeWidth={1.5}
                                                />
                                                <g
                                                    role="button"
                                                    tabIndex={0}
                                                    aria-label={`Open task ${row.task.title}`}
                                                    onClick={() => setSelectedTask?.(row.task)}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter' || event.key === ' ') {
                                                            event.preventDefault();
                                                            setSelectedTask?.(row.task);
                                                        }
                                                    }}
                                                    className="cursor-pointer outline-none"
                                                >
                                                    <title>{row.task.title}</title>
                                                    <rect
                                                        x={x}
                                                        y={row.y - TASK_HEIGHT / 2}
                                                        width={TASK_WIDTH}
                                                        height={TASK_HEIGHT}
                                                        rx={7}
                                                        fill={row.task.is_blocked ? '#FEF2F2' : '#FFFFFF'}
                                                        stroke={row.task.is_blocked ? '#E8A79B' : '#D5D9E0'}
                                                    />
                                                    <circle
                                                        cx={side === 1 ? x + 14 : outer - 14}
                                                        cy={row.y}
                                                        r={4}
                                                        fill={colors.dot}
                                                    />
                                                    <text
                                                        x={side === 1 ? x + 26 : x + 10}
                                                        y={row.y + 4}
                                                        fontSize={12}
                                                        fill="#1B1F27"
                                                        style={{ userSelect: 'none' }}
                                                    >
                                                        {clip(row.task.title, row.depth > 0 ? 20 : 24)}
                                                    </text>
                                                    {row.task.is_blocked && (
                                                        <text
                                                            x={side === 1 ? x + TASK_WIDTH - 8 : x + 8}
                                                            y={row.y + 4}
                                                            fontSize={9}
                                                            fontWeight={700}
                                                            textAnchor={side === 1 ? 'end' : 'start'}
                                                            fill="#C24734"
                                                            style={{ userSelect: 'none' }}
                                                        >
                                                            BLOCKED
                                                        </text>
                                                    )}
                                                </g>
                                            </g>
                                        );
                                    })}

                                    <g
                                        role="button"
                                        tabIndex={0}
                                        aria-expanded={!branch.isCollapsed}
                                        aria-label={`${branch.isCollapsed ? 'Expand' : 'Fold'} ${branch.name}`}
                                        onClick={() => setCollapsed((prev) => ({
                                            ...prev,
                                            [branch.name]: !prev[branch.name],
                                        }))}
                                        onKeyDown={(event) => {
                                            if (event.key === 'Enter' || event.key === ' ') {
                                                event.preventDefault();
                                                setCollapsed((prev) => ({
                                                    ...prev,
                                                    [branch.name]: !prev[branch.name],
                                                }));
                                            }
                                        }}
                                        className="cursor-pointer outline-none"
                                    >
                                        <title>
                                            {branch.isCollapsed ? 'Click to expand' : 'Click to fold'}
                                        </title>
                                        <rect
                                            x={branchX}
                                            y={branch.centerY - BRANCH_HEIGHT / 2}
                                            width={BRANCH_WIDTH}
                                            height={BRANCH_HEIGHT}
                                            rx={9}
                                            fill={colors.fill}
                                            stroke={colors.stroke}
                                            strokeWidth={1.5}
                                        />
                                        <text
                                            x={branchX + 12}
                                            y={branch.centerY + 4}
                                            fontSize={12}
                                            fontWeight={700}
                                            fill="#1B1F27"
                                            style={{ userSelect: 'none' }}
                                        >
                                            {branch.isCollapsed ? '▸' : '▾'} {clip(branch.name, 15)} ({branch.isCollapsed ? branch.hiddenCount : branch.rows.length})
                                        </text>
                                    </g>
                                </g>
                            );
                        })}

                        <g>
                            <rect
                                x={rootX - ROOT_WIDTH / 2}
                                y={rootY - ROOT_HEIGHT / 2}
                                width={ROOT_WIDTH}
                                height={ROOT_HEIGHT}
                                rx={14}
                                fill={project?.color || '#3B54D6'}
                            />
                            <title>{project?.name || 'Project'}</title>
                            <text
                                x={rootX}
                                y={rootY - 2}
                                fontSize={9}
                                fontWeight={600}
                                textAnchor="middle"
                                fill="#FFFFFF"
                                opacity={0.75}
                                style={{ userSelect: 'none', letterSpacing: '0.08em' }}
                            >
                                PROJECT
                            </text>
                            <text
                                x={rootX}
                                y={rootY + 14}
                                fontSize={13}
                                fontWeight={700}
                                textAnchor="middle"
                                fill="#FFFFFF"
                                style={{ userSelect: 'none' }}
                            >
                                {clip(project?.name || 'Project', 22)}
                            </text>
                        </g>
                    </svg>
                </div>
            </div>
        </div>
    );
}
