import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Menu, RefreshCw } from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type { DashboardPayload, ProjectDTO, UserProfileDTO } from './shared/types.ts';
import { Sidebar, type NavSection } from './components/Sidebar.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { FinancialsView } from './components/FinancialsView.tsx';
import { AiEngineView } from './components/AiEngineView.tsx';
import { DistrictsView } from './components/DistrictsView.tsx';
import { DocumentsView } from './components/DocumentsView.tsx';
import { AlertsReportsView } from './components/AlertsReportsView.tsx';
import { AuditAdminView } from './components/AuditAdminView.tsx';
import { ProjectDrawer } from './components/ProjectDrawer.tsx';

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  projects: 'Projects',
  financials: 'Fund & Ledger',
  'ai-engine': 'AI Fraud Engine',
  districts: 'Districts',
  documents: 'Documents',
  alerts: 'Alerts & Reports',
  audit: 'Audit & Admin',
};

export default function App() {
  const [section, setSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);

  const [profile, setProfile] = useState<UserProfileDTO | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const user = auth.currentUser;
      const res = user
        ? await authFetch('/api/dashboard')
        : await fetch('/api/dashboard');
      const json = (await res.json()) as DashboardPayload & { error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? 'Failed to load portal data.');
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, []);

  const syncUserProfile = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/sync', { method: 'POST' });
      if (res.ok) {
        const json = (await res.json()) as { profile: UserProfileDTO };
        setProfile(json.profile);
      }
    } catch {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        void syncUserProfile().then(() => loadDashboard());
      } else {
        setProfile(null);
        void loadDashboard();
      }
    });
    return () => unsub();
  }, [loadDashboard, syncUserProfile]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
      setAuthModalOpen(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setProfile(null);
  };

  const selectedProject: ProjectDTO | null =
    data?.projects.find((p) => p.id === selectedProjectId) ?? null;

  return (
    <div className="min-h-screen flex bg-[#f4f6f9] text-slate-900">
      <Sidebar
        active={section}
        onSelect={setSection}
        openAlertsCount={data?.overview.openAlertsCount ?? 0}
        profile={profile}
        onSignInClick={() => {
          setAuthError(null);
          setAuthModalOpen(true);
        }}
        onSignOut={() => void handleSignOut()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">MPLAD Scheme</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {SECTION_LABELS[section]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {data && data.overview.demoRecordCount > 0 && (
              <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
                Includes fictional demo dataset ({data.overview.demoRecordCount} works)
              </span>
            )}
            <button
              type="button"
              onClick={() => void loadDashboard()}
              aria-label="Refresh dashboard data"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            {!profile && (
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1380px] w-full mx-auto">
          {loading && !data && (
            <div className="space-y-4" aria-label="Loading dashboard">
              <div className="h-8 w-64 bg-slate-200 rounded-md animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          )}

          {error && (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-4" role="alert">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadDashboard()}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 rounded-md hover:bg-red-100 whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          {data && (
            <>
              {section === 'overview' && (
                <OverviewView
                  data={data}
                  onNavigate={setSection}
                  onSelectProject={(p) => setSelectedProjectId(p.id)}
                />
              )}
              {section === 'projects' && (
                <ProjectsView
                  projects={data.projects}
                  districts={data.districts}
                  profile={profile}
                  onSelectProject={(p) => setSelectedProjectId(p.id)}
                  onRefresh={loadDashboard}
                  onRequireSignIn={() => setAuthModalOpen(true)}
                />
              )}
              {section === 'financials' && (
                <FinancialsView
                  projects={data.projects}
                  allocations={data.allocations}
                  transactions={data.transactions}
                  profile={profile}
                  onRefresh={loadDashboard}
                  onRequireSignIn={() => setAuthModalOpen(true)}
                />
              )}
              {section === 'ai-engine' && (
                <AiEngineView
                  projects={data.projects}
                  duplicates={data.duplicates}
                  profile={profile}
                  onSelectProject={(p) => setSelectedProjectId(p.id)}
                  onRefresh={loadDashboard}
                  onRequireSignIn={() => setAuthModalOpen(true)}
                />
              )}
              {section === 'districts' && <DistrictsView districts={data.districts} />}
              {section === 'documents' && (
                <DocumentsView
                  documents={data.documents}
                  projects={data.projects}
                  profile={profile}
                  onRefresh={loadDashboard}
                  onRequireSignIn={() => setAuthModalOpen(true)}
                />
              )}
              {section === 'alerts' && (
                <AlertsReportsView
                  data={data}
                  profile={profile}
                  onSelectProject={(p) => setSelectedProjectId(p.id)}
                  onRefresh={loadDashboard}
                  onRequireSignIn={() => setAuthModalOpen(true)}
                />
              )}
              {section === 'audit' && (
                <AuditAdminView
                  notifications={data.notifications}
                  profile={profile}
                  onRequireSignIn={() => setAuthModalOpen(true)}
                  onRefresh={async () => {
                    await syncUserProfile();
                    await loadDashboard();
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ProjectDrawer
        project={selectedProject}
        duplicates={data?.duplicates ?? []}
        profile={profile}
        onClose={() => setSelectedProjectId(null)}
        onRequireSignIn={() => setAuthModalOpen(true)}
        onNarrativeSaved={loadDashboard}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onGoogleSignIn={handleGoogleSignIn}
        error={authError}
        busy={authBusy}
      />
    </div>
  );
}
