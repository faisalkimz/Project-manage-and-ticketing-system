import { useState, useEffect, useRef, createElement } from 'react';
import { BrowserRouter as Router, Routes, Route, Outlet, Link, useNavigate } from 'react-router-dom';
import { Menu, Home, Briefcase, MessageSquare, Search, Inbox } from 'lucide-react';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import ShortcutsModal, { SHORTCUT_TARGETS } from './components/ShortcutsModal';
import Dashboard from './pages/Dashboard';
import RoleDashboard from './pages/RoleDashboard';
import Projects from './pages/Projects';
import ProjectDetails from './pages/ProjectDetails';
import Workspace from './pages/Workspace';
import Workspaces from './pages/Workspaces';
import WorkspaceSettings from './pages/WorkspaceSettings';
import Tickets from './pages/Tickets';
import TicketDetails from './pages/TicketDetails';
import Team from './pages/Team';
import Settings from './pages/Settings';
import Jira from './pages/Jira';
import Landing from './pages/Landing';
import Login from './pages/Login';
import SsoCallback from './pages/SsoCallback';
import PasswordReset from './pages/PasswordReset';
import PasswordResetConfirm from './pages/PasswordResetConfirm';
import Signup from './pages/Signup';
import Onboarding from './pages/Onboarding';
import Portfolios from './pages/Portfolios';
import PortfolioReports from './pages/PortfolioReports';
import PortfolioDetails from './pages/PortfolioDetails';
import Notifications from './pages/Notifications';
import Integrations from './pages/Integrations';
import AppDirectory from './pages/AppDirectory';
import Automation from './pages/Automation';
import Knowledge from './pages/Knowledge';
import Reports from './pages/Reports';
import UniversalTimeline from './pages/UniversalTimeline';
import PublicPortal from './pages/PublicPortal';
import Messages from './pages/Messages';
import CustomDashboard from './pages/CustomDashboard';
import Approvals from './pages/Approvals';
import Favourites from './pages/Favourites';
import Meetings from './pages/Meetings';
import Epics from './pages/Epics';
import InviteAccept from './pages/InviteAccept';
import Forms from './pages/Forms';
import PublicForm from './pages/PublicForm';
import AIAssistant from './pages/AIAssistant'
import Trash from './pages/Trash';
import MyTasks from './pages/MyTasks';
import GlobalSearch from './components/GlobalSearch';
import ProtectedRoute from './components/ProtectedRoute';
import useAuthStore from './store/authStore';
import { ToastProvider } from './components/Toast';
import { ConfirmProvider } from './components/ConfirmModal';
import { PresenceProvider } from './components/PresenceProvider';
import { initNativeApp, onNativeNavigate } from './services/nativeApp';
import OfflineBanner from './components/OfflineBanner';

const isTypingTarget = (target) => target instanceof HTMLElement && (
  ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable
);

const MainLayoutInner = () => {
  const { isAuthenticated } = useAuthStore();
  const navigate = useNavigate();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const gPressedAt = useRef(0);
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia('(max-width: 1023px)').matches
  );

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)');
    const syncLayout = () => {
      setIsMobile(media.matches);
      // The drawer only exists on mobile; leaving it open over a desktop
      // layout would leave a stray overlay behind.
      if (!media.matches) setIsSidebarOpen(false);
    };
    syncLayout();
    media.addEventListener('change', syncLayout);
    window.addEventListener('resize', syncLayout);
    return () => {
      media.removeEventListener('change', syncLayout);
      window.removeEventListener('resize', syncLayout);
    };
  }, []);

  useEffect(() => onNativeNavigate((path) => navigate(path)), [navigate]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        setIsSearchOpen(true);
        return;
      }
      if (isShortcutsOpen) {
        if (e.key === 'Escape' || e.key === '?') setIsShortcutsOpen(false);
        return;
      }
      if (isSearchOpen) return;

      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setIsShortcutsOpen(true);
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setIsSearchOpen(true);
        return;
      }
      if (key === 'g') {
        e.preventDefault();
        gPressedAt.current = Date.now();
        return;
      }
      if (gPressedAt.current && Date.now() - gPressedAt.current < 1500) {
        gPressedAt.current = 0;
        const path = SHORTCUT_TARGETS[key];
        if (path) {
          e.preventDefault();
          navigate(path);
        }
      } else {
        gPressedAt.current = 0;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAuthenticated, isSearchOpen, isShortcutsOpen, navigate]);

  const mobileNavItem = (to, label, Icon) => {
    const active = to === '/' ? window.location.pathname === '/' : window.location.pathname.startsWith(to);
    return (
      <Link
        key={to}
        to={to}
        aria-current={active ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-14 text-[10px] font-medium transition-colors ${
          active ? 'text-[#3B54D6]' : 'text-[#697180] hover:text-[#4B5563]'
        }`}
      >
        {createElement(Icon, { size: 18, strokeWidth: active ? 2.2 : 1.9 })}
        <span>{label}</span>
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-[#FBFBFC]">
      <OfflineBanner />
      {isAuthenticated && (
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:px-3 focus:py-2 focus:bg-white focus:text-[#1B1F27] focus:border focus:border-[#3B54D6] focus:rounded text-sm font-semibold"
        >
          Skip to main content
        </a>
      )}
      {isAuthenticated && (
        <Sidebar
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          isMobile={isMobile}
          onOpenSearch={() => { setIsSearchOpen(true); setIsSidebarOpen(false); }}
        />
      )}

      {isAuthenticated && isMobile && (
        <nav aria-label="Main navigation" className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E3E6EB] z-[70] flex items-stretch pb-[env(safe-area-inset-bottom)]">
          {mobileNavItem('/', 'Home', Home)}
          {mobileNavItem('/projects', 'Projects', Briefcase)}
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 flex-1 h-14 text-[10px] font-medium text-[#697180] hover:text-[#4B5563] transition-colors"
          >
            <Search size={18} strokeWidth={1.9} />
            <span>Search</span>
          </button>
          {mobileNavItem('/tickets', 'Tickets', MessageSquare)}
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            aria-label="Open more navigation"
            className="flex flex-col items-center justify-center gap-0.5 flex-1 h-14 text-[10px] font-medium text-[#697180] hover:text-[#4B5563] transition-colors"
          >
            <Menu size={18} strokeWidth={1.9} />
            <span>More</span>
          </button>
        </nav>
      )}

      {isSearchOpen && <GlobalSearch onClose={() => setIsSearchOpen(false)} />}
      {isShortcutsOpen && <ShortcutsModal onClose={() => setIsShortcutsOpen(false)} />}

      <div
        id="main-content"
        tabIndex={-1}
        className={`min-w-0 transition-[padding] duration-200 outline-none ${
          isAuthenticated ? 'lg:pl-[var(--sidebar-width,15rem)]' : ''
        } ${isAuthenticated && isMobile ? 'pb-[calc(3.5rem+env(safe-area-inset-bottom))]' : ''}`}
      >
        {isAuthenticated && !isMobile && (
          <TopBar
            onOpenSearch={() => setIsSearchOpen(true)}
            onOpenShortcuts={() => setIsShortcutsOpen(true)}
          />
        )}
        <Outlet />
      </div>
    </div>
  );
};

const MainLayout = () => (
  <PresenceProvider>
    <MainLayoutInner />
  </PresenceProvider>
);

/**
 * Default page: signed-in users land on their home view, visitors get the
 * marketing site.
 */
const RootPage = () => {
  const { isAuthenticated, loading } = useAuthStore();

  if (loading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-white">
        <div className="w-8 h-8 rounded-full bg-[#E8EAEE] animate-pulse" />
      </div>
    );
  }

  return isAuthenticated ? <Dashboard /> : <Landing />;
};

function App() {
  const { checkAuth } = useAuthStore();

  useEffect(() => {
    checkAuth();
    initNativeApp();
  }, []);

  return (
    <Router>
      <ToastProvider>
        <ConfirmProvider>
          <Routes>
          {/* Public Routes */}
          <Route path="/login" element={<Login />} />
          <Route path="/sso/callback" element={<SsoCallback />} />
          <Route path="/password-reset" element={<PasswordReset />} />
          <Route path="/password-reset/confirm/:uidb64/:token" element={<PasswordResetConfirm />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/invite/accept" element={<InviteAccept />} />
          <Route path="/portal" element={<PublicPortal />} />
          <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
          <Route path="/f/:token" element={<PublicForm />} />

          {/* Protected Main App Routes */}
          <Route path="/" element={<MainLayout />}>
            <Route index element={<RootPage />} />
            <Route path="dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="dashboard/personal" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="dashboard/team" element={<ProtectedRoute><RoleDashboard mode="team" /></ProtectedRoute>} />
            <Route path="dashboard/executive" element={<ProtectedRoute><RoleDashboard mode="executive" /></ProtectedRoute>} />
            <Route path="my-tasks" element={<ProtectedRoute><MyTasks /></ProtectedRoute>} />
            <Route path="favourites" element={<ProtectedRoute><Favourites /></ProtectedRoute>} />
            <Route path="projects" element={<ProtectedRoute><Projects /></ProtectedRoute>} />
            <Route path="projects/:id" element={<ProtectedRoute><ProjectDetails /></ProtectedRoute>} />
            <Route path="projects/:id/tasks/:taskId" element={<ProtectedRoute><ProjectDetails /></ProtectedRoute>} />
            <Route path="portfolios" element={<ProtectedRoute><Portfolios /></ProtectedRoute>} />
            <Route path="portfolios/:id" element={<ProtectedRoute><PortfolioDetails /></ProtectedRoute>} />
            <Route path="portfolio-reports" element={<ProtectedRoute><PortfolioReports /></ProtectedRoute>} />
            <Route path="workspaces" element={<ProtectedRoute><Workspaces /></ProtectedRoute>} />
            <Route path="workspaces/settings" element={<ProtectedRoute><WorkspaceSettings /></ProtectedRoute>} />
            <Route path="workspace/:id" element={<ProtectedRoute><Workspace /></ProtectedRoute>} />
            <Route path="tickets" element={<ProtectedRoute><Tickets /></ProtectedRoute>} />
            <Route path="tickets/:id" element={<ProtectedRoute><TicketDetails /></ProtectedRoute>} />
            <Route path="team" element={<ProtectedRoute><Team /></ProtectedRoute>} />
            <Route path="settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
            <Route path="notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
            <Route path="integrations" element={<ProtectedRoute><Integrations /></ProtectedRoute>} />
            <Route path="marketplace" element={<ProtectedRoute><AppDirectory /></ProtectedRoute>} />
            <Route path="automation" element={<ProtectedRoute><Automation /></ProtectedRoute>} />
            <Route path="knowledge" element={<ProtectedRoute><Knowledge /></ProtectedRoute>} />
            <Route path="reports" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
            <Route path="timeline" element={<ProtectedRoute><UniversalTimeline /></ProtectedRoute>} />
            <Route path="jira" element={<ProtectedRoute><Jira /></ProtectedRoute>} />
            <Route path="messages" element={<ProtectedRoute><Messages /></ProtectedRoute>} />
            <Route path="dashboard/custom" element={<ProtectedRoute><CustomDashboard /></ProtectedRoute>} />
            <Route path="approvals" element={<ProtectedRoute><Approvals /></ProtectedRoute>} />
            <Route path="meetings" element={<ProtectedRoute><Meetings /></ProtectedRoute>} />
            <Route path="epics" element={<ProtectedRoute><Epics /></ProtectedRoute>} />
            <Route path="forms" element={<ProtectedRoute><Forms /></ProtectedRoute>} />
            <Route path="assistant" element={<ProtectedRoute><AIAssistant /></ProtectedRoute>} />
            <Route path="trash" element={<ProtectedRoute><Trash /></ProtectedRoute>} />
          </Route>
        </Routes>
        </ConfirmProvider>
      </ToastProvider>
    </Router>
  );
}

export default App;
