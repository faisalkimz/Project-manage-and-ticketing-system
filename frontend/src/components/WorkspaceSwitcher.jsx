import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Check, ChevronDown, Plus } from 'lucide-react';
import useWorkspaceStore from '../store/workspaceStore';

const WorkspaceSwitcher = () => {
    const {
        workspaces, activeWorkspaceId, fetchWorkspaces, setActiveWorkspace, loaded,
    } = useWorkspaceStore();
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!loaded) fetchWorkspaces().catch(() => {});
    }, [loaded, fetchWorkspaces]);

    useEffect(() => {
        const onClick = (e) => {
            if (ref.current && !ref.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener('mousedown', onClick);
        return () => document.removeEventListener('mousedown', onClick);
    }, []);

    const active = workspaces.find(ws => ws.id === activeWorkspaceId) || null;

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => setOpen(v => !v)}
                className="flex items-center gap-1.5 h-7 max-w-[190px] px-2 rounded border border-transparent hover:border-[#D5D9E0] hover:bg-[#F6F7F9] text-[#4B5563] transition-colors"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label="Switch workspace"
            >
                <Building2 size={14} className="shrink-0 text-[#697180]" />
                <span className="text-[12.5px] font-medium truncate">
                    {active ? active.name : 'Workspaces'}
                </span>
                <ChevronDown size={13} className="shrink-0 text-[#9AA2B1]" />
            </button>

            {open && (
                <div className="absolute left-0 top-9 w-64 py-1 bg-white border border-[#E3E6EB] rounded shadow-[0_12px_28px_-8px_rgba(20,24,29,0.18)] z-50 animate-scale-in">
                    <p className="px-3 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-[#9AA2B1]">
                        Your workspaces
                    </p>
                    {workspaces.length === 0 ? (
                        <p className="px-3 py-2 text-[12px] text-[#697180]">
                            No workspaces yet.
                        </p>
                    ) : (
                        <div className="max-h-64 overflow-y-auto">
                            {workspaces.map(ws => {
                                const isActive = ws.id === activeWorkspaceId;
                                return (
                                    <div
                                        key={ws.id}
                                        className="flex items-center gap-1 px-1"
                                    >
                                        <Link
                                            to={`/workspace/${ws.id}`}
                                            onClick={() => {
                                                setActiveWorkspace(ws.id);
                                                setOpen(false);
                                            }}
                                            className="flex-1 min-w-0 flex items-center gap-2 px-2 h-8 rounded text-[12.5px] text-[#4B5563] hover:bg-[#F6F7F9]"
                                        >
                                            <span className="w-5 h-5 rounded-[3px] bg-[#EEF0F4] text-[#4B5563] text-[9px] font-bold flex items-center justify-center shrink-0">
                                                {ws.name?.[0]?.toUpperCase() || 'W'}
                                            </span>
                                            <span className="truncate">{ws.name}</span>
                                            {isActive && <Check size={13} className="ml-auto shrink-0 text-[#3B54D6]" />}
                                        </Link>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    <div className="border-t border-[#E3E6EB] mt-1 pt-1">
                        <Link
                            to="/workspaces"
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2 px-3 h-8 text-[12.5px] text-[#4B5563] hover:bg-[#F6F7F9]"
                        >
                            <Building2 size={13} /> All workspaces
                        </Link>
                        <Link
                            to="/workspaces?create=1"
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2 px-3 h-8 text-[12.5px] text-[#4B5563] hover:bg-[#F6F7F9]"
                        >
                            <Plus size={13} /> Create workspace
                        </Link>
                    </div>
                </div>
            )}
        </div>
    );
};

export default WorkspaceSwitcher;
