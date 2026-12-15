import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Loader, AlertCircle } from 'lucide-react';
import api from '../services/api';
import useAuthStore from '../store/authStore';
import AuthShell from '../components/AuthShell';

const SsoCallback = () => {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { checkAuth } = useAuthStore();
    const [error, setError] = useState('');
    const started = useRef(false);

    useEffect(() => {
        if (started.current) return;
        started.current = true;
        const code = params.get('code');
        if (!code) {
            setError('The SSO response is missing a login code.');
            return;
        }
        (async () => {
            try {
                const res = await api.post('/users/sso/exchange/', { code });
                localStorage.setItem('token', res.data.access);
                localStorage.setItem('refresh', res.data.refresh);
                await checkAuth();
                navigate('/', { replace: true });
            } catch (err) {
                setError(err.response?.data?.error || 'Could not finish SSO sign-in. Try again.');
            }
        })();
    }, []);

    return (
        <AuthShell>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1B1F27]">Single sign-on</h1>
            {error ? (
                <>
                    <div className="mt-5 flex items-start gap-2 rounded border border-[#F0C9C4] bg-[#FBEAE7] px-3 py-2.5">
                        <AlertCircle size={14} className="text-[#CF4E42] mt-0.5 shrink-0" />
                        <p className="text-[12.5px] text-[#8F3A31]">{error}</p>
                    </div>
                    <Link to="/login" className="mt-5 inline-block text-[13px] font-medium text-[#3B54D6] hover:underline">
                        Back to log in
                    </Link>
                </>
            ) : (
                <div className="mt-6 flex items-center gap-2 text-[13px] text-[#697180]">
                    <Loader size={16} className="animate-spin" />
                    Finishing sign-in...
                </div>
            )}
        </AuthShell>
    );
};

export default SsoCallback;
