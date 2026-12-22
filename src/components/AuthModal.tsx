import { useState } from 'react';
import { ShieldCheck, X, ArrowRight } from 'lucide-react';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
  error: string | null;
  busy: boolean;
}

const BACKDROP_SRC = '/src/assets/images/civic_portal_backdrop_1797921439034.jpg';

export function AuthModal({ open, onClose, onGoogleSignIn, error, busy }: AuthModalProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-3xl bg-white rounded-lg border border-slate-200 overflow-hidden grid md:grid-cols-2">
        <div className="relative hidden md:flex flex-col justify-end p-8 bg-[#0b1628] text-white min-h-[420px]">
          {!imgFailed && (
            <img
              src={BACKDROP_SRC}
              alt="Civic Secretariat Architecture"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b1628] via-[#0b1628]/70 to-transparent" />
          <div className="relative z-10 space-y-3">
            <ShieldCheck className="w-7 h-7 text-blue-400" aria-hidden="true" />
            <h2 className="text-xl font-semibold tracking-tight text-balance">
              MPLAD Scheme Financial Oversight Portal
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Role-based workspace for Administrators, MPs, District Authorities, Monitoring Officers, and Auditors backed by Cloud SQL and Isolation Forest anomaly detection.
            </p>
          </div>
        </div>

        <div className="p-8 flex flex-col justify-between bg-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="auth-modal-title" className="text-xl font-semibold text-slate-900">
                Portal Sign In
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Authenticate with your Google account to unlock role-based mutations and audit trails.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="my-8 space-y-4">
            {error && (
              <div className="p-3 rounded-md border border-red-200 bg-red-50 text-sm text-red-700" role="alert">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
              {!busy && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
            </button>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-slate-700">Role Access Summary</div>
              <ul className="text-xs text-slate-600 space-y-1.5">
                <li>System Administrator · Full access, user role management, deletions</li>
                <li>MP / Representative · Register and monitor constituency works</li>
                <li>District Authority · Release funds, log invoices, upload evidence</li>
                <li>Monitoring Officer · Run AI scans and triage fraud alerts</li>
                <li>Auditor · Escalate alerts and inspect immutable audit logs</li>
              </ul>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 self-start"
          >
            Continue browsing read-only demo dataset
          </button>
        </div>
      </div>
    </div>
  );
}
