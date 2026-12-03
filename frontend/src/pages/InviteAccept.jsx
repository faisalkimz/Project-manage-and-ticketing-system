import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { CheckCircle, XCircle, Mail, User, Briefcase, Shield, Loader } from 'lucide-react';
import api from '../services/api';

const InviteAccept = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const token = searchParams.get('token');

    const [status, setStatus] = useState('loading'); // loading | valid | accepting | success | error
    const [inviteData, setInviteData] = useState(null);
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        if (!token) {
            setStatus('error');
            setErrorMsg('No invitation token provided.');
            return;
        }
        const fetchInvite = async () => {
            try {
                const res = await api.get(`/users/invite/accept/?token=${token}`, { skipAuth: true });
                setInviteData(res.data);
                setStatus('valid');
            } catch (err) {
                setStatus('error');
                setErrorMsg(
                    err.response?.data?.detail ||
                    err.response?.data?.error ||
                    'This invitation link is invalid or has expired.'
                );
            }
        };
        fetchInvite();
    }, [token]);

    const handleAccept = async () => {
        setStatus('accepting');
        try {
            await api.post('/users/invite/accept/', { token }, { skipAuth: true });
            setStatus('success');
            // Redirect to signup/register pre-filled after 2s
            setTimeout(() => {
                navigate(`/signup?token=${token}&email=${encodeURIComponent(inviteData?.email || '')}`);
            }, 2000);
        } catch (err) {
            setStatus('error');
            setErrorMsg(
                err.response?.data?.detail ||
                err.response?.data?.error ||
                'Failed to accept invitation. It may have already been used.'
            );
        }
    };

    const handleDecline = async () => {
        try {
            await api.post('/users/invite/accept/', { token, action: 'decline' }, { skipAuth: true });
        } catch (_) { /* ignore */ }
        navigate('/login');
    };

    const ROLE_LABELS = {
        ADMIN: 'Administrator',
        DEVELOPER: 'Developer',
        PROJECT_MANAGER: 'Project Manager',
        MANAGER: 'Manager',
        EMPLOYEE: 'Employee',
        VIEWER: 'Viewer',
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-[#3B54D6] via-[#4A62E0] to-[#1B1F27] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-lg shadow-2xl overflow-hidden">
                {/* Header */}
                <div className="bg-[#3B54D6] px-8 py-6 text-center">
                    <div className="w-16 h-16 bg-white/20 rounded-lg flex items-center justify-center mx-auto mb-3">
                        <Mail size={32} className="text-white" />
                    </div>
                    <h1 className="text-[16px] font-semibold text-white">You're Invited!</h1>
                    <p className="text-blue-200 text-sm mt-1">Join your team on Omni PMS</p>
                </div>

                <div className="px-8 py-6">
                    {/* Loading */}
                    {status === 'loading' && (
                        <div className="flex flex-col items-center gap-3 py-8">
                            <Loader size={32} className="text-[#3B54D6] animate-spin" />
                            <p className="text-[#697180] text-sm">Verifying your invitation...</p>
                        </div>
                    )}

                    {/* Valid invite */}
                    {(status === 'valid' || status === 'accepting') && inviteData && (
                        <div>
                            <div className="space-y-3 mb-6">
                                <div className="flex items-center gap-3 p-3 bg-[#F6F7F9] rounded-lg">
                                    <Mail size={16} className="text-[#697180]" />
                                    <div>
                                        <p className="text-xs text-[#697180] font-medium">Invited Email</p>
                                        <p className="text-sm font-bold text-[#1B1F27]">{inviteData.email}</p>
                                    </div>
                                </div>
                                {inviteData.invited_by && (
                                    <div className="flex items-center gap-3 p-3 bg-[#F6F7F9] rounded-lg">
                                        <User size={16} className="text-[#697180]" />
                                        <div>
                                            <p className="text-xs text-[#697180] font-medium">Invited By</p>
                                            <p className="text-sm font-bold text-[#1B1F27]">{inviteData.invited_by}</p>
                                        </div>
                                    </div>
                                )}
                                {inviteData.team_name && (
                                    <div className="flex items-center gap-3 p-3 bg-[#F6F7F9] rounded-lg">
                                        <Briefcase size={16} className="text-[#697180]" />
                                        <div>
                                            <p className="text-xs text-[#697180] font-medium">Team</p>
                                            <p className="text-sm font-bold text-[#1B1F27]">{inviteData.team_name}</p>
                                        </div>
                                    </div>
                                )}
                                {inviteData.role && (
                                    <div className="flex items-center gap-3 p-3 bg-[#F6F7F9] rounded-lg">
                                        <Shield size={16} className="text-[#697180]" />
                                        <div>
                                            <p className="text-xs text-[#697180] font-medium">Your Role</p>
                                            <p className="text-sm font-bold text-[#1B1F27]">{ROLE_LABELS[inviteData.role] || inviteData.role}</p>
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="flex gap-3">
                                <button
                                    onClick={handleDecline}
                                    disabled={status === 'accepting'}
                                    className="flex-1 py-2.5 border-2 border-[#E3E6EB] text-[#1B1F27] rounded-lg text-sm font-bold hover:bg-[#F6F7F9] transition disabled:opacity-50"
                                >
                                    Decline
                                </button>
                                <button
                                    onClick={handleAccept}
                                    disabled={status === 'accepting'}
                                    className="flex-1 py-2.5 bg-[#3B54D6] text-white rounded-lg text-sm font-bold hover:bg-[#4A62E0] transition flex items-center justify-center gap-2 disabled:opacity-70"
                                >
                                    {status === 'accepting' ? (
                                        <><Loader size={14} className="animate-spin" /> Accepting...</>
                                    ) : (
                                        <><CheckCircle size={14} /> Accept & Register</>
                                    )}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Success */}
                    {status === 'success' && (
                        <div className="flex flex-col items-center gap-3 py-8 text-center">
                            <CheckCircle size={48} className="text-green-500" />
                            <h2 className="text-[15px] font-semibold text-[#1B1F27]">Invitation Accepted!</h2>
                            <p className="text-[#697180] text-sm">Redirecting you to complete registration...</p>
                        </div>
                    )}

                    {/* Error */}
                    {status === 'error' && (
                        <div className="flex flex-col items-center gap-3 py-8 text-center">
                            <XCircle size={48} className="text-red-400" />
                            <h2 className="text-[15px] font-semibold text-[#1B1F27]">Invalid Invitation</h2>
                            <p className="text-[#697180] text-sm">{errorMsg}</p>
                            <Link to="/login" className="mt-2 text-[#3B54D6] font-bold text-sm hover:underline">
                                Go to Login →
                            </Link>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default InviteAccept;
