import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Search, X, Briefcase, User, Layers, ArrowRight, Loader,
    MessageSquare, BookOpen, Clock, Tag, Bookmark, Trash2
} from 'lucide-react';
import api from '../services/api';
import { Skeleton } from './Skeleton';

const CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'projects', label: 'Projects', icon: Layers },
    { id: 'tasks', label: 'Tasks', icon: Briefcase },
    { id: 'tickets', label: 'Tickets', icon: MessageSquare },
    { id: 'knowledge', label: 'Wiki & Docs', icon: BookOpen },
    { id: 'users', label: 'Team', icon: User },
];

const GlobalSearch = ({ onClose }) => {
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('all');
    const [results, setResults] = useState([]);
    const [recentSearches, setRecentSearches] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem('kimz_recent_searches') || '[]');
        } catch {
            return [];
        }
    });
    const [savedSearches, setSavedSearches] = useState([]);
    const [loading, setLoading] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const navigate = useNavigate();
    const inputRef = useRef(null);

    // Saved search views belong to the server, so they are fetched on open.
    useEffect(() => {
        api.get('/knowledge/saved-views/', { params: { view_type: 'search' } })
            .then(res => setSavedSearches(Array.isArray(res.data) ? res.data : (res.data?.results || [])))
            .catch(() => setSavedSearches([]));
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => inputRef.current?.focus(), 40);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        const fetchResults = async () => {
            if (query.trim().length < 2) {
                setResults([]);
                return;
            }
            setLoading(true);
            try {
                const res = await api.get('/search/search/', {
                    params: { q: query.trim(), type: category }
                });
                setResults(res.data || []);
                setActiveIndex(0);
            } catch (err) {
                console.error('Search query failed:', err);
                setResults([]);
            } finally {
                setLoading(false);
            }
        };

        const timer = setTimeout(fetchResults, 250);
        return () => clearTimeout(timer);
    }, [query, category]);

    const saveRecentSearch = (text) => {
        try {
            const updated = [text, ...recentSearches.filter(s => s !== text)].slice(0, 6);
            setRecentSearches(updated);
            localStorage.setItem('kimz_recent_searches', JSON.stringify(updated));
        } catch { /* storage may be unavailable in private mode */ }
    };

    const handleSaveSearch = async () => {
        if (query.trim().length < 2) return;
        try {
            const res = await api.post('/knowledge/saved-views/', {
                name: query.trim(),
                view_type: 'search',
                filters: { q: query.trim(), type: category }
            });
            setSavedSearches(prev => [res.data, ...prev]);
        } catch (e) { console.error('Failed to save search', e); }
    };

    const handleDeleteSavedSearch = async (id, e) => {
        e.stopPropagation();
        try {
            await api.delete(`/knowledge/saved-views/${id}/`);
            setSavedSearches(prev => prev.filter(s => s.id !== id));
        } catch (err) { console.error(err); }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex(prev => (prev + 1) % (results.length || 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex(prev => (prev - 1 + results.length) % (results.length || 1));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (results[activeIndex]) {
                handleSelect(results[activeIndex]);
            }
        } else if (e.key === 'Escape') {
            onClose();
        }
    };

    const handleSelect = (item) => {
        if (query.trim()) saveRecentSearch(query.trim());
        onClose();
        if (item.url) {
            navigate(item.url);
        }
    };

    const getTypeIcon = (type) => {
        switch (type) {
            case 'PROJECT': return <Layers size={16} className="text-blue-600" />;
            case 'TASK': return <Briefcase size={16} className="text-indigo-600" />;
            case 'TICKET': return <MessageSquare size={16} className="text-amber-600" />;
            case 'USER': return <User size={16} className="text-emerald-600" />;
            case 'DOCUMENT':
            case 'WIKI': return <BookOpen size={16} className="text-purple-600" />;
            default: return <Tag size={16} className="text-slate-500" />;
        }
    };

    return (
        <div
            className="fixed inset-0 z-[120] flex items-start justify-center pt-[12vh] p-4 animate-fade-in"
            onKeyDown={handleKeyDown}
        >
            {/* Backdrop */}
            <div className="fixed inset-0 bg-[#14181D]/45" onClick={onClose}></div>

            {/* Modal Dialog */}
            <div className="relative w-full max-w-xl bg-white rounded-lg shadow-[0_24px_48px_-12px_rgba(20,24,29,0.28)] border border-[#E3E6EB] overflow-hidden flex flex-col max-h-[76vh] animate-scale-in">
                {/* Search Bar */}
                <div className="flex items-center px-3.5 h-12 border-b border-[#E3E6EB] gap-2.5">
                    <Search className="text-[#9AA2B1] shrink-0" size={16} />
                    <input
                        ref={inputRef}
                        type="text"
                        placeholder="Search projects, tasks, tickets, docs and people"
                        className="flex-1 text-[#1B1F27] placeholder-[#9AA2B1] outline-none text-[14px] bg-transparent"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                    {loading && <Skeleton className="w-[15px] h-[15px] rounded-full shrink-0" />}
                    {query.trim().length >= 2 && (
                        <button
                            onClick={handleSaveSearch}
                            title="Save this search"
                            className="p-1 text-[#9AA2B1] hover:text-[#1B1F27] rounded hover:bg-[#F6F7F9] transition-colors"
                        >
                            <Bookmark size={14} />
                        </button>
                    )}
                    {query && (
                        <button
                            onClick={() => setQuery('')}
                            className="p-1 text-[#9AA2B1] hover:text-[#4B5563] rounded hover:bg-[#F6F7F9] transition-colors"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                {/* Category Filter Chips */}
                <div className="flex items-center gap-1 px-3 h-10 bg-[#FBFBFC] border-b border-[#E3E6EB] overflow-x-auto scrollbar-hide">
                    {CATEGORIES.map((cat) => (
                        <button
                            key={cat.id}
                            onClick={() => setCategory(cat.id)}
                            className={`chip shrink-0 border-transparent ${category === cat.id ? '!bg-[#1B1F27] !text-white' : 'bg-transparent'}`}
                        >
                            {cat.label}
                        </button>
                    ))}
                </div>

                {/* Content Area */}
                <div className="overflow-y-auto p-2 bg-white flex-1 min-h-[220px]">
                    {/* Empty Query: Saved & Recent Searches */}
                    {query.trim().length < 2 && (
                        <div className="p-2 space-y-4">
                            {savedSearches.length > 0 && (
                                <div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-2">
                                        Saved Searches
                                    </span>
                                    <div className="flex flex-wrap gap-2">
                                        {savedSearches.map((s) => (
                                            <button
                                                key={s.id}
                                                onClick={() => {
                                                    setCategory(s.filters?.type || 'all');
                                                    setQuery(s.filters?.q || s.name);
                                                }}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-lg transition"
                                            >
                                                <Bookmark size={12} />
                                                <span>{s.name}</span>
                                                <Trash2
                                                    size={11}
                                                    className="ml-1 text-indigo-400 hover:text-rose-600"
                                                    onClick={(e) => handleDeleteSavedSearch(s.id, e)}
                                                />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {recentSearches.length > 0 ? (
                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                            Recent Searches
                                        </span>
                                        <button
                                            onClick={() => {
                                                localStorage.removeItem('kimz_recent_searches');
                                                setRecentSearches([]);
                                            }}
                                            className="text-[11px] text-slate-400 hover:text-slate-600"
                                        >
                                            Clear
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {recentSearches.map((term, i) => (
                                            <button
                                                key={i}
                                                onClick={() => setQuery(term)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium rounded-lg transition"
                                            >
                                                <Clock size={12} className="text-slate-400" />
                                                <span>{term}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div className="text-center py-10">
                                    <Search className="w-5 h-5 mx-auto text-[#C9CFD9] mb-2" />
                                    <p className="text-[12.5px] text-[#697180]">
                                        Type at least two characters to search the workspace.
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Results Found */}
                    {query.trim().length >= 2 && results.length > 0 && (
                        <div className="space-y-1">
                            {results.map((item, index) => (
                                <button
                                    key={`${item.type}-${item.id}-${index}`}
                                    onMouseEnter={() => setActiveIndex(index)}
                                    onClick={() => handleSelect(item)}
                                    className={`w-full flex items-center gap-2.5 px-2.5 h-11 text-left rounded transition-colors ${
                                        activeIndex === index
                                            ? 'bg-[#F6F7F9] text-[#1B1F27]'
                                            : 'hover:bg-[#F6F7F9] text-[#4B5563]'
                                    }`}
                                >
                                    <div className="w-6 h-6 bg-white border border-[#E3E6EB] rounded flex items-center justify-center shrink-0">
                                        {getTypeIcon(item.type)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between gap-2">
                                            <h4 className="text-[13px] font-medium truncate text-[#1B1F27]">
                                                {item.title}
                                            </h4>
                                            <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#9AA2B1]">
                                                {item.type}
                                            </span>
                                        </div>
                                        {item.preview && (
                                            <p className="text-[11.5px] text-[#9AA2B1] truncate">
                                                {item.preview}
                                            </p>
                                        )}
                                    </div>
                                    {activeIndex === index && (
                                        <ArrowRight size={14} className="text-[#9AA2B1] shrink-0" />
                                    )}
                                </button>
                            ))}
                        </div>
                    )}

                    {/* No Results */}
                    {query.trim().length >= 2 && results.length === 0 && !loading && (
                        <div className="text-center py-12">
                            <p className="text-[12.5px] text-[#4B5563]">No results for “{query}”</p>
                            <p className="text-[11.5px] text-[#9AA2B1] mt-0.5">Try another category or a shorter term.</p>
                        </div>
                    )}
                </div>

                {/* Footer with Keyboard Hints */}
                <div className="px-3.5 h-9 bg-[#FBFBFC] border-t border-[#E3E6EB] flex items-center justify-between text-[11px] text-[#9AA2B1]">
                    <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1"><kbd className="kbd">↑↓</kbd> Navigate</span>
                        <span className="flex items-center gap-1"><kbd className="kbd">↵</kbd> Open</span>
                        <span className="flex items-center gap-1"><kbd className="kbd">esc</kbd> Close</span>
                    </div>
                    <span className="hidden sm:inline">Searches projects, tasks, tickets, docs, people</span>
                </div>
            </div>
        </div>
    );
};

export default GlobalSearch;
