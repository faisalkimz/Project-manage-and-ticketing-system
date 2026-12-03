import { Link } from 'react-router-dom';

/**
 * Shared frame for sign-in and sign-up: a quiet product panel on the left,
 * the form on the right. No decorative artwork — the product itself is the
 * argument.
 */
const AuthShell = ({ children }) => (
    <div className="min-h-screen bg-white flex">
        {/* Product panel */}
        <aside className="hidden lg:flex w-[44%] max-w-[520px] shrink-0 flex-col justify-between bg-[#14181D] px-12 py-10">
            <Link to="/" className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-[4px] bg-white text-[#14181D] font-bold text-[13px] flex items-center justify-center">
                    M
                </span>
                <span className="text-[13px] font-semibold text-white tracking-[-0.01em]">Mbabali</span>
            </Link>

            <div>
                <h2 className="text-[26px] leading-[1.25] font-semibold text-white tracking-[-0.02em] max-w-[360px]">
                    Projects, tickets and the work in between — in one place.
                </h2>
                <p className="mt-3 text-[13px] leading-relaxed text-white/50 max-w-[340px]">
                    Boards for delivery, a helpdesk with real SLAs, and reporting your team will
                    actually read.
                </p>

                <ul className="mt-8 space-y-2.5">
                    {[
                        'Kanban boards, lists and timelines',
                        'Sprints, epics and portfolios',
                        'Support queue with SLA tracking',
                        'Timesheets, approvals and automations',
                    ].map(item => (
                        <li key={item} className="flex items-center gap-2.5 text-[12.5px] text-white/60">
                            <span className="w-1 h-1 rounded-full bg-white/30 shrink-0" />
                            {item}
                        </li>
                    ))}
                </ul>
            </div>

            <p className="text-[11px] text-white/25">
                © {new Date().getFullYear()} Mbabali. Built for teams that ship.
            </p>
        </aside>

        {/* Form column */}
        <main className="flex-1 flex flex-col items-center justify-center px-5 py-12">
            <div className="w-full max-w-[360px]">
                <Link to="/" className="lg:hidden flex items-center gap-2 mb-8">
                    <span className="w-6 h-6 rounded-[4px] bg-[#14181D] text-white font-bold text-[13px] flex items-center justify-center">
                        M
                    </span>
                    <span className="text-[13px] font-semibold text-[#1B1F27]">Mbabali</span>
                </Link>
                {children}
            </div>
        </main>
    </div>
);

export default AuthShell;
