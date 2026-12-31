import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layers, ExternalLink } from 'lucide-react';
import api from '../services/api';
import { SkeletonList } from '../components/Skeleton';
import Breadcrumbs from '../components/Breadcrumbs';

const STATUS_LABELS = {
    connected: { label: 'Connected', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    not_connected: { label: 'Not connected', className: 'bg-[#F6F7F9] text-[#4B5563] border-[#E3E6EB]' },
    available: { label: 'Ready to use', className: 'bg-blue-50 text-[#3B54D6] border-blue-200' },
    needs_setup: { label: 'Needs server setup', className: 'bg-amber-50 text-amber-800 border-amber-200' },
};

const AppDirectory = () => {
    const [apps, setApps] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const res = await api.get('/integrations/marketplace/');
                if (active) setApps(res.data?.apps || []);
            } catch (err) {
                if (active) setError(err.response?.data?.error || 'Could not load the app directory.');
            } finally {
                if (active) setLoading(false);
            }
        };
        load();
        return () => { active = false; };
    }, []);

    const categories = Array.from(new Set(apps.map(app => app.category)));

    return (
        <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6 pb-24 md:pb-8">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'App directory' }]} />
            <header>
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#3B54D6] text-white flex items-center justify-center">
                        <Layers size={20} />
                    </div>
                    <div>
                        <h1 className="text-[22px] font-semibold text-[#1B1F27]">App directory</h1>
                        <p className="text-[#697180] text-sm mt-0.5">
                            Every connection and import that Kimz-PMS supports today, with its real state for your company.
                        </p>
                    </div>
                </div>
            </header>

            {loading && <SkeletonList items={4} />}
            {!loading && error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                    {error}
                </div>
            )}

            {!loading && !error && categories.map(category => (
                <section key={category} aria-label={category}>
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[#697180] mb-2.5">{category}</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {apps.filter(app => app.category === category).map(app => {
                            const badge = STATUS_LABELS[app.status] || STATUS_LABELS.not_connected;
                            return (
                                <article key={app.slug} className="bg-white border border-[#E3E6EB] rounded-lg p-5 flex flex-col">
                                    <div className="flex items-start justify-between gap-3">
                                        <h3 className="text-sm font-semibold text-[#1B1F27]">{app.name}</h3>
                                        <span className={`shrink-0 px-2 py-0.5 border rounded text-[10px] font-semibold uppercase tracking-wider ${badge.className}`}>
                                            {badge.label}
                                        </span>
                                    </div>
                                    <p className="text-xs text-[#4B5563] leading-relaxed mt-2">{app.summary}</p>
                                    {app.capabilities?.length > 0 && (
                                        <ul className="mt-3 space-y-1">
                                            {app.capabilities.map(item => (
                                                <li key={item} className="text-[11px] text-[#697180]">· {item}</li>
                                            ))}
                                        </ul>
                                    )}
                                    {app.setup && app.status !== 'connected' && (
                                        <p className="text-[11px] text-[#697180] mt-3">{app.setup}</p>
                                    )}
                                    <div className="mt-auto pt-4">
                                        <Link
                                            to={app.connect_path}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E3E6EB] rounded text-xs font-semibold text-[#1B1F27] hover:bg-[#F6F7F9]"
                                        >
                                            {app.status === 'connected' ? 'Open settings' : 'Set up'}
                                            <ExternalLink size={12} />
                                        </Link>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>
    );
};

export default AppDirectory;
