import { Keyboard, X } from 'lucide-react';

const GO_SHORTCUTS = [
    { key: 'h', label: 'Home', path: '/' },
    { key: 'p', label: 'Projects', path: '/projects' },
    { key: 't', label: 'Tickets', path: '/tickets' },
    { key: 'm', label: 'My tasks', path: '/my-tasks' },
    { key: 'f', label: 'Favourites', path: '/favourites' },
    { key: 'a', label: 'Approvals', path: '/approvals' },
    { key: 'r', label: 'Reports', path: '/reports' },
    { key: 'k', label: 'Knowledge', path: '/knowledge' },
];

export const SHORTCUT_TARGETS = Object.fromEntries(
    GO_SHORTCUTS.map(({ key, path }) => [key, path]),
);

const GROUPS = [
    {
        title: 'Search and help',
        items: [
            { keys: ['Ctrl / ⌘', 'K'], label: 'Open search' },
            { keys: ['/'], label: 'Open search' },
            { keys: ['?'], label: 'Show keyboard shortcuts' },
            { keys: ['Esc'], label: 'Close search or help' },
        ],
    },
    {
        title: 'Go to',
        then: true,
        items: GO_SHORTCUTS.map(({ key, label }) => ({
            keys: ['G', key.toUpperCase()],
            label,
        })),
    },
];

const ShortcutsModal = ({ onClose }) => (
    <div
        className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-[#14181D]/45 animate-fade-in"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
    >
        <div
            className="w-full max-w-lg bg-white rounded-lg shadow-[0_24px_48px_-12px_rgba(20,24,29,0.28)] border border-[#E3E6EB] overflow-hidden animate-scale-in"
            onClick={(e) => e.stopPropagation()}
        >
            <div className="flex items-center gap-2 px-4 py-3 border-b border-[#E3E6EB] bg-[#FBFBFC]">
                <Keyboard size={16} className="text-[#697180]" />
                <h2 className="text-sm font-semibold text-[#1B1F27]">Keyboard shortcuts</h2>
                <button
                    onClick={onClose}
                    className="ml-auto p-1 rounded text-[#697180] hover:bg-[#EEF0F4]"
                    aria-label="Close keyboard shortcuts"
                >
                    <X size={16} />
                </button>
            </div>

            <div className="p-4 space-y-5">
                {GROUPS.map((group) => (
                    <section key={group.title}>
                        <h3 className="text-[11px] font-bold uppercase tracking-wide text-[#697180] mb-2">
                            {group.title}
                        </h3>
                        <div className="space-y-1">
                            {group.items.map((item) => (
                                <div
                                    key={item.label}
                                    className="flex items-center justify-between gap-4 py-1.5"
                                >
                                    <span className="text-[13px] text-[#4B5563]">{item.label}</span>
                                    <span className="flex items-center gap-1 shrink-0">
                                        {item.keys.map((key, index) => (
                                            <span key={`${item.label}-${key}`} className="flex items-center gap-1">
                                                {index > 0 && group.then && (
                                                    <span className="text-[10px] text-[#9AA2B1]">then</span>
                                                )}
                                                <kbd className="kbd">{key}</kbd>
                                            </span>
                                        ))}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </section>
                ))}
                <p className="text-[11.5px] text-[#9AA2B1] border-t border-[#EEF0F4] pt-3">
                    Shortcuts do not run while you type in a field.
                </p>
            </div>
        </div>
    </div>
);

export default ShortcutsModal;
