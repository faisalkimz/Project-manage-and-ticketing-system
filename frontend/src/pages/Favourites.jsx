import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertCircle, Bell, CheckSquare, ChevronRight, Pin, RefreshCw, Star,
} from 'lucide-react';
import api from '../services/api';
import Breadcrumbs from '../components/Breadcrumbs';

const EMPTY = {
    starred_projects: [],
    watched_projects: [],
    watched_tasks: [],
    pinned_wiki_pages: [],
};

const SECTIONS = [
    { key: 'starred_projects', label: 'Starred projects', icon: Star, empty: 'No starred projects yet.' },
    { key: 'watched_projects', label: 'Watched projects', icon: Bell, empty: 'No watched projects yet.' },
    { key: 'watched_tasks', label: 'Watched tasks', icon: CheckSquare, empty: 'No watched tasks yet.' },
    { key: 'pinned_wiki_pages', label: 'Pinned wiki pages', icon: Pin, empty: 'No pinned wiki pages yet.' },
];

const formatDate = (value) => {
    if (!value) return '';
    return new Date(value).toLocaleDateString(undefined, {
        month: 'short', day: 'numeric', year: 'numeric',
    });
};

const tabClass = (active) => `px-3 py-1.5 rounded text-xs font-bold ${
    active
        ? 'bg-[#3B54D6] text-white'
        : 'bg-white border border-[#E3E6EB] text-[#697180]'
}`;

const FavouriteRow = ({ to, icon: Icon, iconClass = 'text-[#697180]', dotColor, title, subtitle }) => (
    <Link
        to={to}
        className="group flex items-center gap-3 px-4 py-2.5 hover:bg-[#F6F7F9] transition-colors"
    >
        {dotColor ? (
            <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: dotColor }}
            />
        ) : (
            <Icon size={14} className={`shrink-0 ${iconClass}`} />
        )}
        <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-[#1B1F27] truncate group-hover:text-[#3B54D6]">
                {title}
            </p>
            <p className="text-[11px] text-[#697180] truncate">{subtitle}</p>
        </div>
        <ChevronRight size={14} className="text-[#C9CFD9] group-hover:text-[#697180] shrink-0" />
    </Link>
);

const Favourites = () => {
    const [data, setData] = useState(EMPTY);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [section, setSection] = useState('ALL');

    const load = async () => {
        setLoading(true);
        setError('');
        try {
            const res = await api.get('/projects/favourites/');
            setData({ ...EMPTY, ...(res.data || {}) });
        } catch {
            setError('Could not load your favourites. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, []);

    const total = SECTIONS.reduce((sum, item) => sum + (data[item.key] || []).length, 0);
    const visibleSections = SECTIONS.filter(
        (item) => section === 'ALL' || section === item.key,
    );

    const renderProject = (project) => (
        <FavouriteRow
            key={project.id}
            to={`/projects/${project.id}`}
            dotColor={project.background_color || '#3B54D6'}
            title={project.name}
            subtitle={`${project.key}${project.status ? ` · ${project.status.replace(/_/g, ' ').toLowerCase()}` : ''}`}
        />
    );

    const renderers = {
        starred_projects: renderProject,
        watched_projects: renderProject,
        watched_tasks: (task) => (
            <FavouriteRow
                key={task.id}
                to={task.project ? `/projects/${task.project.id}/tasks/${task.id}` : '/projects'}
                icon={CheckSquare}
                title={(
                    <>
                        {task.key && <span className="text-[#697180] mr-1.5">{task.key}</span>}
                        {task.title}
                    </>
                )}
                subtitle={`${task.project?.name || 'Project unavailable'}${task.priority ? ` · ${task.priority.toLowerCase()} priority` : ''}`}
            />
        ),
        pinned_wiki_pages: (page) => (
            <FavouriteRow
                key={page.id}
                to={`/knowledge?wiki=${encodeURIComponent(page.slug)}`}
                icon={Pin}
                iconClass="text-[#8A6218]"
                title={page.title}
                subtitle={`${page.project?.name || 'Workspace wiki'}${page.updated_at ? ` · Updated ${formatDate(page.updated_at)}` : ''}`}
            />
        ),
    };

    return (
        <div className="page">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Favourites' }]} />
            <header className="mb-6">
                <p className="eyebrow mb-1">My work</p>
                <h1 className="page-title">Favourites</h1>
                <p className="meta mt-0.5">
                    Starred projects, watched work and pinned wiki pages in one place.
                </p>
            </header>

            {loading ? (
                <div className="panel p-4 space-y-3">
                    {[0, 1, 2].map((index) => <div key={index} className="h-10 skeleton" />)}
                </div>
            ) : error ? (
                <div className="panel empty-state">
                    <AlertCircle size={24} className="text-[#B43E34] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">Favourites could not be loaded</p>
                    <p className="meta mt-1">{error}</p>
                    <button onClick={load} className="btn btn-secondary mt-4">
                        <RefreshCw size={13} /> Try again
                    </button>
                </div>
            ) : total === 0 ? (
                <div className="panel empty-state">
                    <Star size={24} className="text-[#C9CFD9] mb-2" />
                    <p className="text-[13px] font-medium text-[#1B1F27]">No favourites yet</p>
                    <p className="meta mt-1">
                        Star a project, watch a project or task, or pin a wiki page to see it here.
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                        <button onClick={() => setSection('ALL')} className={tabClass(section === 'ALL')}>
                            All {total}
                        </button>
                        {SECTIONS.map((item) => (
                            <button
                                key={item.key}
                                onClick={() => setSection(item.key)}
                                className={tabClass(section === item.key)}
                            >
                                {item.label} {(data[item.key] || []).length}
                            </button>
                        ))}
                    </div>

                    {visibleSections.map((item) => {
                        const Icon = item.icon;
                        const items = data[item.key] || [];
                        return (
                            <section key={item.key} className="panel overflow-hidden">
                                <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#E3E6EB] bg-[#F6F7F9]">
                                    <Icon size={14} className="text-[#697180]" />
                                    <h2 className="text-[12px] font-bold uppercase tracking-wide text-[#697180]">
                                        {item.label}
                                    </h2>
                                    <span className="ml-auto text-[11px] font-semibold text-[#697180]">
                                        {items.length}
                                    </span>
                                </div>
                                {items.length === 0 ? (
                                    <p className="px-4 py-4 text-[12.5px] text-[#697180]">{item.empty}</p>
                                ) : (
                                    <div className="divide-y divide-[#EEF0F4]">
                                        {items.map(renderers[item.key])}
                                    </div>
                                )}
                            </section>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default Favourites;
