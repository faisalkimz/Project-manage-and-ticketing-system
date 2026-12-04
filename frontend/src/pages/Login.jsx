import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { Loader, AlertCircle } from 'lucide-react';
import SocialLoginButtons from '../components/SocialLoginButtons';
import AuthShell from '../components/AuthShell';

const Login = () => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const { login, loading } = useAuthStore();
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!username || !password) return;

        setError('');
        const success = await login(username, password);
        if (success) {
            navigate('/');
        } else {
            setError('That username and password do not match an account.');
        }
    };

    return (
        <AuthShell>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1B1F27]">Log in</h1>
            <p className="mt-1 text-[13px] text-[#697180]">Continue to your workspace.</p>

            {error && (
                <div className="mt-5 flex items-start gap-2 rounded border border-[#F0C9C4] bg-[#FBEAE7] px-3 py-2.5">
                    <AlertCircle size={14} className="text-[#CF4E42] mt-0.5 shrink-0" />
                    <p className="text-[12.5px] text-[#8F3A31]">{error}</p>
                </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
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

                <button type="submit" disabled={loading} className="btn btn-primary w-full h-9">
                    {loading ? <Loader size={15} className="animate-spin" /> : 'Log in'}
                </button>
            </form>

            <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#E3E6EB]" />
                <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#9AA2B1]">or</span>
                <div className="h-px flex-1 bg-[#E3E6EB]" />
            </div>

            <SocialLoginButtons />

            <p className="mt-6 text-[12.5px] text-[#697180]">
                No account yet?{' '}
                <Link to="/signup" className="font-medium text-[#3B54D6] hover:underline">Create one</Link>
            </p>
        </AuthShell>
    );
};

export default Login;
