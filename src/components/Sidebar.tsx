import { useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Landmark,
  BrainCircuit,
  MapPin,
  FileText,
  ShieldAlert,
  ClipboardList,
  LogOut,
  LogIn,
  X,
  Shield,
} from 'lucide-react';
import type { UserProfileDTO } from '../shared/types.ts';

export type NavSection =
  | 'overview'
  | 'projects'
  | 'financials'
  | 'ai-engine'
  | 'districts'
  | 'documents'
  | 'alerts'
  | 'audit';

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  openAlertsCount: number;
  profile: UserProfileDTO | null;
  onSignInClick: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'financials', label: 'Fund & Ledger', icon: Landmark },
  { id: 'ai-engine', label: 'AI Fraud Engine', icon: BrainCircuit },
  { id: 'districts', label: 'Districts', icon: MapPin },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'alerts', label: 'Alerts & Reports', icon: ShieldAlert },
  { id: 'audit', label: 'Audit & Admin', icon: ClipboardList },
];

const EMBLEM_SRC = '/src/assets/images/mplad_shield_emblem_1797921441308.jpg';

export function Sidebar({
  active,
  onSelect,
  openAlertsCount,
  profile,
  onSignInClick,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const handleNav = (id: NavSection) => {
    onSelect(id);
    onCloseMobile();
  };

  const content = (
    <div className="flex flex-col h-full bg-[#0b1628] text-slate-200 w-[252px] shrink-0">
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          {!imgFailed ? (
            <img
              src={EMBLEM_SRC}
              alt="MPLAD Vigilance Seal"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-9 h-9 rounded-md object-cover shrink-0 border border-white/15"
            />
          ) : (
            <div className="w-9 h-9 rounded-md bg-blue-700/30 border border-white/15 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-blue-300" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white tracking-tight truncate">
              MPLAD Vigil
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              Scheme Fraud Monitor
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md focus-visible:outline-2 focus-visible:outline-blue-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-400 ${
                isActive
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'alerts' && openAlertsCount > 0 && (
                <span
                  className={`font-mono tabular-nums text-xs ${
                    isActive ? 'text-blue-100' : 'text-amber-400'
                  }`}
                >
                  {openAlertsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10">
        {profile ? (
          <div className="space-y-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">{profile.fullName}</div>
              <div className="text-xs text-slate-400 truncate">{profile.roleName}</div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/15 rounded-md transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-400 leading-relaxed">
              Viewing read-only demo data. Sign in to manage works, upload evidence, or triage alerts.
            </p>
            <button
              type="button"
              onClick={onSignInClick}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-md transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-screen sticky top-0 shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Dismiss navigation overlay"
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
