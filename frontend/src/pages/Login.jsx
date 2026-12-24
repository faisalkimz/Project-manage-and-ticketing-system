import { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import api from '../services/api';
import { Loader, AlertCircle } from 'lucide-react';
import SocialLoginButtons from '../components/SocialLoginButtons';
import AuthShell from '../components/AuthShell';

const Login = () => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [otp, setOtp] = useState('');
    const [requires2fa, setRequires2fa] = useState(false);
    const [error, setError] = useState('');
    const [searchParams] = useSearchParams();
    const [ssoEmail, setSsoEmail] = useState('');
    const [ssoLoading, setSsoLoading] = useState(false);
    const [ssoError, setSsoError] = useState(searchParams.get('sso_error') || '');
    const { login, loading } = useAuthStore();
    const navigate = useNavigate();

    const handleSso = async (e) => {
        e.preventDefault();
        if (!ssoEmail.trim()) return;
        setSsoLoading(true);
        setSsoError('');
        try {
            const res = await api.get('/users/sso/start/', { params: { email: ssoEmail.trim() } });
            if (res.data?.authorize_url) {
                window.location.href = res.data.authorize_url;
            } else {
                setSsoError('Could not start single sign-on.');
            }
        } catch (err) {
            setSsoError(err.response?.data?.error || 'Could not start single sign-on.');
        } finally {
            setSsoLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (requires2fa ? !otp.trim() : (!username || !password)) return;

        setError('');
        const result = await login(
            username,
            password,
            requires2fa ? otp.trim() : null,
        );
        if (result.ok) {
            navigate('/');
            return;
        }
        if (result.requires2fa) {
            setRequires2fa(true);
            return;
        }
        setError(
            result.error
            || (requires2fa
                ? 'That code is not valid. Try the current code from your authenticator.'
                : 'That username and password do not match an account.'),
        );
    };

    const handleUseDifferentAccount = () => {
        setRequires2fa(false);
        setOtp('');
        setError('');
    };

    return (
        <AuthShell>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1B1F27]">Log in</h1>
            <p className="mt-1 text-[13px] text-[#697180]">
                {requires2fa
                    ? 'Enter the code from your authenticator app to finish signing in.'
                    : 'Continue to your workspace.'}
            </p>

            {error && (
                <div className="mt-5 flex items-start gap-2 rounded border border-[#F0C9C4] bg-[#FBEAE7] px-3 py-2.5">
                    <AlertCircle size={14} className="text-[#B43E34] mt-0.5 shrink-0" />
                    <p className="text-[12.5px] text-[#8F3A31]">{error}</p>
                </div>
            )}
            {!error && ssoError && (
                <div className="mt-5 flex items-start gap-2 rounded border border-[#F0C9C4] bg-[#FBEAE7] px-3 py-2.5">
                    <AlertCircle size={14} className="text-[#B43E34] mt-0.5 shrink-0" />
                    <p className="text-[12.5px] text-[#8F3A31]">{ssoError}</p>
                </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                {requires2fa ? (
                    <div>
                        <label htmlFor="otp" className="field-label">Authentication code</label>
                        <input
                            id="otp"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            className="field"
                            value={otp}
                            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                            autoFocus
                            required
                        />
                        <p className="mt-1.5 text-[12px] leading-5 text-[#697180]">
                            Enter the 6-digit code for <span className="font-medium">{username}</span>.
                        </p>
                    </div>
                ) : (
                    <>
                        <div>
                            <label htmlFor="username" className="field-label">Username</label>
                            <input
                                id="username"
                                type="text"
                                autoComplete="username"
                                className="field"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                autoFocus
                                required
                            />
                        </div>
                        <div>
                            <div className="flex items-center justify-between">
                                <label htmlFor="password" className="field-label">Password</label>
                                <Link to="/password-reset" className="text-[12px] font-medium text-[#3B54D6] hover:underline">Forgot password?</Link>
                            </div>
                            <input
                                id="password"
                                type="password"
                                autoComplete="current-password"
                                className="field"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                            />
                        </div>
                    </>
                )}

                <button type="submit" disabled={loading} className="btn btn-primary w-full h-9">
                    {loading ? <Loader size={15} className="animate-spin" /> : requires2fa ? 'Verify code' : 'Log in'}
                </button>
            </form>

            {requires2fa && (
                <button
                    type="button"
                    onClick={handleUseDifferentAccount}
                    className="mt-3 w-full text-[12px] font-medium text-[#3B54D6] hover:underline"
                >
                    Use a different account
                </button>
            )}

            {!requires2fa && (
                <>
                    <div className="my-5 flex items-center gap-3">
                        <div className="h-px flex-1 bg-[#E3E6EB]" />
                        <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#697180]">or</span>
                        <div className="h-px flex-1 bg-[#E3E6EB]" />
                    </div>

                    <form onSubmit={handleSso} className="space-y-2">
                        <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#697180]">Company single sign-on</p>
                        <div className="flex gap-2">
                            <input
                                id="sso-email"
                                type="email"
                                autoComplete="email"
                                placeholder="Work email"
                                aria-label="Work email for single sign-on"
                                className="field min-w-0"
                                value={ssoEmail}
                                onChange={(e) => setSsoEmail(e.target.value)}
                                required
                            />
                            <button type="submit" disabled={ssoLoading} className="btn btn-secondary h-9 px-3 whitespace-nowrap text-[12px]">
                                {ssoLoading ? <Loader size={14} className="animate-spin" /> : 'Use SSO'}
                            </button>
                        </div>
                    </form>

                    <div className="my-4 flex items-center gap-3">
                        <div className="h-px flex-1 bg-[#E3E6EB]" />
                        <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#697180]">or</span>
                        <div className="h-px flex-1 bg-[#E3E6EB]" />
                    </div>

                    <SocialLoginButtons />

                    <p className="mt-6 text-[12.5px] text-[#697180]">
                        No account yet?{' '}
                        <Link to="/signup" className="font-medium text-[#3B54D6] hover:underline">Create one</Link>
                    </p>
                </>
            )}
        </AuthShell>
    );
};

export default Login;
