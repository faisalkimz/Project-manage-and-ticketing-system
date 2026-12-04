import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import AuthShell from '../components/AuthShell';
import api from '../services/api';
import { Loader, AlertCircle, CheckCircle } from 'lucide-react';

const PasswordResetConfirm = () => {
    const { uidb64, token } = useParams();
    const [valid, setValid] = useState(null);
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);

    useEffect(() => {
        // Validate the token by fetching the confirm page.
        api.get(`/users/password-reset/confirm/${uidb64}/${token}/`)
            .then(() => setValid(true))
            .catch(() => setValid(false));
    }, [uidb64, token]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (password !== confirm) {
            setError('Passwords do not match.');
            return;
        }
        setError('');
        setLoading(true);
        try {
            const params = new URLSearchParams();
            params.append('new_password1', password);
            params.append('new_password2', confirm);
            await api.post(`/users/password-reset/confirm/${uidb64}/${token}/`, params, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            });
            setDone(true);
        } catch (err) {
            if (err?.response?.status && err.response.status < 500) {
                setDone(true);
            } else {
                setError('Could not reset password. The link may be invalid or expired.');
            }
        } finally {
            setLoading(false);
        }
    };

    if (valid === null) {
        return (
            <AuthShell>
                <div className="flex items-center gap-2 text-[#697180]"><Loader size={16} className="animate-spin" /> Validating link…</div>
            </AuthShell>
        );
    }
    if (valid === false) {
        return (
            <AuthShell>
                <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1B1F27]">Invalid or expired link</h1>
                <p className="mt-1 text-[13px] text-[#697180]">This password reset link is no longer valid.</p>
                <p className="mt-6 text-[12.5px] text-[#697180]">
                    <Link to="/password-reset" className="font-medium text-[#3B54D6] hover:underline">Request a new one</Link>
                </p>
            </AuthShell>
        );
    }

    return (
        <AuthShell>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1B1F27]">Choose a new password</h1>
            <p className="mt-1 text-[13px] text-[#697180]">Enter your new password below.</p>

            {done ? (
                <div className="mt-5 flex items-start gap-2 rounded border border-[#D6E8D5] bg-[#EEF6ED] px-3 py-2.5">
                    <CheckCircle size={14} className="text-[#2E7D32] mt-0.5 shrink-0" />
                    <p className="text-[12.5px] text-[#1B5E20]">
                        Your password has been reset.{' '}
                        <Link to="/login" className="font-medium underline">Log in</Link>
                    </p>
                </div>
            ) : (
                <>
                    {error && (
                        <div className="mt-5 flex items-start gap-2 rounded border border-[#F0C9C4] bg-[#FBEAE7] px-3 py-2.5">
                            <AlertCircle size={14} className="text-[#CF4E42] mt-0.5 shrink-0" />
                            <p className="text-[12.5px] text-[#8F3A31]">{error}</p>
                        </div>
                    )}
                    <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                        <div>
                            <label htmlFor="password" className="field-label">New password</label>
                            <input
                                id="password"
                                type="password"
                                autoComplete="new-password"
                                className="field"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                autoFocus
                                required
                                minLength={8}
                            />
                        </div>
                        <div>
                            <label htmlFor="confirm" className="field-label">Confirm password</label>
                            <input
                                id="confirm"
                                type="password"
                                autoComplete="new-password"
                                className="field"
                                value={confirm}
                                onChange={(e) => setConfirm(e.target.value)}
                                required
                                minLength={8}
                            />
                        </div>
                        <button type="submit" disabled={loading} className="btn btn-primary w-full h-9">
                            {loading ? <Loader size={15} className="animate-spin" /> : 'Reset password'}
                        </button>
                    </form>
                </>
            )}
        </AuthShell>
    );
};

export default PasswordResetConfirm;