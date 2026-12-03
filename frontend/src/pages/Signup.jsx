import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { Loader, AlertCircle, Eye, EyeOff } from 'lucide-react';
import SocialLoginButtons from '../components/SocialLoginButtons';
import AuthShell from '../components/AuthShell';

const Signup = () => {
    const [formData, setFormData] = useState(() => ({
        username: '',
        email: '',
        password: '',
        token: new URLSearchParams(window.location.search).get('token') || '',
    }));
    const [termsAccepted, setTermsAccepted] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const { register, login, loading } = useAuthStore();
    const navigate = useNavigate();

    const getPasswordStrength = (pass) => {
        if (!pass) return { score: 0, text: '', color: 'bg-[#E3E6EB]' };
        let score = 0;
        if (pass.length >= 8) score++;
        if (/[A-Z]/.test(pass)) score++;
        if (/[0-9]/.test(pass)) score++;
        if (/[^A-Za-z0-9]/.test(pass)) score++;

        if (score <= 1) return { score: 1, text: 'Weak', color: 'bg-[#CF4E42]' };
        if (score === 2) return { score: 2, text: 'Fair', color: 'bg-[#D08A2C]' };
        if (score === 3) return { score: 3, text: 'Good', color: 'bg-[#3B54D6]' };
        return { score: 4, text: 'Strong', color: 'bg-[#2F9E63]' };
    };

    const strength = getPasswordStrength(formData.password);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (!termsAccepted) {
            setError('Please accept the Terms of Service and Privacy Policy to continue.');
            return;
        }
        if (formData.password.length < 6) {
            setError('Choose a password with at least 6 characters.');
            return;
        }

        const success = await register(formData);
        if (success) {
            const loginSuccess = await login(formData.username, formData.password);
            navigate(loginSuccess ? '/onboarding' : '/login');
        } else {
            setError('That username or email is already in use.');
        }
    };

    return (
        <AuthShell>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1B1F27]">Create your account</h1>
            <p className="mt-1 text-[13px] text-[#697180]">Set up a workspace and invite your team later.</p>

            {error && (
                <div className="mt-5 flex items-start gap-2 rounded border border-[#F0C9C4] bg-[#FBEAE7] px-3 py-2.5">
                    <AlertCircle size={14} className="text-[#CF4E42] mt-0.5 shrink-0" />
                    <p className="text-[12.5px] text-[#8F3A31]">{error}</p>
                </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                <div>
                    <label htmlFor="email" className="field-label">Work email</label>
                    <input
                        id="email" type="email" autoComplete="email" className="field"
                        placeholder="you@company.com"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        required
                    />
                </div>

                <div>
                    <label htmlFor="username" className="field-label">Username</label>
                    <input
                        id="username" type="text" autoComplete="username" className="field"
                        value={formData.username}
                        onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                        required
                    />
                </div>

                <div>
                    <div className="flex items-center justify-between">
                        <label htmlFor="password" className="field-label">Password</label>
                        {strength.text && (
                            <span className="text-[11px] font-medium text-[#697180] mb-1.5">{strength.text}</span>
                        )}
                    </div>
                    <div className="relative">
                        <input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            className="field pr-9"
                            placeholder="At least 6 characters"
                            value={formData.password}
                            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                            required
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword(v => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#9AA2B1] hover:text-[#4B5563]"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                            {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                    </div>
                    {formData.password && (
                        <div className="grid grid-cols-4 gap-1 mt-2">
                            {[1, 2, 3, 4].map(idx => (
                                <div key={idx}
                                    className={`h-0.5 rounded-full transition-colors ${idx <= strength.score ? strength.color : 'bg-[#E3E6EB]'}`} />
                            ))}
                        </div>
                    )}
                </div>

                <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                        className="mt-0.5 w-3.5 h-3.5 rounded border-[#D5D9E0] text-[#3B54D6] focus:ring-[#3B54D6]"
                    />
                    <span className="text-[12px] leading-relaxed text-[#697180]">
                        I agree to the <a href="#" className="text-[#3B54D6] hover:underline">Terms of Service</a> and{' '}
                        <a href="#" className="text-[#3B54D6] hover:underline">Privacy Policy</a>.
                    </span>
                </label>

                <button type="submit" disabled={loading} className="btn btn-primary w-full h-9">
                    {loading ? <Loader size={15} className="animate-spin" /> : 'Create account'}
                </button>
            </form>

            <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#E3E6EB]" />
                <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#9AA2B1]">or</span>
                <div className="h-px flex-1 bg-[#E3E6EB]" />
            </div>

            <SocialLoginButtons />

            <p className="mt-6 text-[12.5px] text-[#697180]">
                Already have an account?{' '}
                <Link to="/login" className="font-medium text-[#3B54D6] hover:underline">Log in</Link>
            </p>
        </AuthShell>
    );
};

export default Signup;
