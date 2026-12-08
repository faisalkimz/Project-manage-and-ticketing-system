import { useState } from 'react';
import useAuthStore from '../store/authStore';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

const SocialLoginButtons = () => {
    const { checkAuth } = useAuthStore();
    const navigate = useNavigate();
    const [loadingProvider, setLoadingProvider] = useState(null);
    const [tokenModal, setTokenModal] = useState(null); // { provider }
    const [accessToken, setAccessToken] = useState('');
    const [otp, setOtp] = useState('');
    const [requires2fa, setRequires2fa] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');

    const handleSocialLogin = (provider) => {
        setErrorMsg('');
        setAccessToken('');
        setOtp('');
        setRequires2fa(false);
        setTokenModal({ provider });
    };

    const submitSocialToken = async (e) => {
        e.preventDefault();
        if (!accessToken.trim() || !tokenModal) return;
        if (requires2fa && !otp.trim()) return;
        const provider = tokenModal.provider.toLowerCase();
        setLoadingProvider(tokenModal.provider);
        setErrorMsg('');
        try {
            const payload = {
                provider,
                access_token: accessToken.trim(),
            };
            if (requires2fa) payload.otp = otp.trim();
            const res = await api.post('/users/social-login/', payload, { skipAuth: true });
            if (res.data?.access) {
                localStorage.setItem('token', res.data.access);
                if (res.data.refresh) {
                    localStorage.setItem('refresh', res.data.refresh);
                }
                await checkAuth();
                setTokenModal(null);
                navigate('/');
            }
        } catch (error) {
            const data = error.response?.data || {};
            if (error.response?.status === 401 && data.code === '2fa_required') {
                setRequires2fa(true);
                setErrorMsg('');
            } else {
                setErrorMsg(
                    data.error ||
                    data.detail ||
                    `Failed to authenticate with ${tokenModal.provider}.`
                );
            }
        } finally {
            setLoadingProvider(null);
        }
    };

    const providers = [
        {
            name: 'Google',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5">
                    <path fill="#EA4335" d="M5.266 9.765A7.077 7.077 0 0 1 12 4.909c1.69 0 3.218.6 4.418 1.582L19.91 3C17.782 1.145 15.055 0 12 0 7.27 0 3.198 2.698 1.24 6.65l4.026 3.115z" />
                    <path fill="#34A853" d="M16.04 18.013c-1.09.618-2.346.963-3.692.963-3.178 0-5.87-2.115-6.852-5l-4.04 3.126C3.412 21.041 7.445 24 12 24c3.15 0 6.04-1.1 8.214-2.943l-4.173-3.044z" />
                    <path fill="#4285F4" d="M23.778 12.273c0-.796-.069-1.565-.198-2.31h-11.58v4.368h6.602c-.285 1.529-1.145 2.827-2.438 3.682l4.173 3.044c2.443-2.251 3.841-5.564 3.841-9.42s-.1-1.364-.4-1.364z" />
                    <path fill="#FBBC05" d="M5.496 13.977A7.081 7.081 0 0 1 5.496 10.023L1.47 6.908a11.996 11.996 0 0 0 0 10.184l4.026-3.115z" />
                </svg>
            ),
        },
        {
            name: 'GitHub',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="#181717">
                    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                </svg>
            ),
        },
        {
            name: 'GitLab',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5">
                    <path fill="#E24329" d="M23.546 10.93L13.067.452c-.604-.603-1.582-.603-2.188 0L.401 10.93c-.537.536-.537 1.404 0 1.94l10.478 10.479c.606.605 1.584.605 2.188 0l10.479-10.479c.536-.536.536-1.404 0-1.94z" />
                    <path fill="#FC6D26" d="M12 20.5l4.4-13.5H7.6L12 20.5z" />
                </svg>
            ),
        },
        {
            name: 'Slack',
            icon: (
                <svg viewBox="0 0 24 24" className="w-5 h-5">
                    <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.52 2.528 2.528 0 0 1-2.522-2.52 2.528 2.528 0 0 1 2.522-2.52h2.52v2.52zm1.26 0a2.528 2.528 0 0 1 2.52-2.52 2.528 2.528 0 0 1 2.522 2.52v6.31a2.528 2.528 0 0 1-2.522 2.52 2.528 2.528 0 0 1-2.52-2.52v-6.31zM8.835 5.042a2.528 2.528 0 0 1-2.52-2.52A2.528 2.528 0 0 1 8.835 0a2.528 2.528 0 0 1 2.52 2.522v2.52h-2.52zm0 1.26a2.528 2.528 0 0 1 2.52 2.52 2.528 2.528 0 0 1-2.52 2.522H2.522A2.528 2.528 0 0 1 0 8.822a2.528 2.528 0 0 1 2.522-2.52h6.313zm10.123 3.793a2.528 2.528 0 0 1 2.52-2.52 2.528 2.528 0 0 1 2.522 2.52 2.528 2.528 0 0 1-2.522 2.52h-2.52V10.095zm-1.26 0a2.528 2.528 0 0 1-2.522 2.52 2.528 2.528 0 0 1-2.52-2.52V3.785a2.528 2.528 0 0 1 2.52-2.52 2.528 2.528 0 0 1 2.522 2.52v6.31zM15.165 18.958a2.528 2.528 0 0 1 2.52 2.52 2.528 2.528 0 0 1-2.52 2.522 2.528 2.528 0 0 1-2.522-2.522v-2.52h2.522zm0-1.26a2.528 2.528 0 0 1-2.522-2.52 2.528 2.528 0 0 1 2.522-2.52h6.31a2.528 2.528 0 0 1 2.52 2.522 2.528 2.528 0 0 1-2.52 2.52h-6.31z" fill="#000000" />
                </svg>
            ),
        }
    ];

    return (
        <>
            <div className="space-y-3">
                {providers.map((provider) => (
                    <button
                        key={provider.name}
                        type="button"
                        onClick={() => handleSocialLogin(provider.name)}
                        disabled={loadingProvider !== null}
                        className="w-full flex items-center justify-center gap-3 px-4 py-2 border-2 border-[#E3E6EB] rounded-[3px] bg-white hover:bg-[#F6F7F9] transition-all group shadow-sm hover:shadow-md disabled:opacity-50"
                    >
                        {loadingProvider === provider.name ? (
                            <div className="w-5 h-5 border-2 border-[var(--trello-primary)] border-t-transparent rounded-full animate-spin" />
                        ) : (
                            <div className="w-5 h-5 group-hover:scale-110 transition-transform flex items-center justify-center">
                                {provider.icon}
                            </div>
                        )}
                        <span className="text-[#1B1F27] font-bold text-sm">
                            {loadingProvider === provider.name ? `Connecting to ${provider.name}...` : `Continue with ${provider.name}`}
                        </span>
                    </button>
                ))}
            </div>

            {tokenModal && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setTokenModal(null)}>
                    <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-base font-bold text-[#1B1F27] mb-1">
                            Sign in with {tokenModal.provider}
                        </h3>
                        <p className="text-xs text-[#697180] mb-4">
                            {requires2fa
                                ? 'Enter the 6-digit code from your authenticator app to finish signing in.'
                                : `Paste your ${tokenModal.provider} OAuth access token to verify and sign in.`}
                        </p>
                        {errorMsg && (
                            <div className="mb-3 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded">
                                {errorMsg}
                            </div>
                        )}
                        <form onSubmit={submitSocialToken} className="space-y-4">
                            <input
                                type="password"
                                value={accessToken}
                                onChange={(e) => setAccessToken(e.target.value)}
                                placeholder={`Enter ${tokenModal.provider} OAuth access token`}
                                className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                                required
                                autoFocus={!requires2fa}
                            />
                            {requires2fa && (
                                <div>
                                    <label htmlFor="social-otp" className="block text-xs font-bold text-[#1B1F27] mb-1">
                                        Authentication code
                                    </label>
                                    <input
                                        id="social-otp"
                                        type="text"
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        maxLength={6}
                                        value={otp}
                                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                                        placeholder="6-digit code"
                                        className="w-full px-3 py-2 border border-[#E3E6EB] rounded text-sm focus:border-[#3B54D6] outline-none"
                                        required
                                        autoFocus
                                    />
                                </div>
                            )}
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setTokenModal(null)}
                                    className="px-4 py-2 border border-[#E3E6EB] rounded text-xs font-bold text-[#4B5563] hover:bg-[#F6F7F9]"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={loadingProvider !== null}
                                    className="px-4 py-2 bg-[#3B54D6] text-white rounded text-xs font-bold hover:bg-[#4A62E0] disabled:opacity-50"
                                >
                                    {loadingProvider ? 'Verifying...' : requires2fa ? 'Verify Code' : 'Sign In'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
};

export default SocialLoginButtons;
