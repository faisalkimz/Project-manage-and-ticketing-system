import { useState } from 'react';
import { Bookmark, Trash2, Star, RotateCcw } from 'lucide-react';
import { useProjectView } from './ProjectViewContext';

export default function SavedViewsBar() {
    const {
        activeSavedViewId, handleApplyProjectView, handleDeleteProjectView,
        handleResetProjectView, handleSaveProjectView, handleSetDefaultProjectView,
        projectSavedViews, user,
    } = useProjectView();
    const [showSaveForm, setShowSaveForm] = useState(false);
    const [viewName, setViewName] = useState('');
    const [viewShared, setViewShared] = useState(false);
    const [saving, setSaving] = useState(false);

    const activeView = projectSavedViews.find(v => v.id === activeSavedViewId) || null;
    const canManageActive = activeView && Number(activeView.user) === Number(user?.id);

    const submitSave = async (e) => {
        e.preventDefault();
        if (!viewName.trim() || saving) return;
        setSaving(true);
        const ok = await handleSaveProjectView({ name: viewName.trim(), shared: viewShared });
        setSaving(false);
        if (ok) {
            setViewName('');
            setViewShared(false);
            setShowSaveForm(false);
        }
    };

    return (
        <div className="px-4 md:px-6 py-2 bg-white border-b border-[#E3E6EB] flex flex-wrap items-center gap-2 text-xs">
            <span className="flex items-center gap-1 text-[11px] font-medium text-[#697180]">
                <Bookmark size={12} /> Views
            </span>
            <select
                aria-label="Saved views"
                value={activeSavedViewId || ''}
                onChange={(e) => {
                    const value = e.target.value;
                    if (!value) {
                        handleResetProjectView();
                        return;
                    }
                    const view = projectSavedViews.find(v => String(v.id) === value);
                    if (view) handleApplyProjectView(view);
                }}
                className="h-6 pl-1.5 pr-5 text-[12px] text-[#4B5563] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6] max-w-[200px]"
            >
                <option value="">No saved view</option>
                {projectSavedViews.map(view => (
                    <option key={view.id} value={view.id}>
                        {view.name}{view.is_shared ? ' (shared)' : ''}{view.is_default ? ' (default)' : ''}
                    </option>
                ))}
            </select>
            <button
                type="button"
                onClick={() => setShowSaveForm(v => !v)}
                className="h-6 px-2 font-semibold text-[#4B5563] border border-[#E3E6EB] rounded bg-white hover:border-[#3B54D6] hover:text-[#3B54D6]"
            >
                {showSaveForm ? 'Cancel' : 'Save view'}
            </button>
            {canManageActive && (
                <>
                    <button
                        type="button"
                        onClick={() => handleSetDefaultProjectView(activeView.id)}
                        className="h-6 px-2 font-semibold text-[#4B5563] border border-[#E3E6EB] rounded bg-white hover:border-[#3B54D6] hover:text-[#3B54D6] flex items-center gap-1"
                        title="Open this view by default for this project"
                    >
                        <Star size={11} /> {activeView.is_default ? 'Default' : 'Set default'}
                    </button>
                    <button
                        type="button"
                        onClick={() => handleDeleteProjectView(activeView.id)}
                        className="h-6 px-2 font-semibold text-[#C24734] border border-[#E3E6EB] rounded bg-white hover:border-[#C24734] flex items-center gap-1"
                        title="Delete this saved view"
                    >
                        <Trash2 size={11} /> Delete
                    </button>
                </>
            )}
            {activeSavedViewId && (
                <button
                    type="button"
                    onClick={handleResetProjectView}
                    className="h-6 px-2 font-semibold text-[#697180] border border-[#E3E6EB] rounded bg-white hover:border-[#3B54D6] hover:text-[#3B54D6] flex items-center gap-1"
                >
                    <RotateCcw size={11} /> Reset filters
                </button>
            )}
            {showSaveForm && (
                <form onSubmit={submitSave} className="flex flex-wrap items-center gap-2 basis-full mt-1">
                    <input
                        type="text"
                        aria-label="Saved view name"
                        value={viewName}
                        onChange={(e) => setViewName(e.target.value)}
                        placeholder="View name"
                        maxLength={255}
                        className="h-6 px-2 w-48 text-[12px] border border-[#E3E6EB] rounded bg-white outline-none focus:border-[#3B54D6]"
                    />
                    <label className="flex items-center gap-1 text-[11.5px] text-[#4B5563]">
                        <input
                            type="checkbox"
                            checked={viewShared}
                            onChange={(e) => setViewShared(e.target.checked)}
                        />
                        Share with my company
                    </label>
                    <button
                        type="submit"
                        disabled={!viewName.trim() || saving}
                        className="h-6 px-3 font-semibold text-white bg-[#3B54D6] rounded hover:bg-[#2E42B4] disabled:opacity-50"
                    >
                        {saving ? 'Saving...' : 'Save current filters'}
                    </button>
                </form>
            )}
        </div>
    );
}
