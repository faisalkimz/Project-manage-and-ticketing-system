import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthShell from '../components/AuthShell';
import api from '../services/api';
import { Loader, AlertCircle, CheckCircle } from 'lucide-react';

const PasswordReset = () => {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [sent, setSent] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!email) return;
        setError('');
        setLoading(true);
        try {
            const params = new URLSearchParams();
            params.append('email', email);
            await api.post('/users/password-reset/', params, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            });
            setSent(true);
        } catch (err) {
            // Django redirects on success; a network/HTML response is still "ok".
            if (err?.response?.status && err.response.status < 500) {
                setSent(true);
            } else {
                setError('Could not request a password reset. Please try again.');
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1B1F27]">Reset password</h1>
            <p className="mt-1 text-[13px] text-[#697180]">Enter your email and we'll send a reset link.</p>

            {sent ? (
                <div className="mt-5 flex items-start gap-2 rounded border border-[#D6E8D5] bg-[#EEF6ED] px-3 py-2.5">
                    <CheckCircle size={14} className="text-[#2E7D32] mt-0.5 shrink-0" />
                    <p className="text-[12.5px] text-[#1B5E20]">
                        If an account exists for that email, a password reset link has been sent. Check your inbox.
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
                            <label htmlFor="email" className="field-label">Email</label>
                            <input
                                id="email"
                                type="email"
                                autoComplete="email"
                                className="field"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                autoFocus
                                required
                            />
                        </div>
                        <button type="submit" disabled={loading} className="btn btn-primary w-full h-9">
                            {loading ? <Loader size={15} className="animate-spin" /> : 'Send reset link'}
                        </button>
                    </form>
                </>
            )}

            <p className="mt-6 text-[12.5px] text-[#697180]">
                <Link to="/login" className="font-medium text-[#3B54D6] hover:underline">Back to log in</Link>
            </p>
        </AuthShell>
    );
};

export default PasswordReset;