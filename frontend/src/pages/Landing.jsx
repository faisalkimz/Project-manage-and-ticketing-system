import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    ArrowRight,
    Check,
    ChevronRight,
    Menu,
    X,
} from 'lucide-react';

/* --------------------------------------------------------------------------
   Brand mark
-------------------------------------------------------------------------- */

const Mark = ({ className = '' }) => (
    <span
        className={`inline-flex items-center justify-center bg-[#1B1F27] text-white text-[13px] font-semibold rounded-[4px] ${className}`}
        aria-hidden="true"
    >
        M
    </span>
);

const Wordmark = ({ href = '/' }) => (
    <Link to={href} className="flex items-center gap-2" aria-label="Mbabali home">
        <Mark className="w-7 h-7" />
        <span className="text-[15px] font-semibold tracking-[-0.015em] text-[#1B1F27]">Mbabali</span>
    </Link>
);

/* --------------------------------------------------------------------------
   Product mocks — flat, drawn from the real screens
-------------------------------------------------------------------------- */

const NAV_ITEMS = [
    ['Product', '#product'],
    ['Workflow', '#workflow'],
    ['Modules', '#modules'],
    ['Support', '#support'],
    ['Capabilities', '#capabilities'],
];

/* Marketing palette — a warm paper base with three working accents drawn from
   the app's status colours, so the site and product share one language. */
const PAPER = '#F7F3EC';
const SAND = '#E7DDCB';
const MIST = '#EEF1FB';
const ACCENTS = ['#3B54D6', '#B8623C', '#2F6B54', '#C08A2E'];

const AVATARS = {
    KM: { fg: '#3149C4', bg: '#E7EBFC' },
    YS: { fg: '#2A6249', bg: '#E1F0E7' },
    FA: { fg: '#A7522C', bg: '#F8E8DE' },
};

const Avatar = ({ initials, className = 'w-5 h-5 text-[8px]' }) => {
    const tone = AVATARS[initials] || { fg: '#697180', bg: '#F2F3F6' };
    return (
        <span
            className={`rounded-full flex items-center justify-center font-semibold ${className}`}
            style={{ backgroundColor: tone.bg, color: tone.fg }}
            aria-hidden="true"
        >
            {initials}
        </span>
    );
};

const BoardMock = () => {
    const lanes = [
        {
            name: 'To do',
            cards: [
                { title: 'Board filters and saved views', tag: 'Design', due: 'Jun 12', priority: 'Medium', who: 'KM' },
                { title: 'Webhook retry policy for 5xx', tag: 'API', due: 'Jun 14', priority: 'Low', who: 'YS' },
            ],
        },
        {
            name: 'In progress',
            cards: [
                { title: 'SLA escalation rules', tag: 'Sprint 14', due: 'Jun 09', priority: 'High', who: 'FA' },
                { title: 'Ticket auto-triage rules', tag: 'Support', due: 'Jun 11', priority: 'Medium', who: 'KM' },
            ],
        },
        {
            name: 'Done',
            cards: [
                { title: 'Gantt drag-to-reschedule', tag: 'Release', due: 'Jun 02', priority: 'High', who: 'YS' },
            ],
        },
    ];

    return (
        <figure className="m-0 min-w-0">
            <div className="rounded-md border border-[#E3E6EB] bg-white overflow-hidden">
                {/* project header */}
                <div className="flex items-center gap-2.5 h-11 px-3 border-b border-[#E3E6EB]">
                    <Mark className="w-5 h-5 !text-[10px]" />
                    <div className="min-w-0">
                        <p className="text-[12px] font-medium text-[#1B1F27] leading-tight truncate">Payments platform</p>
                        <p className="text-[10px] text-[#9AA2B1] leading-tight">PAY · Sprint 14 · 9 days left</p>
                    </div>
                    <div className="ml-auto flex -space-x-1">
                                                    {['KM', 'YS', 'FA'].map((initials) => (
                                <span
                                    key={initials}
                                    className="rounded-full ring-2 ring-white -ml-1 first:ml-0"
                                    style={{ display: 'inline-flex' }}
                                >
                                    <Avatar initials={initials} />
                                </span>
                            ))}
                    </div>
                </div>

                {/* view tabs */}
                <div className="flex items-center gap-4 h-9 px-3 border-b border-[#E3E6EB] text-[11px]">
                    {['Board', 'List', 'Timeline', 'Calendar', 'Reports'].map((view, index) => (
                        <span
                            key={view}
                            className={`relative h-full flex items-center ${index === 0 ? 'text-[#1B1F27] font-medium' : 'text-[#9AA2B1]'}`}
                        >
                            {view}
                            {index === 0 && <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#1B1F27]" />}
                        </span>
                    ))}
                </div>

                {/* lanes */}
                <div className="p-2.5 bg-[#FBFBFC] overflow-x-auto">
                <div className="grid grid-cols-3 gap-2 min-w-[420px]">
                    {lanes.map((lane) => (
                        <div key={lane.name} className="rounded bg-[#F2F3F6] p-1.5">
                            <div className="flex items-center justify-between px-1 pb-1.5">
                                <span className="text-[10px] font-medium text-[#697180]">{lane.name}</span>
                                <span className="text-[10px] text-[#9AA2B1] tabular">{lane.cards.length}</span>
                            </div>
                            <div className="space-y-1.5">
                                {lane.cards.map((card) => (
                                    <div key={card.title} className="rounded border border-[#E3E6EB] bg-white p-1.5">
                                        <p className="text-[10.5px] leading-snug text-[#1B1F27]">{card.title}</p>
                                        <div className="mt-1.5 flex items-center gap-1">
                                            <span className="text-[9px] text-[#697180] bg-[#F6F7F9] border border-[#E3E6EB] rounded-[2px] px-1 py-px">
                                                {card.tag}
                                            </span>
                                            <span className="ml-auto text-[9px] text-[#9AA2B1]">{card.due}</span>
                                        </div>
                                        <div className="mt-1.5 flex items-center justify-between border-t border-[#EDEFF3] pt-1">
                                            <span
                                                className={`text-[9px] ${card.priority === 'High'
                                                    ? 'text-[#CF4E42]'
                                                    : card.priority === 'Medium'
                                                        ? 'text-[#D08A2C]'
                                                        : 'text-[#697180]'
                                                    }`}
                                            >
                                                {card.priority}
                                            </span>
                                            <Avatar initials={card.who} className="w-4 h-4 text-[7px]" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
                </div>
            </div>
            <figcaption className="mt-2 text-[11px] text-[#9AA2B1]">
                Board view — drag a card to change its status, or switch to list, timeline or calendar on the same tasks.
            </figcaption>
        </figure>
    );
};

const QueueMock = () => {
    const rows = [
        { ref: 'SUP-2041', subject: 'Checkout fails on Safari 17', priority: 'Critical', sla: '1h 12m', owner: 'KM' },
        { ref: 'SUP-2040', subject: 'Invoice export missing totals', priority: 'High', sla: '3h 40m', owner: 'YS' },
        { ref: 'SUP-2038', subject: 'SSO login loop for one tenant', priority: 'High', sla: 'Breached', owner: 'FA' },
        { ref: 'SUP-2036', subject: 'Add billing contact to receipt', priority: 'Low', sla: '18h 05m', owner: 'KM' },
    ];

    return (
        <figure className="m-0 min-w-0">
            <div className="rounded-md border border-[#E3E6EB] bg-white overflow-hidden">
                <div className="flex items-center justify-between h-11 px-3 border-b border-[#E3E6EB]">
                    <p className="text-[12px] font-medium text-[#1B1F27]">Support queue</p>
                    <span className="text-[10px] text-[#697180] border border-[#E3E6EB] rounded-[3px] px-1.5 py-0.5">
                        SLA: response 4h · resolution 24h
                    </span>
                </div>
                <div className="overflow-x-auto">
                <div className="min-w-[430px]">
                <div className="grid grid-cols-[64px_1fr_64px_72px_32px] gap-2 px-3 h-8 items-center border-b border-[#E3E6EB] bg-[#FBFBFC] text-[9.5px] uppercase tracking-[0.08em] text-[#9AA2B1]">
                    <span>Ref</span>
                    <span>Subject</span>
                    <span>Priority</span>
                    <span>SLA left</span>
                    <span />
                </div>
                {rows.map((row, index) => {
                    const breached = row.sla === 'Breached';
                    return (
                        <div
                            key={row.ref}
                            className={`grid grid-cols-[64px_1fr_64px_72px_32px] gap-2 px-3 h-9 items-center border-b border-[#EDEFF3] last:border-b-0 ${index === 0 ? 'bg-[#FBFBFC]' : ''}`}
                        >
                            <span className="text-[10px] text-[#9AA2B1] tabular">{row.ref}</span>
                            <span className="text-[11px] text-[#1B1F27] truncate">{row.subject}</span>
                            <span
                                className={`text-[10px] ${row.priority === 'Critical'
                                    ? 'text-[#CF4E42]'
                                    : row.priority === 'High'
                                        ? 'text-[#D08A2C]'
                                        : 'text-[#697180]'
                                    }`}
                            >
                                {row.priority}
                            </span>
                            <span className={`text-[10px] tabular ${breached ? 'text-[#CF4E42]' : 'text-[#697180]'}`}>
                                {row.sla}
                            </span>
                            <Avatar initials={row.owner} />
                        </div>
                    );
                })}
                </div>
                </div>
            </div>
            <figcaption className="mt-2 text-[11px] text-[#9AA2B1]">
                Ticket queue — every request has an owner, a priority and a clock running against its SLA.
            </figcaption>
        </figure>
    );
};

const ListMock = () => {
    const rows = [
        { title: 'SLA escalation rules', status: 'In progress', priority: 'High', who: 'FA', due: 'Jun 09' },
        { title: 'Escalation policy per priority', status: 'In progress', priority: 'Medium', who: 'FA', due: 'Jun 10', subtask: true },
        { title: 'Board filters and saved views', status: 'To do', priority: 'Medium', who: 'KM', due: 'Jun 12' },
        { title: 'Webhook retry policy for 5xx', status: 'To do', priority: 'Low', who: 'YS', due: 'Jun 14' },
        { title: 'Gantt drag-to-reschedule', status: 'Done', priority: 'High', who: 'YS', due: 'Jun 02' },
    ];

    const statusTone = {
        'To do': { fg: '#5C6472', bg: '#F1F2F5' },
        'In progress': { fg: '#3149C4', bg: '#E7EBFC' },
        Done: { fg: '#2A6249', bg: '#E1F0E7' },
    };

    return (
        <figure className="m-0 min-w-0">
            <div className="rounded-md border border-[#E3E6EB] bg-white overflow-hidden">
                <div className="flex items-center justify-between h-11 px-3 border-b border-[#E3E6EB]">
                    <p className="text-[12px] font-medium text-[#1B1F27]">All tasks · Payments platform</p>
                    <span className="text-[10px] text-[#697180] tabular">12 open · 4 done</span>
                </div>
                <div className="overflow-x-auto">
                    <div className="min-w-[520px]">
                        <div className="grid grid-cols-[1fr_88px_64px_88px_52px] gap-3 px-3 h-8 items-center border-b border-[#E3E6EB] bg-[#FBFBFC] text-[9.5px] uppercase tracking-[0.08em] text-[#9AA2B1]">
                            <span>Task</span>
                            <span>Status</span>
                            <span>Priority</span>
                            <span>Owner</span>
                            <span className="text-right">Due</span>
                        </div>
                        {rows.map((row) => (
                            <div
                                key={row.title}
                                className="grid grid-cols-[1fr_88px_64px_88px_52px] gap-3 px-3 h-9 items-center border-b border-[#EDEFF3] last:border-b-0"
                            >
                                <div className={`flex items-center gap-2 min-w-0 ${row.subtask ? 'pl-5' : ''}`}>
                                    <span className={`w-2.5 h-2.5 rounded-[2px] border shrink-0 ${row.status === 'Done' ? 'bg-[#2F9E63] border-[#2F9E63]' : 'border-[#D5D9E0]'}`} />
                                    <span className={`text-[11px] truncate ${row.subtask ? 'text-[#697180]' : 'text-[#1B1F27]'}`}>
                                        {row.title}
                                    </span>
                                </div>
                                <span
                                    className="inline-flex w-fit items-center rounded-[3px] px-1.5 py-0.5 text-[10px] font-medium"
                                    style={{ backgroundColor: statusTone[row.status].bg, color: statusTone[row.status].fg }}
                                >
                                    {row.status}
                                </span>
                                <span className="text-[10px] text-[#697180]">{row.priority}</span>
                                <Avatar initials={row.who} />
                                <span className="text-[10px] text-[#9AA2B1] tabular text-right">{row.due}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
            <figcaption className="mt-2 text-[11px] text-[#9AA2B1]">
                List view — the same tasks, editable inline, with subtasks indented under their parent.
            </figcaption>
        </figure>
    );
};

const ReportMock = () => {
    const rows = [
        { label: 'Payments platform', done: 34, total: 42 },
        { label: 'Support tooling', done: 18, total: 27 },
        { label: 'Mobile release', done: 9, total: 15 },
    ];

    return (
        <figure className="m-0 min-w-0">
            <div className="rounded-md border border-[#E3E6EB] bg-white overflow-hidden">
                <div className="h-11 px-3 flex items-center justify-between border-b border-[#E3E6EB]">
                    <p className="text-[12px] font-medium text-[#1B1F27]">Delivery report</p>
                    <span className="text-[10px] text-[#9AA2B1]">Last 30 days</span>
                </div>
                <div className="p-3 space-y-3">
                    {rows.map((row) => {
                        const percent = Math.round((row.done / row.total) * 100);
                        return (
                            <div key={row.label}>
                                <div className="flex items-baseline justify-between">
                                    <span className="text-[11px] text-[#1B1F27]">{row.label}</span>
                                    <span className="text-[10px] text-[#697180] tabular">
                                        {row.done}/{row.total} · {percent}%
                                    </span>
                                </div>
                                <div className="mt-1 h-1.5 rounded-full bg-[#EDEFF3] overflow-hidden">
                                    <div className="h-full bg-[#3B54D6]" style={{ width: `${percent}%` }} />
                                </div>
                            </div>
                        );
                    })}
                    <div className="grid grid-cols-3 gap-2 border-t border-[#EDEFF3] pt-3">
                        {[
                            ['Open tasks', '23'],
                            ['Tickets in SLA', '41 of 44'],
                            ['Hours logged', '128.5'],
                        ].map(([label, value]) => (
                            <div key={label}>
                                <p className="text-[9.5px] uppercase tracking-[0.06em] text-[#9AA2B1]">{label}</p>
                                <p className="text-[13px] font-medium text-[#1B1F27] tabular mt-0.5">{value}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
            <figcaption className="mt-2 text-[11px] text-[#9AA2B1]">
                Reports — completion rolls up from tasks, so the number leadership reads is the one the board shows.
            </figcaption>
        </figure>
    );
};

/* --------------------------------------------------------------------------
   Page content
-------------------------------------------------------------------------- */

const WORKFLOW = [
    {
        title: 'Create a project',
        body: 'Give it a name, a short key and the people who own it. Visibility and members are set once, and every task inherits them.',
        detail: 'Projects · Portfolios · Teams',
    },
    {
        title: 'Break the work down',
        body: 'Tasks carry status, priority, assignee, due date, estimates, tags and subtasks. Epics group the ones that belong to the same outcome.',
        detail: 'Tasks · Subtasks · Epics',
    },
    {
        title: 'Run the week',
        body: 'Move cards across the board, drag a bar on the timeline, or edit the list inline. Comments, attachments and activity stay on the task.',
        detail: 'Board · List · Timeline · Calendar',
    },
    {
        title: 'Close the loop',
        body: 'Support tickets link back to the same tasks, reports roll up completion and hours, and approvals leave an audit trail.',
        detail: 'Tickets · Reports · Approvals · Audit',
    },
];

const CAPABILITIES = [
    ['Projects', 'Portfolios, health status, visibility, categories and starred projects', 'Projects, Portfolios'],
    ['Tasks', 'Statuses, priorities, estimates, tags, subtasks and due dates', 'Board, List, Table'],
    ['Views', 'Board, list, table, calendar, timeline, grid and Gantt on one data set', 'Project views'],
    ['Support', 'Ticket queues, SLA clocks, escalation and a public request portal', 'Tickets, Portal'],
    ['Automation', 'Trigger and action rules on status, assignee or field changes, plus scheduled runs', 'Automation'],
    ['Reporting', 'Completion, workload, velocity, timesheets and activity across the workspace', 'Reports, Timeline'],
    ['Collaboration', 'Comments, mentions, notifications, direct messages and live activity', 'Messages, Inbox'],
    ['Access', 'Admin, manager, member and guest roles, approvals, 2FA and an audit log', 'Settings, Approvals'],
];

const AUDIENCE = [
    {
        label: 'Delivery teams',
        body: 'Sprints, backlog, epics and capacity in one project. The board is the plan; the timeline is the promise.',
        points: ['Sprint and backlog views', 'Dependencies on the timeline', 'Timesheets against tasks'],
    },
    {
        label: 'Support',
        body: 'A queue per product line with response and resolution clocks, and a straight line from a customer report to engineering work.',
        points: ['Priorities and SLA status', 'Convert a ticket into a task', 'Public request portal'],
    },
    {
        label: 'Leadership',
        body: 'Portfolio rollups, delivery health and workload, without asking anyone to fill in a spreadsheet.',
        points: ['Portfolio reporting', 'Workload per person', 'Approvals and audit trail'],
    },
];

/* --------------------------------------------------------------------------
   Page
-------------------------------------------------------------------------- */

const Landing = () => {
    const [mobileOpen, setMobileOpen] = useState(false);

    useEffect(() => {
        document.body.style.overflow = mobileOpen ? 'hidden' : '';
        return () => { document.body.style.overflow = ''; };
    }, [mobileOpen]);

    return (
        <div className="bg-white text-[#1B1F27]">
            <style>{`
                html { scroll-behavior: smooth; }
                section[id] { scroll-margin-top: 68px; }
                @media (prefers-reduced-motion: reduce) {
                    html { scroll-behavior: auto; }
                }
            `}</style>

            {/* ---------------- Header ---------------- */}
            <header className="sticky top-0 z-40 bg-white border-b border-[#E3E6EB]">
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 h-14 flex items-center gap-8">
                    <Wordmark />

                    <nav className="hidden lg:flex items-center gap-6 text-[13px] text-[#697180]">
                        {NAV_ITEMS.map(([label, href]) => (
                            <a key={href} href={href} className="hover:text-[#1B1F27] transition-colors">
                                {label}
                            </a>
                        ))}
                    </nav>

                    <div className="ml-auto hidden sm:flex items-center gap-2">
                        <Link to="/login" className="px-2.5 h-8 inline-flex items-center text-[13px] text-[#4B5563] hover:text-[#1B1F27] transition-colors">
                            Log in
                        </Link>
                        <Link
                            to="/signup"
                            className="h-8 px-3 inline-flex items-center gap-1.5 rounded bg-[#1B1F27] hover:bg-[#14181D] text-white text-[13px] font-medium transition-colors"
                        >
                            Start free
                            <ArrowRight size={13} strokeWidth={2} />
                        </Link>
                    </div>

                    <button
                        type="button"
                        onClick={() => setMobileOpen(true)}
                        className="sm:hidden ml-auto p-1.5 -mr-1.5 rounded text-[#1B1F27] hover:bg-[#F6F7F9]"
                        aria-label="Open menu"
                        aria-expanded={mobileOpen}
                    >
                        <Menu size={18} />
                    </button>
                </div>

                {mobileOpen && (
                    <div className="fixed inset-0 z-50 bg-white sm:hidden">
                        <div className="h-14 px-5 flex items-center justify-between border-b border-[#E3E6EB]">
                            <Wordmark />
                            <button
                                type="button"
                                onClick={() => setMobileOpen(false)}
                                className="p-1.5 -mr-1.5 rounded text-[#1B1F27] hover:bg-[#F6F7F9]"
                                aria-label="Close menu"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <nav className="p-5 space-y-1">
                            {NAV_ITEMS.map(([label, href]) => (
                                <a
                                    key={href}
                                    href={href}
                                    onClick={() => setMobileOpen(false)}
                                    className="flex items-center justify-between h-11 px-1 text-[15px] text-[#1B1F27] border-b border-[#EDEFF3]"
                                >
                                    {label}
                                    <ChevronRight size={15} className="text-[#9AA2B1]" />
                                </a>
                            ))}
                        </nav>
                        <div className="px-5 space-y-2">
                            <Link
                                to="/signup"
                                className="h-10 flex items-center justify-center rounded bg-[#1B1F27] text-white text-[14px] font-medium"
                            >
                                Start free
                            </Link>
                            <Link
                                to="/login"
                                className="h-10 flex items-center justify-center rounded border border-[#D5D9E0] text-[14px] text-[#1B1F27]"
                            >
                                Log in
                            </Link>
                        </div>
                    </div>
                )}
            </header>

            {/* ---------------- Hero ---------------- */}
            <section id="hero" className="border-b border-[#E3E6EB]" style={{ backgroundColor: PAPER }}>
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-12 sm:py-16 lg:py-20">
                    <div className="grid lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] gap-10 lg:gap-14 items-center">
                        <div className="min-w-0">
                            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#697180] flex items-center gap-2">
                                <span className="w-4 h-[2px] bg-[#B8623C]" aria-hidden="true" />
                                Project management &amp; support desk
                            </p>

                            <h1 className="mt-4 text-[32px] leading-[1.08] sm:text-[40px] lg:text-[46px] font-semibold tracking-[-0.028em] text-[#1B1F27]">
                                Projects, tickets and the work in between.
                            </h1>

                            <p className="mt-4 text-[15px] leading-relaxed text-[#4B5563] max-w-[46ch]">
                                Mbabali keeps delivery and customer support on the same records: boards,
                                sprints and timelines for the team, a ticketing queue with real SLAs for
                                support, and reporting that reads straight from the data instead of someone's
                                spreadsheet.
                            </p>

                            <div className="mt-7 flex flex-col sm:flex-row gap-2.5">
                                <Link
                                    to="/signup"
                                    className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded bg-[#3B54D6] hover:bg-[#2E42B4] text-white text-[13.5px] font-medium transition-colors"
                                >
                                    Create an account
                                    <ArrowRight size={14} strokeWidth={2} />
                                </Link>
                                <a
                                    href="#product"
                                    className="h-10 px-4 inline-flex items-center justify-center rounded border border-[#D5D9E0] hover:bg-[#F6F7F9] text-[13.5px] text-[#1B1F27] transition-colors"
                                >
                                    See the product
                                </a>
                            </div>

                            <dl className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[12px] text-[#697180]">
                                {[
                                    'Open source',
                                    'Self-hosted or local',
                                    'SQLite or PostgreSQL',
                                    'No card required',
                                ].map((item) => (
                                    <div key={item} className="flex items-center gap-1.5">
                                        <Check size={13} strokeWidth={2.4} className="text-[#2F9E63]" />
                                        <dt className="sr-only">Included</dt>
                                        <dd className="m-0">{item}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>

                        <div className="relative min-w-0">
                            <div
                                className="absolute -top-3 -left-3 right-3 bottom-3 rounded"
                                style={{ backgroundColor: SAND }}
                                aria-hidden="true"
                            />
                            <div className="relative">
                                <BoardMock />
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ---------------- Module strip ---------------- */}
            <div className="bg-[#14181D]">
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-3.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-white/70">
                    <span className="uppercase tracking-[0.1em] text-[10px] text-white/40">In the box</span>
                    {['Boards', 'Epics', 'Timeline', 'Gantt', 'Tickets', 'SLA', 'Automation', 'Reports', 'Knowledge', 'Portfolios'].map((item, index) => (
                        <span key={item} className="flex items-center gap-1.5">
                            <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: ACCENTS[index % ACCENTS.length] }}
                                aria-hidden="true"
                            />
                            {item}
                        </span>
                    ))}
                </div>
            </div>

            {/* ---------------- Product ---------------- */}
            <section id="product" className="mx-auto max-w-[1160px] px-5 sm:px-8 py-14 sm:py-20">
                <div className="max-w-[62ch]">
                    <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#697180]">The product</p>
                    <h2 className="mt-3 text-[26px] sm:text-[30px] font-semibold tracking-[-0.022em] leading-[1.18]">
                        One set of records, several ways to look at it.
                    </h2>
                    <p className="mt-3 text-[14.5px] leading-relaxed text-[#4B5563]">
                        A task is a task wherever you open it. Change the status on the board and the list,
                        timeline and report change with it — nothing is exported, and nothing is entered twice.
                    </p>
                </div>

                <div className="mt-10 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-10 lg:gap-14 items-start">
                    <div className="lg:sticky lg:top-20 min-w-0">
                        <h3 className="text-[16px] font-semibold tracking-[-0.015em]">Delivery work</h3>
                        <p className="mt-2 text-[13.5px] leading-relaxed text-[#4B5563]">
                            Plan at the project level, execute at the task level. Every field you need to
                            run a week — owner, priority, estimate, due date — is on the card you drag.
                        </p>
                        <ul className="mt-5 space-y-2.5">
                            {[
                                'Board, list, table, calendar, timeline and Gantt over the same tasks',
                                'Subtasks, tags, comments and attachments on the task itself',
                                'Saved filters and starred projects per person',
                                'Global search across projects, tasks, tickets and documents',
                            ].map((line) => (
                                <li key={line} className="flex gap-2 text-[13px] text-[#4B5563]">
                                    <Check size={14} strokeWidth={2.4} className="mt-0.5 shrink-0 text-[#2F9E63]" />
                                    {line}
                                </li>
                            ))}
                        </ul>
                        <Link
                            to="/signup"
                            className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#3B54D6] hover:text-[#2E42B4]"
                        >
                            Open a board
                            <ArrowRight size={13} />
                        </Link>
                    </div>

                    <div className="space-y-5 min-w-0">
                        <ListMock />
                        <p className="text-[12px] leading-relaxed text-[#697180] border-l-2 border-[#E3E6EB] pl-3">
                            Every view reads the same records, so a status change made inline in this list
                            is already reflected on the board, the timeline and the report.
                        </p>
                    </div>
                </div>
            </section>

            {/* ---------------- Workflow ---------------- */}
            <section id="workflow" className="border-y border-[#DDE3F4]" style={{ backgroundColor: MIST }}>
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-14 sm:py-20">
                    <div className="grid lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] gap-10 lg:gap-16">
                        <div className="lg:sticky lg:top-20 self-start">
                            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#697180]">How it works</p>
                            <h2 className="mt-3 text-[26px] sm:text-[30px] font-semibold tracking-[-0.022em] leading-[1.18]">
                                From an empty project to work you can report on.
                            </h2>
                            <p className="mt-3 text-[14.5px] leading-relaxed text-[#4B5563]">
                                The same four steps whether you run a two-person studio or four delivery
                                teams and a support desk.
                            </p>
                        </div>

                        <ol className="space-y-0">
                            {WORKFLOW.map((step, index) => (
                                <li
                                    key={step.title}
                                    className="grid grid-cols-[40px_minmax(0,1fr)] gap-4 border-t border-[#E3E6EB] py-5 first:border-t-0 first:pt-0 lg:first:pt-5"
                                >
                                    <span className="text-[12px] text-[#9AA2B1] tabular pt-0.5">
                                        {String(index + 1).padStart(2, '0')}
                                    </span>
                                    <div>
                                        <h3 className="text-[15px] font-medium text-[#1B1F27]">{step.title}</h3>
                                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#4B5563] max-w-[62ch]">
                                            {step.body}
                                        </p>
                                        <p className="mt-2 text-[11.5px] text-[#9AA2B1]">{step.detail}</p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </div>
            </section>

            {/* ---------------- Support ---------------- */}
            <section id="support" className="mx-auto max-w-[1160px] px-5 sm:px-8 py-14 sm:py-20">
                <div className="grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-10 lg:gap-14 items-center">
                    <div className="min-w-0">
                        <QueueMock />
                    </div>

                    <div className="min-w-0">
                        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#697180]">Support</p>
                        <h2 className="mt-3 text-[26px] sm:text-[30px] font-semibold tracking-[-0.022em] leading-[1.18]">
                            A helpdesk that shares the roadmap.
                        </h2>
                        <p className="mt-3 text-[14.5px] leading-relaxed text-[#4B5563]">
                            Requests arrive through the queue or the public portal. Each one has a priority,
                            an owner and an SLA clock; when it needs engineering, it becomes a task on the
                            project it belongs to — with the customer context attached.
                        </p>
                        <ul className="mt-5 space-y-2.5">
                            {[
                                'Response and resolution targets per priority',
                                'Escalation when a clock runs out',
                                'Requester, category and conversation history in one place',
                                'A public portal for people without an account',
                            ].map((line) => (
                                <li key={line} className="flex gap-2 text-[13px] text-[#4B5563]">
                                    <Check size={14} strokeWidth={2.4} className="mt-0.5 shrink-0 text-[#2F9E63]" />
                                    {line}
                                </li>
                            ))}
                        </ul>
                        <Link
                            to="/portal"
                            className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#3B54D6] hover:text-[#2E42B4]"
                        >
                            Open the request portal
                            <ArrowRight size={13} />
                        </Link>
                    </div>
                </div>
            </section>

            {/* ---------------- Reporting ---------------- */}
            <section className="border-y border-[#E3E6EB]" style={{ backgroundColor: '#FAF6EF' }}>
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-14 sm:py-20 grid lg:grid-cols-2 gap-10 lg:gap-14 items-center">
                    <div className="min-w-0">
                        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#697180]">Reporting</p>
                        <h2 className="mt-3 text-[26px] sm:text-[30px] font-semibold tracking-[-0.022em] leading-[1.18]">
                            Numbers that come from the work, not a slide.
                        </h2>
                        <p className="mt-3 text-[14.5px] leading-relaxed text-[#4B5563]">
                            Completion, workload and logged hours are computed from the tasks and time
                            entries your team already updates. Portfolios roll several projects into one
                            view, and the activity timeline keeps a record of what changed and when.
                        </p>
                        <ul className="mt-5 space-y-2.5">
                            {[
                                'Project health and completion per sprint',
                                'Workload per assignee, drawn from open tasks',
                                'Timesheets with approvals',
                                'Audit log for every change',
                            ].map((line) => (
                                <li key={line} className="flex gap-2 text-[13px] text-[#4B5563]">
                                    <Check size={14} strokeWidth={2.4} className="mt-0.5 shrink-0 text-[#2F9E63]" />
                                    {line}
                                </li>
                            ))}
                        </ul>
                    </div>

                    <div className="min-w-0">
                        <ReportMock />
                    </div>
                </div>
            </section>

            {/* ---------------- Modules ---------------- */}
            {/* ---------------- Photography ---------------- */}
            <section className="border-y border-[#E3E6EB]" style={{ backgroundColor: PAPER }}>
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-14 sm:py-16">
                    <div className="grid md:grid-cols-2 gap-6 md:gap-8">
                        <figure className="m-0">
                            <img
                                src="/marketing/team-planning.jpg"
                                alt="Two colleagues reviewing a project plan together at a desk"
                                width="1248"
                                height="832"
                                loading="lazy"
                                className="w-full aspect-[3/2] object-cover rounded"
                            />
                            <figcaption className="mt-3 text-[12px] leading-relaxed text-[#697180]">
                                <span className="text-[#1B1F27] font-medium">Planning the sprint.</span>{' '}
                                One board everyone can read, so the plan survives the meeting it was made in.
                            </figcaption>
                        </figure>
                        <figure className="m-0 md:mt-10">
                            <img
                                src="/marketing/support-desk.jpg"
                                alt="A support specialist working at a desk with a headset"
                                width="1248"
                                height="832"
                                loading="lazy"
                                className="w-full aspect-[3/2] object-cover rounded"
                            />
                            <figcaption className="mt-3 text-[12px] leading-relaxed text-[#697180]">
                                <span className="text-[#1B1F27] font-medium">Answering the queue.</span>{' '}
                                The same workspace holds the ticket, the customer and the task it became.
                            </figcaption>
                        </figure>
                    </div>
                </div>
            </section>

            <section id="modules" className="mx-auto max-w-[1160px] px-5 sm:px-8 py-14 sm:py-20">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#697180]">Modules</p>
                        <h2 className="mt-3 text-[26px] sm:text-[30px] font-semibold tracking-[-0.022em] leading-[1.18]">
                            What is in the workspace today.
                        </h2>
                    </div>
                    <p className="text-[13px] text-[#697180] max-w-[34ch]">
                        Each module is implemented in this application — no placeholder tiles.
                    </p>
                </div>

                <div className="mt-8 border-t border-[#E3E6EB]">
                    {CAPABILITIES.map(([area, detail, modules], index) => (
                        <div
                            key={area}
                            className="grid grid-cols-1 sm:grid-cols-[132px_minmax(0,1fr)_170px] gap-1 sm:gap-6 py-3.5 border-b border-[#EDEFF3]"
                        >
                            <span className="text-[13px] font-medium text-[#1B1F27] flex items-center gap-2">
                                <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: ACCENTS[index % ACCENTS.length] }}
                                    aria-hidden="true"
                                />
                                {area}
                            </span>
                            <span className="text-[13px] text-[#4B5563] leading-relaxed">{detail}</span>
                            <span className="text-[11.5px] text-[#9AA2B1] sm:text-right">{modules}</span>
                        </div>
                    ))}
                </div>
            </section>

            {/* ---------------- Audiences ---------------- */}
            <section id="capabilities" className="border-t border-[#E3E6EB]" style={{ backgroundColor: PAPER }}>
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-14 sm:py-20">
                    <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#697180]">Who it is for</p>
                    <h2 className="mt-3 text-[26px] sm:text-[30px] font-semibold tracking-[-0.022em] leading-[1.18] max-w-[24ch]">
                        Three teams, one workspace.
                    </h2>

                    <div className="mt-9 grid md:grid-cols-3 gap-8 md:gap-10">
                        {AUDIENCE.map((group, index) => (
                            <div
                                key={group.label}
                                className="border-t-2 pt-4"
                                style={{ borderTopColor: ACCENTS[index % ACCENTS.length] }}
                            >
                                <h3 className="text-[15px] font-medium text-[#1B1F27]">{group.label}</h3>
                                <p className="mt-2 text-[13.5px] leading-relaxed text-[#4B5563]">{group.body}</p>
                                <ul className="mt-4 space-y-1.5">
                                    {group.points.map((point) => (
                                        <li key={point} className="text-[12.5px] text-[#697180] flex gap-1.5">
                                            <span className="text-[#D5D9E0]">—</span>
                                            {point}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ---------------- Closing CTA ---------------- */}
            <section className="border-t border-[#E3E6EB] bg-[#1B1F27]">
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-12 sm:py-14 flex flex-col md:flex-row md:items-center gap-6 md:gap-12">
                    <div className="flex-1">
                        <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-white">
                            Start with one project and one queue.
                        </h2>
                        <p className="mt-2 text-[13.5px] leading-relaxed text-white/60 max-w-[52ch]">
                            Create an account, add your first project and invite the people who need it.
                            You can move your existing Jira backlog in later.
                        </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                        <Link
                            to="/signup"
                            className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded bg-white text-[#1B1F27] text-[13.5px] font-medium hover:bg-[#F2F3F6] transition-colors"
                        >
                            Create an account
                            <ArrowRight size={14} />
                        </Link>
                        <Link
                            to="/login"
                            className="h-10 px-4 inline-flex items-center justify-center rounded border border-white/20 text-white text-[13.5px] hover:bg-white/[0.06] transition-colors"
                        >
                            Log in
                        </Link>
                    </div>
                </div>
            </section>

            {/* ---------------- Footer ---------------- */}
            <footer className="bg-white">
                <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-10 grid grid-cols-2 sm:grid-cols-4 gap-8">
                    <div>
                        <Wordmark />
                        <p className="mt-3 text-[12px] leading-relaxed text-[#9AA2B1] max-w-[24ch]">
                            Work management and support desk, built to run on your own infrastructure.
                        </p>
                    </div>

                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#9AA2B1]">Product</p>
                        <ul className="mt-3 space-y-2 text-[12.5px] text-[#4B5563]">
                            <li><a href="#product" className="hover:text-[#1B1F27]">Boards and views</a></li>
                            <li><a href="#support" className="hover:text-[#1B1F27]">Ticketing and SLA</a></li>
                            <li><a href="#workflow" className="hover:text-[#1B1F27]">How it works</a></li>
                            <li><a href="#modules" className="hover:text-[#1B1F27]">Modules</a></li>
                        </ul>
                    </div>

                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#9AA2B1]">Account</p>
                        <ul className="mt-3 space-y-2 text-[12.5px] text-[#4B5563]">
                            <li><Link to="/signup" className="hover:text-[#1B1F27]">Create an account</Link></li>
                            <li><Link to="/login" className="hover:text-[#1B1F27]">Log in</Link></li>
                            <li><Link to="/portal" className="hover:text-[#1B1F27]">Support portal</Link></li>
                            <li><Link to="/invite/accept" className="hover:text-[#1B1F27]">Accept an invite</Link></li>
                        </ul>
                    </div>

                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#9AA2B1]">Project</p>
                        <ul className="mt-3 space-y-2 text-[12.5px] text-[#4B5563]">
                            <li>
                                <a
                                    href="https://github.com/faisalkimz/Project-manage-and-ticketing-system"
                                    target="_blank"
                                    rel="noreferrer"
                                    className="hover:text-[#1B1F27]"
                                >
                                    Source on GitHub
                                </a>
                            </li>
                            <li>
                                <a
                                    href="https://github.com/faisalkimz/Project-manage-and-ticketing-system#readme"
                                    target="_blank"
                                    rel="noreferrer"
                                    className="hover:text-[#1B1F27]"
                                >
                                    Setup guide
                                </a>
                            </li>
                        </ul>
                    </div>
                </div>

                <div className="border-t border-[#E3E6EB]">
                    <div className="mx-auto max-w-[1160px] px-5 sm:px-8 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11.5px] text-[#9AA2B1]">
                        <p>© {new Date().getFullYear()} Mbabali. Open-source project management and ticketing.</p>
                        <p>Built with Django REST Framework and React.</p>
                    </div>
                </div>
            </footer>
        </div>
    );
};

export default Landing;
