import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    ArrowRight,
    BarChart3,
    BookOpen,
    CheckCircle2,
    Clock,
    GanttChartSquare,
    KanbanSquare,
    Layers,
    Menu,
    MessageSquare,
    Play,
    Search,
    ShieldCheck,
    Sparkles,
    Star,
    Users,
    X,
    Zap,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

const Logo = ({ dark = false }) => (
    <div className="flex items-center gap-2.5">
        <div className={`w-8 h-8 rounded-[5px] flex items-center justify-center font-black text-base shadow-sm ${dark ? 'bg-[#1B1F27] text-white' : 'bg-[#3B54D6] text-white'}`}>
            M
        </div>
        <span className={`font-display text-[19px] font-bold tracking-tight ${dark ? 'text-[#1B1F27]' : 'text-white'}`}>
            Mbabali
        </span>
    </div>
);

const Pill = ({ children, className = '' }) => (
    <span className={`inline-flex items-center gap-1.5 rounded-full text-[11px] font-semibold px-2.5 py-1 ${className}`}>
        {children}
    </span>
);

const SectionLabel = ({ children }) => (
    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#3B54D6] mb-3">{children}</p>
);

/* ------------------------------------------------------------------ */
/* Hero product mock                                                   */
/* ------------------------------------------------------------------ */

const boardColumns = [
    {
        title: 'To do',
        tone: 'bg-[#E3E6EB]',
        cards: [
            { label: 'Design', tone: 'bg-[#2F9E63]', text: 'Polish board filters & saved views', meta: '3 pts' },
            { label: 'API', tone: 'bg-[#3B54D6]', text: 'Webhook retry policy for 5xx', meta: '2 pts' },
        ],
    },
    {
        title: 'In progress',
        tone: 'bg-[#E3E6EB]',
        cards: [
            { label: 'Sprint 14', tone: 'bg-[#7E6BC4]', text: 'SLA escalation rules engine', meta: '5 pts' },
            { label: 'AI', tone: 'bg-[#D08A2C]', text: 'Auto-triage incoming tickets', meta: '3 pts' },
        ],
    },
    {
        title: 'Done',
        tone: 'bg-[#E3E6EB]',
        cards: [
            { label: 'Release', tone: 'bg-[#2F9E63]', text: 'Gantt drag-to-reschedule', meta: '✓' },
        ],
    },
];

const AppMock = () => (
    <div className="relative">
        <div className="relative rounded-xl overflow-hidden bg-white shadow-[0_30px_80px_-20px_rgba(3,10,24,0.75)] ring-1 ring-white/15">
            {/* window chrome */}
            <div className="h-9 bg-[#1B1F27] flex items-center gap-2 px-3.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#CF4E42]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#E8B33A]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#2F9E63]" />
                <div className="ml-3 flex-1 h-5 rounded bg-white/10 flex items-center px-2 gap-1.5 max-w-[220px]">
                    <Search size={10} className="text-white/50" />
                    <span className="text-[9px] text-white/50 font-medium">Search boards, tasks, tickets</span>
                </div>
                <div className="flex -space-x-1.5">
                    {['#3B54D6', '#2F9E63', '#7E6BC4'].map((c) => (
                        <span key={c} className="w-5 h-5 rounded-full border-2 border-[#1B1F27]" style={{ background: c }} />
                    ))}
                </div>
            </div>

            {/* board */}
            <div className="bg-[#F6F7F9] p-3 sm:p-4">
                <div className="flex items-center justify-between mb-3">
                    <div>
                        <p className="text-[9px] font-bold uppercase tracking-widest text-[#9AA2B1]">Engineering · Sprint 14</p>
                        <p className="font-display text-sm font-bold text-[#1B1F27] leading-tight">Payments platform</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-[#E6F4EC] text-[#1F6B4A]">On track</span>
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-white text-[#697180] ring-1 ring-[#E3E6EB]">9 days left</span>
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                    {boardColumns.map((col) => (
                        <div key={col.title} className="bg-[#EEF0F4] rounded-md p-1.5">
                            <div className="flex items-center justify-between px-1 pb-1.5">
                                <span className="text-[9px] font-bold text-[#697180] uppercase tracking-wide">{col.title}</span>
                                <span className="text-[9px] font-bold text-[#9AA2B1]">{col.cards.length}</span>
                            </div>
                            <div className="space-y-1.5">
                                {col.cards.map((card) => (
                                    <div key={card.text} className="bg-white rounded shadow-sm p-1.5">
                                        <span className={`inline-block h-1 w-6 rounded-full ${card.tone} mb-1`} />
                                        <p className="text-[9px] font-semibold text-[#1B1F27] leading-snug">{card.text}</p>
                                        <div className="flex items-center justify-between mt-1">
                                            <span className="text-[8px] text-[#9AA2B1] font-medium">{card.label}</span>
                                            <span className="text-[8px] text-[#9AA2B1] font-bold">{card.meta}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>

        {/* floating ticket card */}
        <div className="hidden sm:block absolute -left-6 bottom-8 w-[210px] bg-white rounded-lg shadow-[0_18px_40px_-12px_rgba(3,10,24,0.45)] ring-1 ring-black/5 p-3">
            <div className="flex items-center justify-between mb-1.5">
                <span className="text-[9px] font-bold text-[#9AA2B1]">SUP-2041</span>
                <Pill className="bg-[#FBEAE7] text-[#C0442E]">
                    <Clock size={8} /> SLA 1h 12m
                </Pill>
            </div>
            <p className="text-[10px] font-semibold text-[#1B1F27] leading-snug">Checkout fails on Safari 17</p>
            <div className="flex items-center gap-1.5 mt-2">
                <span className="w-4 h-4 rounded-full bg-[#CF4E42] text-white text-[7px] font-bold flex items-center justify-center">K</span>
                <span className="text-[8px] text-[#697180]">Assigned to Kim</span>
            </div>
        </div>

        {/* floating AI card */}
        <div className="hidden sm:block absolute -right-4 top-16 w-[190px] bg-[#1B1F27] rounded-lg shadow-[0_18px_40px_-12px_rgba(3,10,24,0.6)] p-3 ring-1 ring-white/10">
            <div className="flex items-center gap-1.5 mb-1.5">
                <Sparkles size={11} className="text-[#62C4DC]" />
                <span className="text-[9px] font-bold text-[#62C4DC] uppercase tracking-wider">AI Copilot</span>
            </div>
            <p className="text-[9px] text-white/85 leading-relaxed">
                Split “SLA engine” into 4 subtasks with estimates?
            </p>
            <div className="mt-2 h-1 w-full rounded-full bg-white/15 overflow-hidden">
                <div className="h-full w-2/3 bg-[#2F9E63]" />
            </div>
        </div>
    </div>
);

/* ------------------------------------------------------------------ */
/* Data                                                               */
/* ------------------------------------------------------------------ */

const features = [
    {
        icon: KanbanSquare,
        title: 'Kanban, Gantt & Timeline',
        body: 'Drag tasks across statuses, reschedule dependencies with a drag, and see every project on one timeline.',
        accent: 'bg-[#E6F0F9] text-[#3B54D6]',
    },
    {
        icon: MessageSquare,
        title: 'Ticketing with real SLAs',
        body: 'Queues, priorities and response/resolution clocks with automatic escalation when a deadline slips.',
        accent: 'bg-[#E6F4EC] text-[#1F6B4A]',
    },
    {
        icon: Sparkles,
        title: 'AI Copilot built in',
        body: 'Break epics into subtasks, draft sprint plans, summarise blockers and auto-triage incoming tickets.',
        accent: 'bg-[#F0EDFB] text-[#5E4DB2]',
    },
    {
        icon: Zap,
        title: 'Automation & webhooks',
        body: 'Trigger–action rules on status changes, assignments and due dates, with live delivery pings to your services.',
        accent: 'bg-[#FAF0D3] text-[#7A5D00]',
    },
    {
        icon: BarChart3,
        title: 'Reports & portfolios',
        body: 'Workload, velocity and timesheets rolled up from tasks to portfolios, so leadership sees the same truth.',
        accent: 'bg-[#E6F0F9] text-[#3B54D6]',
    },
    {
        icon: ShieldCheck,
        title: 'Roles, approvals & audit',
        body: 'Admin, manager, developer and viewer roles, approval flows, and a public portal for guest requests.',
        accent: 'bg-[#E6F4EC] text-[#1F6B4A]',
    },
];

const modules = [
    { icon: KanbanSquare, name: 'Boards', copy: 'Drag-and-drop work, points and filters.' },
    { icon: Layers, name: 'Epics', copy: 'Group work under outcomes that ship.' },
    { icon: GanttChartSquare, name: 'Gantt', copy: 'Dependencies and rescheduling in one view.' },
    { icon: MessageSquare, name: 'Tickets', copy: 'Support queues linked to real tasks.' },
    { icon: Clock, name: 'SLAs', copy: 'Response and resolution clocks that escalate.' },
    { icon: BarChart3, name: 'Reports', copy: 'Velocity, workload and delivery health.' },
    { icon: BookOpen, name: 'Knowledge', copy: 'Runbooks and docs next to the work.' },
    { icon: Zap, name: 'Automation', copy: 'Rules and webhooks without a script.' },
];

const roles = [
    {
        title: 'Engineering & delivery',
        icon: KanbanSquare,
        points: ['Sprints, backlog and capacity planning', 'Gantt dependencies that stay honest', 'Timesheets and workload signals'],
    },
    {
        title: 'Support & success',
        icon: MessageSquare,
        points: ['One queue per tier and product line', 'Auto-triage by priority and category', 'Convert a ticket into a sprint task'],
    },
    {
        title: 'Leaders & stakeholders',
        icon: BarChart3,
        points: ['Portfolio rollups and release health', 'Executive briefs generated by AI', 'Approvals with a clear audit trail'],
    },
];

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */

const Landing = () => {
    const [mobileOpen, setMobileOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 12);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    return (
        <div className="bg-white text-[#1B1F27] font-sans overflow-x-hidden">
            <style>{`
                @keyframes float-y {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-10px); }
                }
                @keyframes rise {
                    from { opacity: 0; transform: translateY(18px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .lp-float { animation: float-y 7s ease-in-out infinite; }
                .lp-rise { animation: rise 0.7s cubic-bezier(0.22, 1, 0.36, 1) both; }
                .lp-rise-2 { animation-delay: .1s; }
                .lp-rise-3 { animation-delay: .2s; }
                .lp-grid {
                    background-image:
                        linear-gradient(to right, rgba(255,255,255,0.055) 1px, transparent 1px),
                        linear-gradient(to bottom, rgba(255,255,255,0.055) 1px, transparent 1px);
                    background-size: 48px 48px;
                }
                .lp-mask {
                    -webkit-mask-image: radial-gradient(ellipse 80% 70% at 50% 30%, #000 40%, transparent 100%);
                    mask-image: radial-gradient(ellipse 80% 70% at 50% 30%, #000 40%, transparent 100%);
                }
                @media (prefers-reduced-motion: reduce) {
                    .lp-float, .lp-rise, .lp-rise-2, .lp-rise-3 { animation: none; }
                }
            `}</style>

            {/* ---------------- Nav ---------------- */}
            <header
                className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${scrolled ? 'bg-[#101318]/90 backdrop-blur-md shadow-[0_1px_0_rgba(255,255,255,0.08)]' : 'bg-transparent'}`}
            >
                <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
                    <Link to="/" aria-label="Mbabali home">
                        <Logo />
                    </Link>

                    <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-white/75">
                        <a href="#features" className="hover:text-white transition">Features</a>
                        <a href="#modules" className="hover:text-white transition">Modules</a>
                        <a href="#ai" className="hover:text-white transition">AI Copilot</a>
                        <a href="#tickets" className="hover:text-white transition">Support</a>
                    </nav>

                    <div className="hidden md:flex items-center gap-2">
                        <Link
                            to="/login"
                            className="px-3.5 py-2 text-[13px] font-semibold text-white/90 hover:text-white hover:bg-white/10 rounded-md transition"
                        >
                            Log in
                        </Link>
                        <Link
                            to="/signup"
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold bg-[#3B54D6] hover:bg-[#026AA7] text-white rounded-md transition shadow-[0_6px_18px_-6px_rgba(0,121,191,0.9)]"
                        >
                            Get started
                            <ArrowRight size={14} />
                        </Link>
                    </div>

                    <button
                        onClick={() => setMobileOpen((v) => !v)}
                        className="md:hidden p-2 rounded-md text-white hover:bg-white/10 transition"
                        aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
                    >
                        {mobileOpen ? <X size={20} /> : <Menu size={20} />}
                    </button>
                </div>

                {mobileOpen && (
                    <div className="md:hidden bg-[#101318] border-t border-white/10 px-5 pb-5 pt-2 space-y-1">
                        {[
                            ['Features', '#features'],
                            ['Modules', '#modules'],
                            ['AI Copilot', '#ai'],
                            ['Support', '#tickets'],
                        ].map(([label, href]) => (
                            <a
                                key={href}
                                href={href}
                                onClick={() => setMobileOpen(false)}
                                className="block px-2 py-2.5 text-sm font-medium text-white/80 hover:text-white"
                            >
                                {label}
                            </a>
                        ))}
                        <div className="pt-3 flex flex-col gap-2">
                            <Link to="/login" className="px-4 py-2.5 text-sm font-semibold text-center text-white border border-white/20 rounded-md">
                                Log in
                            </Link>
                            <Link to="/signup" className="px-4 py-2.5 text-sm font-bold text-center bg-[#3B54D6] text-white rounded-md">
                                Get started
                            </Link>
                        </div>
                    </div>
                )}
            </header>

            {/* ---------------- Hero ---------------- */}
            <section className="relative bg-[#101318] pt-28 sm:pt-32 pb-20 sm:pb-28 overflow-hidden">
                <div className="absolute inset-0 lp-grid lp-mask" aria-hidden="true" />

                <div className="relative max-w-7xl mx-auto px-5 sm:px-8">
                    <div className="grid lg:grid-cols-[1.05fr_1fr] gap-14 lg:gap-10 items-center">
                        <div>
                            <div className="lp-rise inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] pl-1.5 pr-3 py-1.5 mb-7">
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#2F9E63] text-[#08240C] text-[10px] font-bold px-2 py-0.5">
                                    <Sparkles size={9} /> NEW
                                </span>
                                <span className="text-[12px] font-medium text-white/80">AI Copilot for sprints & support tickets</span>
                            </div>

                            <h1 className="lp-rise lp-rise-2 font-display text-[34px] leading-[1.08] sm:text-[44px] lg:text-[50px] font-bold tracking-[-0.03em] text-white">
                                Every project, ticket
                                <br className="hidden sm:block" /> and sprint in one place.
                            </h1>

                            <p className="lp-rise lp-rise-3 mt-6 text-[15px] sm:text-[17px] leading-relaxed text-white/65 max-w-xl">
                                Mbabali is an open-source work management ecosystem — agile boards, Gantt
                                planning, customer support with automated SLAs, and an AI copilot that drafts
                                the work for you.
                            </p>

                            <div className="lp-rise lp-rise-3 mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                                <Link
                                    to="/signup"
                                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[#3B54D6] hover:bg-[#026AA7] text-white text-[14px] font-bold transition shadow-[0_14px_30px_-10px_rgba(0,121,191,0.95)]"
                                >
                                    Start free
                                    <ArrowRight size={16} />
                                </Link>
                                <Link
                                    to="/login"
                                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white text-[14px] font-semibold border border-white/15 transition"
                                >
                                    <Play size={14} /> Sign in to workspace
                                </Link>
                            </div>

                            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-white/45">
                                <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={13} className="text-[#2F9E63]" /> Open-source & self-hostable</span>
                                <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={13} className="text-[#2F9E63]" /> SQLite or PostgreSQL</span>
                                <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={13} className="text-[#2F9E63]" /> No credit card</span>
                            </div>
                        </div>

                        <div className="lp-rise lp-rise-3 lg:pl-4">
                            <div className="lp-float">
                                <AppMock />
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ---------------- Module marquee / strip ---------------- */}
            <section className="bg-[#1B1F27] border-t border-white/10">
                <div className="max-w-7xl mx-auto px-5 sm:px-8 py-5 flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
                    <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">One workspace</span>
                    {['Boards', 'Epics', 'Gantt', 'Ticketing', 'SLA', 'Automation', 'Reports', 'Timeline'].map((item) => (
                        <span key={item} className="text-[13px] font-semibold text-white/70">{item}</span>
                    ))}
                </div>
            </section>

            {/* ---------------- Features ---------------- */}
            <section id="features" className="py-20 sm:py-28 bg-[#FBFBFC]">
                <div className="max-w-7xl mx-auto px-5 sm:px-8">
                    <div className="max-w-2xl">
                        <SectionLabel>What's inside</SectionLabel>
                        <h2 className="font-display text-[30px] sm:text-[42px] font-extrabold tracking-[-0.02em] leading-[1.1]">
                            The whole delivery story — not just a board.
                        </h2>
                        <p className="mt-4 text-[15px] leading-relaxed text-[#697180]">
                            Plan the work, ship it, support the customers it touches, and report on all of it
                            without stitching four tools together.
                        </p>
                    </div>

                    <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {features.map((f) => (
                            <div
                                key={f.title}
                                className="group bg-white rounded-xl border border-[#E3E6EB] p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C9CFD9] hover:shadow-[0_18px_40px_-24px_rgba(23,43,77,0.45)]"
                            >
                                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${f.accent}`}>
                                    <f.icon size={19} />
                                </div>
                                <h3 className="mt-5 font-display text-[17px] font-bold tracking-tight">{f.title}</h3>
                                <p className="mt-2 text-[13.5px] leading-relaxed text-[#697180]">{f.body}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ---------------- Modules grid ---------------- */}
            <section id="modules" className="py-20 sm:py-24 bg-white border-y border-[#E3E6EB]">
                <div className="max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-[0.9fr_1.1fr] gap-12 lg:gap-16 items-center">
                    <div>
                        <SectionLabel>Nine modules, no seams</SectionLabel>
                        <h2 className="font-display text-[30px] sm:text-[40px] font-extrabold tracking-[-0.02em] leading-[1.1]">
                            Switch views without switching context.
                        </h2>
                        <p className="mt-4 text-[15px] leading-relaxed text-[#697180]">
                            The same task appears on the board, the Gantt, the calendar and the report.
                            Update it once and every teammate sees the change — no exports, no duplicate rows.
                        </p>
                        <div className="mt-7 space-y-3">
                            {[
                                'Convert a support ticket straight into a sprint task',
                                'Starred boards and saved filters per person',
                                'Global search across tasks, tickets and docs',
                            ].map((line) => (
                                <div key={line} className="flex items-start gap-2.5">
                                    <CheckCircle2 size={16} className="text-[#2F9E63] mt-0.5 shrink-0" />
                                    <span className="text-[13.5px] text-[#4B5563]">{line}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        {modules.map((m) => (
                            <div
                                key={m.name}
                                className="flex items-start gap-3 rounded-lg border border-[#E3E6EB] bg-[#FBFBFC] p-4 hover:bg-white hover:shadow-sm transition"
                            >
                                <span className="w-8 h-8 shrink-0 rounded-md bg-white border border-[#E3E6EB] flex items-center justify-center text-[#3B54D6]">
                                    <m.icon size={15} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[13px] font-bold">{m.name}</p>
                                    <p className="text-[11.5px] text-[#697180] leading-snug mt-0.5">{m.copy}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ---------------- AI ---------------- */}
            <section id="ai" className="relative bg-[#101318] py-20 sm:py-28 overflow-hidden">
                <div className="absolute inset-0 lp-grid opacity-60" aria-hidden="true" />

                <div className="relative max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-2 gap-14 items-center">
                    <div>
                        <div className="inline-flex items-center gap-2 rounded-full border border-[#62C4DC]/25 bg-[#62C4DC]/10 px-3 py-1.5 mb-6">
                            <Sparkles size={12} className="text-[#62C4DC]" />
                            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#62C4DC]">AI Copilot</span>
                        </div>
                        <h2 className="font-display text-[30px] sm:text-[42px] font-extrabold tracking-[-0.02em] leading-[1.08] text-white">
                            Less writing tickets.
                            <br /> More shipping them.
                        </h2>
                        <p className="mt-4 text-[15px] leading-relaxed text-white/60 max-w-lg">
                            The copilot reads your backlog, estimates, priorities and blockers — then drafts the
                            next step for you to approve. Works with OpenAI, and falls back to a built-in
                            heuristic engine when there is no key configured.
                        </p>

                        <div className="mt-8 grid sm:grid-cols-2 gap-4">
                            {[
                                ['Break down epics', 'Subtasks with estimates and priorities, created in one click.'],
                                ['Plan the sprint', 'Recommendations drawn from real backlog context.'],
                                ['Summarise for leaders', 'Executive briefs on progress and blockers.'],
                                ['Triage tickets', 'Priority, category and an SLA target per ticket.'],
                            ].map(([title, copy]) => (
                                <div key={title} className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
                                    <p className="text-[13px] font-bold text-white">{title}</p>
                                    <p className="text-[12px] text-white/55 leading-snug mt-1">{copy}</p>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* copilot mock */}
                    <div className="relative">
                        <div className="rounded-xl bg-[#111A2B] ring-1 ring-white/10 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] overflow-hidden">
                            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                                <div className="flex items-center gap-2">
                                    <span className="w-6 h-6 rounded bg-[#3B54D6] flex items-center justify-center">
                                        <Sparkles size={12} className="text-white" />
                                    </span>
                                    <span className="text-[12px] font-bold text-white">Sprint 14 planner</span>
                                </div>
                                <span className="text-[10px] font-semibold text-[#2F9E63] bg-[#2F9E63]/10 px-2 py-0.5 rounded-full">Ready</span>
                            </div>

                            <div className="p-4 space-y-3">
                                <div className="ml-auto max-w-[80%] rounded-lg rounded-br-sm bg-[#3B54D6] px-3 py-2">
                                    <p className="text-[11.5px] text-white leading-snug">Plan the next sprint for payments — we have 2 engineers for 9 days.</p>
                                </div>
                                <div className="max-w-[88%] rounded-lg rounded-bl-sm bg-white/[0.06] px-3 py-2.5 ring-1 ring-white/10">
                                    <p className="text-[11.5px] text-white/80 leading-relaxed">
                                        Based on backlog priority and capacity, I suggest 3 tasks (13 pts):
                                    </p>
                                    <ul className="mt-2 space-y-1.5">
                                        {[
                                            ['SLA escalation rules engine', '5 pts · High'],
                                            ['Webhook retry policy for 5xx', '3 pts · Medium'],
                                            ['Board filters & saved views', '5 pts · Medium'],
                                        ].map(([task, meta]) => (
                                            <li key={task} className="flex items-center justify-between gap-2 rounded bg-white/[0.05] px-2 py-1.5">
                                                <span className="text-[11px] text-white/85 leading-snug">{task}</span>
                                                <span className="text-[9.5px] font-semibold text-[#62C4DC] whitespace-nowrap">{meta}</span>
                                            </li>
                                        ))}
                                    </ul>
                                    <div className="mt-3 flex items-center gap-2">
                                        <span className="px-2.5 py-1 rounded bg-[#2F9E63] text-[#08240C] text-[10px] font-bold">Create 3 tasks</span>
                                        <span className="px-2.5 py-1 rounded border border-white/15 text-white/60 text-[10px] font-semibold">Regenerate</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <p className="text-[11px] text-white/35 mt-3 text-center">Sample output — your backlog drives the suggestions.</p>
                    </div>
                </div>
            </section>

            {/* ---------------- Ticketing ---------------- */}
            <section id="tickets" className="py-20 sm:py-28 bg-[#FBFBFC]">
                <div className="max-w-7xl mx-auto px-5 sm:px-8">
                    <div className="grid lg:grid-cols-2 gap-14 items-center">
                        {/* queue mock */}
                        <div className="order-2 lg:order-1">
                            <div className="rounded-xl bg-white border border-[#E3E6EB] shadow-[0_24px_60px_-30px_rgba(23,43,77,0.4)] overflow-hidden">
                                <div className="px-4 py-3 border-b border-[#E3E6EB] flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <MessageSquare size={14} className="text-[#3B54D6]" />
                                        <span className="text-[12px] font-bold">Support queue · Tier 1</span>
                                    </div>
                                    <span className="text-[10px] font-bold text-[#697180] bg-[#EEF0F4] px-2 py-0.5 rounded">24 open</span>
                                </div>
                                <div className="divide-y divide-[#F0F1F4]">
                                    {[
                                        { id: 'SUP-2041', title: 'Checkout fails on Safari 17', pri: 'Critical', tone: 'bg-[#FBEAE7] text-[#C0442E]', sla: '1h 12m', slaTone: 'text-[#C0442E]' },
                                        { id: 'SUP-2038', title: 'Invoice export missing VAT column', pri: 'High', tone: 'bg-[#FBF6E7] text-[#7A5D00]', sla: '4h 40m', slaTone: 'text-[#7A5D00]' },
                                        { id: 'SUP-2035', title: 'SSO redirect loop after upgrade', pri: 'Medium', tone: 'bg-[#E6F0F9] text-[#3B54D6]', sla: '9h 05m', slaTone: 'text-[#697180]' },
                                    ].map((t) => (
                                        <div key={t.id} className="px-4 py-3 flex items-center gap-3 hover:bg-[#FBFBFC] transition">
                                            <span className="w-1.5 h-8 rounded-full bg-[#E3E6EB]" />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-[10px] font-bold text-[#9AA2B1]">{t.id}</p>
                                                <p className="text-[12.5px] font-semibold text-[#1B1F27] truncate">{t.title}</p>
                                            </div>
                                            <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded ${t.tone}`}>{t.pri}</span>
                                            <span className={`text-[10px] font-bold inline-flex items-center gap-1 ${t.slaTone}`}>
                                                <Clock size={10} /> {t.sla}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                                <div className="px-4 py-3 bg-[#FBFBFC] border-t border-[#E3E6EB] flex items-center justify-between">
                                    <span className="text-[10.5px] text-[#697180] inline-flex items-center gap-1.5">
                                        <Sparkles size={11} className="text-[#5E4DB2]" />
                                        Auto-triaged: priority, category and SLA target
                                    </span>
                                    <span className="text-[10px] font-bold text-[#1F6B4A] bg-[#E6F4EC] px-2 py-0.5 rounded">100% routed</span>
                                </div>
                            </div>
                        </div>

                        <div className="order-1 lg:order-2">
                            <SectionLabel>Native helpdesk</SectionLabel>
                            <h2 className="font-display text-[30px] sm:text-[40px] font-extrabold tracking-[-0.02em] leading-[1.1]">
                                Support that shares the same backlog as the build.
                            </h2>
                            <p className="mt-4 text-[15px] leading-relaxed text-[#697180]">
                                Customers report issues, the copilot triages them, SLA clocks start ticking, and a
                                one-click conversion turns the worst bug into the next sprint task — with the
                                conversation attached.
                            </p>
                            <div className="mt-7 grid sm:grid-cols-2 gap-3">
                                {[
                                    ['Multi-tier SLA policies', 'Separate response and resolution targets.'],
                                    ['Breach escalation', 'Rules fire before the deadline does.'],
                                    ['Public guest portal', 'No-account submissions, routed instantly.'],
                                    ['Ticket → task link', 'No duplicate entry, no lost context.'],
                                ].map(([title, copy]) => (
                                    <div key={title} className="rounded-lg border border-[#E3E6EB] bg-white p-4">
                                        <p className="text-[13px] font-bold">{title}</p>
                                        <p className="text-[12px] text-[#697180] leading-snug mt-1">{copy}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ---------------- Roles ---------------- */}
            <section className="py-20 sm:py-24 bg-white border-y border-[#E3E6EB]">
                <div className="max-w-7xl mx-auto px-5 sm:px-8">
                    <div className="text-center max-w-2xl mx-auto">
                        <SectionLabel>Built for the whole team</SectionLabel>
                        <h2 className="font-display text-[30px] sm:text-[40px] font-extrabold tracking-[-0.02em] leading-[1.1]">
                            Everyone starts their day in the same place.
                        </h2>
                    </div>

                    <div className="mt-12 grid md:grid-cols-3 gap-4">
                        {roles.map((r) => (
                            <div key={r.title} className="rounded-xl border border-[#E3E6EB] bg-[#FBFBFC] p-6">
                                <div className="flex items-center gap-2.5">
                                    <span className="w-9 h-9 rounded-lg bg-white border border-[#E3E6EB] flex items-center justify-center text-[#3B54D6]">
                                        <r.icon size={17} />
                                    </span>
                                    <h3 className="font-display text-[16px] font-bold tracking-tight">{r.title}</h3>
                                </div>
                                <ul className="mt-4 space-y-2">
                                    {r.points.map((p) => (
                                        <li key={p} className="flex items-start gap-2 text-[13px] text-[#4B5563]">
                                            <CheckCircle2 size={14} className="text-[#2F9E63] mt-0.5 shrink-0" />
                                            <span className="leading-snug">{p}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ---------------- CTA ---------------- */}
            <section className="relative bg-[#1B1F27] py-20 sm:py-24 overflow-hidden">
                <div className="absolute inset-0 lp-grid opacity-70" aria-hidden="true" />

                <div className="relative max-w-3xl mx-auto px-5 sm:px-8 text-center">
                    <div className="inline-flex items-center gap-2 mb-6">
                        <Star size={14} className="text-[#E8B33A]" fill="#E8B33A" />
                        <span className="text-[12px] font-semibold text-white/60">Open-source, self-hosted, yours</span>
                    </div>
                    <h2 className="font-display text-[32px] sm:text-[46px] font-extrabold tracking-[-0.025em] leading-[1.08] text-white">
                        Bring the board, the backlog and the helpdesk together.
                    </h2>
                    <p className="mt-4 text-[15px] text-white/60 max-w-xl mx-auto">
                        Create a workspace in a minute. Invite the team, import the backlog, and let the copilot
                        handle the first pass.
                    </p>

                    <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
                        <Link
                            to="/signup"
                            className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-lg bg-white text-[#1B1F27] text-[14px] font-bold hover:bg-[#F6F7F9] transition shadow-lg"
                        >
                            Create your workspace
                            <ArrowRight size={16} />
                        </Link>
                        <Link
                            to="/portal"
                            className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-lg border border-white/20 text-white text-[14px] font-semibold hover:bg-white/10 transition"
                        >
                            <Users size={15} /> Submit a support request
                        </Link>
                    </div>

                    <p className="mt-6 text-[11.5px] text-white/35">
                        Already have access?{' '}
                        <Link to="/login" className="text-white/70 underline decoration-white/30 hover:decoration-white">
                            Log in
                        </Link>
                    </p>
                </div>
            </section>

            {/* ---------------- Footer ---------------- */}
            <footer className="bg-[#101318] border-t border-white/10">
                <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14">
                    <div className="grid md:grid-cols-[1.4fr_1fr_1fr_1fr] gap-10">
                        <div>
                            <Logo />
                            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45 max-w-xs">
                                Omni-PMS by Mbabali — an intelligent project management and ticketing system
                                for teams that ship and support.
                            </p>
                        </div>

                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/35 mb-3">Product</p>
                            <ul className="space-y-2 text-[12.5px] text-white/60">
                                <li><a href="#features" className="hover:text-white transition">Features</a></li>
                                <li><a href="#modules" className="hover:text-white transition">Modules</a></li>
                                <li><a href="#ai" className="hover:text-white transition">AI Copilot</a></li>
                                <li><a href="#tickets" className="hover:text-white transition">Ticketing</a></li>
                            </ul>
                        </div>

                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/35 mb-3">Get started</p>
                            <ul className="space-y-2 text-[12.5px] text-white/60">
                                <li><Link to="/signup" className="hover:text-white transition">Create an account</Link></li>
                                <li><Link to="/login" className="hover:text-white transition">Log in</Link></li>
                                <li><Link to="/portal" className="hover:text-white transition">Support portal</Link></li>
                                <li>
                                    <a
                                        href="https://github.com/faisalkimz/Project-manage-and-ticketing-system"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="hover:text-white transition"
                                    >
                                        Source on GitHub
                                    </a>
                                </li>
                            </ul>
                        </div>

                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/35 mb-3">Developer</p>
                            <ul className="space-y-2 text-[12.5px] text-white/60">
                                <li><a href="http://localhost:8000/api/docs/" target="_blank" rel="noreferrer" className="hover:text-white transition">API reference</a></li>
                                <li><a href="http://localhost:8000/api/redoc/" target="_blank" rel="noreferrer" className="hover:text-white transition">OpenAPI spec</a></li>
                                <li><span className="text-white/35">MIT licensed</span></li>
                            </ul>
                        </div>
                    </div>

                    <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
                        <p className="text-[11.5px] text-white/35">© {new Date().getFullYear()} Mbabali · Omni-PMS</p>
                        <div className="flex items-center gap-5 text-[11.5px] text-white/35">
                            <Link to="/portal" className="hover:text-white/70 transition">Support</Link>
                            <a href="#features" className="hover:text-white/70 transition">Overview</a>
                            <Link to="/login" className="hover:text-white/70 transition">Sign in</Link>
                        </div>
                    </div>
                </div>
            </footer>
        </div>
    );
};

export default Landing;
