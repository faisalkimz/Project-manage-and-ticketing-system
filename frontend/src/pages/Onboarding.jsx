import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import {
    ArrowRight, Layout, Briefcase, Kanban, Bug, Rocket, Layers, CheckCircle2,
} from 'lucide-react';
import { useToast } from '../components/Toast';
import useAuthStore from '../store/authStore';
import useWorkspaceStore from '../store/workspaceStore';

// Each template sets the four board columns, in the order of the default
// categories: To Do, In Progress, Review, Done.
const TEMPLATES = [
    {
        id: 'scrum',
        name: 'Scrum / Agile Sprint',
        desc: 'Columns: Backlog, In Progress, Ready for Review, Done.',
        columns: ['Backlog', 'In Progress', 'Ready for Review', 'Done'],
        icon: Rocket,
        color: 'bg-[#3B54D6]',
    },
    {
        id: 'kanban',
        name: 'Kanban Flow',
        desc: 'Columns: Backlog, In Progress, Review, Done.',
        columns: ['Backlog', 'In Progress', 'Review', 'Done'],
        icon: Kanban,
        color: 'bg-[#2F9E63]',
    },
    {
        id: 'bug_tracker',
        name: 'Bug Tracker & Triage',
        desc: 'Columns: Open, In Progress, In Review, Closed.',
        columns: ['Open', 'In Progress', 'In Review', 'Closed'],
        icon: Bug,
        color: 'bg-[#C0442E]',
    },
    {
        id: 'roadmap',
        name: 'Product Roadmap & Portfolio',
        desc: 'Columns: Backlog, In Progress, In Review, Done.',
        columns: ['Backlog', 'In Progress', 'In Review', 'Done'],
        icon: Layers,
        color: 'bg-[#6B5285]',
    },
];

const Onboarding = () => {
    const [step, setStep] = useState(0);
    const [workspaceName, setWorkspaceName] = useState('');
    const [boardName, setBoardName] = useState('My First Sprint');
    const [selectedTemplate, setSelectedTemplate] = useState('scrum');
    const [emails, setEmails] = useState('');
    const [inviteRole, setInviteRole] = useState('EMPLOYEE');
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const { showToast } = useToast();

    const finishOnboarding = async () => {
        setLoading(true);
        let createdProjectId = null;
        try {
            // 1. Create the company and workspace. The first owner becomes
            // the ADMIN of the new company on the server.
            const trimmedWorkspace = workspaceName.trim();
            let teamId = null;
            let workspaceId = null;
            if (trimmedWorkspace) {
                try {
                    const orgRes = await api.post('/users/start-organisation/', {
                        name: trimmedWorkspace,
                    });
                    workspaceId = orgRes.data?.workspace?.id || null;
                    // Reload the profile so the sidebar shows the new ADMIN role.
                    await useAuthStore.getState().checkAuth();
                    await useWorkspaceStore.getState().fetchWorkspaces();
                } catch (err) {
                    const alreadyInCompany = err.response?.status === 400
                        && /already belongs to a company/i.test(err.response?.data?.error || '');
                    if (!alreadyInCompany) throw err;
                }

                const teamRes = await api.post('/users/teams/', {
                    name: trimmedWorkspace,
                    description: 'Primary Team Workspace',
                });
                teamId = teamRes.data.id;
            }

            // 2. Create the first project board and apply the template columns.
            if (boardName.trim()) {
                const template = TEMPLATES.find(t => t.id === selectedTemplate) || TEMPLATES[0];
                const payload = {
                    name: boardName.trim(),
                    description: `${template.name} board`,
                    status: 'ACTIVE',
                    team_id: teamId,
                };
                if (workspaceId) payload.workspace = workspaceId;
                const projRes = await api.post('/projects/projects/', payload);
                createdProjectId = projRes.data.id;

                try {
                    const statusRes = await api.post('/projects/statuses/from-defaults/', {
                        project: createdProjectId,
                    });
                    const columns = Array.isArray(statusRes.data) ? statusRes.data : [];
                    const pairs = columns.slice(0, template.columns.length);
                    for (let i = 0; i < pairs.length; i += 1) {
                        if (pairs[i].name !== template.columns[i]) {
                            await api.patch(`/projects/statuses/${pairs[i].id}/`, {
                                name: template.columns[i],
                            });
                        }
                    }
                } catch (err) {
                    console.error('Template column setup failed:', err);
                    showToast(
                        'The board was created, but the template columns could not be set. You can edit the columns in project Settings.',
                        'info',
                    );
                }
            }

            // 3. Send team invites if provided.
            if (emails.trim()) {
                const emailList = emails.split(',').map(e => e.trim()).filter(Boolean);
                let sent = 0;
                let failed = 0;
                for (const email of emailList) {
                    try {
                        await api.post('/users/invites/', { email, role_name: inviteRole });
                        sent += 1;
                    } catch (err) {
                        console.error('Invite error for', email, err);
                        failed += 1;
                    }
                }
                if (sent) showToast(`Sent ${sent} team invite(s).`, 'success');
                if (failed) showToast(`${failed} invite(s) failed. Check the email address and your role.`, 'error');
            }

            showToast('Workspace setup complete.', 'success');

            if (createdProjectId) {
                navigate(`/projects/${createdProjectId}`);
            } else {
                navigate('/');
            }
        } catch (error) {
            console.error('Onboarding error:', error);
            const detail = error.response?.data?.error
                || error.response?.data?.name?.[0]
                || error.response?.data?.detail
                || 'Please try again.';
            showToast(`Setup failed: ${detail}`, 'error');
            navigate(createdProjectId ? `/projects/${createdProjectId}` : '/');
        } finally {
            setLoading(false);
        }
    };

    const primaryButton = 'w-full py-3 bg-[#3B54D6] text-white font-semibold rounded hover:bg-[#2F45B5] disabled:opacity-50 transition flex items-center justify-center gap-2';
    const secondaryButton = 'px-4 py-3 text-sm font-semibold text-[#697180] hover:text-[#1B1F27] transition';
    const inputBox = 'flex items-center gap-3 border border-[#D5D9E0] rounded px-4 focus-within:border-[#3B54D6] transition bg-white';

    return (
        <div className="min-h-screen bg-[#F6F7F9] flex flex-col font-sans">
            <header className="h-16 bg-white border-b border-[#E3E6EB] px-6 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-[#3B54D6] rounded flex items-center justify-center font-bold text-white text-base">
                        M
                    </div>
                    <span className="font-semibold text-[#1B1F27] tracking-tight text-lg">Mbabali</span>
                </div>

                <div className="flex items-center gap-2">
                    {[0, 1, 2, 3].map((i) => (
                        <div
                            key={i}
                            className={`h-1.5 rounded-full transition-all duration-300 ${
                                i === step
                                    ? 'w-10 bg-[#3B54D6]'
                                    : i < step
                                        ? 'w-6 bg-[#2F9E63]'
                                        : 'w-6 bg-[#E3E6EB]'
                            }`}
                        />
                    ))}
                </div>

                <button
                    onClick={() => navigate('/')}
                    className="text-xs font-semibold text-[#697180] hover:text-[#1B1F27] transition"
                >
                    Skip setup
                </button>
            </header>

            <div className="flex-1 flex items-center justify-center p-6">
                <div className="w-full max-w-xl bg-white p-8 md:p-10 rounded border border-[#E3E6EB]">
                    {step === 0 && (
                        <div className="space-y-6 text-center">
                            <div className="w-14 h-14 bg-[#EEF0F4] text-[#3B54D6] rounded flex items-center justify-center mx-auto">
                                <Rocket className="w-7 h-7" />
                            </div>
                            <div>
                                <h1 className="text-2xl sm:text-3xl font-bold text-[#1B1F27]">
                                    Welcome to Mbabali
                                </h1>
                                <p className="text-[#697180] text-sm mt-2 max-w-md mx-auto">
                                    Sprints, boards, tickets, docs and reports for your team in one place.
                                </p>
                            </div>

                            <div className="pt-4">
                                <button
                                    onClick={() => setStep(1)}
                                    className={primaryButton}
                                >
                                    <span>Set up your workspace</span>
                                    <ArrowRight size={18} />
                                </button>
                            </div>
                        </div>
                    )}

                    {step === 1 && (
                        <div className="space-y-6">
                            <div>
                                <span className="text-xs font-semibold uppercase tracking-wider text-[#3B54D6]">
                                    Step 1 of 3
                                </span>
                                <h2 className="text-[20px] font-semibold text-[#1B1F27] mt-1">
                                    Name your workspace
                                </h2>
                                <p className="text-sm text-[#697180] mt-1">
                                    This is the company workspace for your team's projects, tickets and docs.
                                </p>
                            </div>

                            <div className="space-y-2">
                                <label className="text-xs font-semibold uppercase tracking-wider text-[#697180]">
                                    Workspace name
                                </label>
                                <div className={`${inputBox} px-4 py-3`}>
                                    <Briefcase className="text-[#697180] shrink-0" size={20} />
                                    <input
                                        autoFocus
                                        type="text"
                                        className="flex-1 outline-none text-[#1B1F27] bg-transparent font-medium"
                                        placeholder="e.g. Engineering Core, Acme Labs"
                                        value={workspaceName}
                                        onChange={(e) => setWorkspaceName(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && workspaceName.trim() && setStep(2)}
                                    />
                                </div>
                                <p className="text-[11px] text-[#697180]">
                                    You will be the admin of this workspace.
                                </p>
                            </div>

                            <div className="flex items-center gap-3 pt-4">
                                <button onClick={() => setStep(0)} className={secondaryButton}>
                                    Back
                                </button>
                                <button
                                    onClick={() => setStep(2)}
                                    disabled={!workspaceName.trim()}
                                    className={`${primaryButton} flex-1`}
                                >
                                    Continue
                                </button>
                            </div>
                        </div>
                    )}

                    {step === 2 && (
                        <div className="space-y-6">
                            <div>
                                <span className="text-xs font-semibold uppercase tracking-wider text-[#3B54D6]">
                                    Step 2 of 3
                                </span>
                                <h2 className="text-[20px] font-semibold text-[#1B1F27] mt-1">
                                    First board and columns
                                </h2>
                                <p className="text-sm text-[#697180] mt-1">
                                    Pick the board columns that fit your team. You can rename them later in project Settings.
                                </p>
                            </div>

                            <div className="space-y-2">
                                <label className="text-xs font-semibold uppercase tracking-wider text-[#697180]">
                                    First board name
                                </label>
                                <div className={`${inputBox} px-4 py-2.5`}>
                                    <Layout className="text-[#697180] shrink-0" size={18} />
                                    <input
                                        type="text"
                                        className="flex-1 outline-none text-[#1B1F27] bg-transparent font-medium text-sm"
                                        placeholder="e.g. Platform Revamp, Sprint Alpha"
                                        value={boardName}
                                        onChange={(e) => setBoardName(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                                {TEMPLATES.map((tpl) => {
                                    const isSelected = selectedTemplate === tpl.id;
                                    const Icon = tpl.icon;
                                    return (
                                        <button
                                            key={tpl.id}
                                            type="button"
                                            onClick={() => setSelectedTemplate(tpl.id)}
                                            className={`p-3.5 text-left rounded border transition relative flex flex-col justify-between ${
                                                isSelected
                                                    ? 'border-[#3B54D6] bg-[#F3F5FD]'
                                                    : 'border-[#D5D9E0] hover:border-[#B9BFC9] bg-white'
                                            }`}
                                        >
                                            <div className="flex items-start justify-between">
                                                <div className={`p-2 rounded ${tpl.color} text-white`}>
                                                    <Icon size={16} />
                                                </div>
                                                {isSelected && (
                                                    <CheckCircle2 size={18} className="text-[#3B54D6]" />
                                                )}
                                            </div>
                                            <div className="mt-2.5">
                                                <div className="font-semibold text-xs text-[#1B1F27]">{tpl.name}</div>
                                                <div className="text-[11px] text-[#697180] mt-0.5 leading-tight">
                                                    {tpl.desc}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="flex items-center gap-3 pt-2">
                                <button onClick={() => setStep(1)} className={secondaryButton}>
                                    Back
                                </button>
                                <button
                                    onClick={() => setStep(3)}
                                    disabled={!boardName.trim()}
                                    className={`${primaryButton} flex-1`}
                                >
                                    Continue
                                </button>
                            </div>
                        </div>
                    )}

                    {step === 3 && (
                        <div className="space-y-6">
                            <div>
                                <span className="text-xs font-semibold uppercase tracking-wider text-[#3B54D6]">
                                    Step 3 of 3
                                </span>
                                <h2 className="text-[20px] font-semibold text-[#1B1F27] mt-1">
                                    Invite teammates
                                </h2>
                                <p className="text-sm text-[#697180] mt-1">
                                    Teammates you invite join your workspace and company.
                                </p>
                            </div>

                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-semibold uppercase tracking-wider text-[#697180]">
                                        Teammate email addresses
                                    </label>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs text-[#697180] font-medium">Default role:</span>
                                        <select
                                            value={inviteRole}
                                            onChange={(e) => setInviteRole(e.target.value)}
                                            className="text-xs font-semibold bg-white border border-[#D5D9E0] rounded px-2 py-0.5 text-[#1B1F27]"
                                        >
                                            <option value="EMPLOYEE">Employee</option>
                                            <option value="MANAGER">Manager</option>
                                        </select>
                                    </div>
                                </div>

                                <div className={`${inputBox} p-3`}>
                                    <textarea
                                        autoFocus
                                        className="w-full outline-none text-[#1B1F27] bg-transparent text-sm min-h-[90px] resize-none"
                                        placeholder="alice@company.com, bob@company.com..."
                                        value={emails}
                                        onChange={(e) => setEmails(e.target.value)}
                                    />
                                </div>
                                <p className="text-[11px] text-[#697180]">Separate multiple emails with commas.</p>
                            </div>

                            <div className="space-y-3 pt-2">
                                <button
                                    onClick={finishOnboarding}
                                    disabled={loading}
                                    className={primaryButton}
                                >
                                    {loading ? (
                                        <span>Setting up workspace...</span>
                                    ) : (
                                        <>
                                            <span>Launch my workspace</span>
                                            <ArrowRight size={18} />
                                        </>
                                    )}
                                </button>
                                <button
                                    onClick={finishOnboarding}
                                    disabled={loading}
                                    className="w-full text-xs font-semibold text-[#697180] hover:text-[#1B1F27] transition text-center py-1"
                                >
                                    I'll invite teammates later
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <footer className="py-4 text-center text-xs text-[#697180]">
                Mbabali • Project Management & Ticketing
            </footer>
        </div>
    );
};

export default Onboarding;
