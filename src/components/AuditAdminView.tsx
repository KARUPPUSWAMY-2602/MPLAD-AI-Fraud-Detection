import { useEffect, useState } from 'react';
import { Bell, Lock, ShieldCheck } from 'lucide-react';
import type {
  AuditLogDTO,
  NotificationDTO,
  RoleCode,
  UserProfileDTO,
} from '../shared/types.ts';
import { formatShortDate } from '../lib/formatters.ts';
import { authFetch } from '../lib/firebase.ts';

interface AuditAdminViewProps {
  notifications: NotificationDTO[];
  profile: UserProfileDTO | null;
  onRequireSignIn: () => void;
  onRefresh: () => Promise<void>;
}

interface AdminUserRow {
  id: number;
  email: string;
  fullName: string;
  designation: string;
  roleCode: RoleCode;
  roleName: string;
  createdAt: string;
}

const ROLE_OPTIONS: Array<{ code: RoleCode; label: string }> = [
  { code: 'SYSTEM_ADMIN', label: 'System Administrator' },
  { code: 'MP_REPRESENTATIVE', label: 'MP / Authorized Representative' },
  { code: 'DISTRICT_AUTHORITY', label: 'District Authority' },
  { code: 'MONITORING_OFFICER', label: 'Project Monitoring Officer' },
  { code: 'AUDITOR', label: 'Auditor' },
];

export function AuditAdminView({
  notifications,
  profile,
  onRequireSignIn,
  onRefresh,
}: AuditAdminViewProps) {
  const [auditLogs, setAuditLogs] = useState<AuditLogDTO[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [designation, setDesignation] = useState(profile?.designation ?? '');
  const [feedback, setFeedback] = useState<string | null>(null);

  const canReadAudit =
    profile && ['SYSTEM_ADMIN', 'AUDITOR'].includes(profile.roleCode);
  const isAdmin = profile?.roleCode === 'SYSTEM_ADMIN';

  useEffect(() => {
    setFullName(profile?.fullName ?? '');
    setDesignation(profile?.designation ?? '');
  }, [profile]);

  useEffect(() => {
    if (!canReadAudit) return;
    authFetch('/api/audit-logs')
      .then((r) => (r.ok ? r.json() : { logs: [] }))
      .then((d: { logs?: AuditLogDTO[] }) => setAuditLogs(d.logs ?? []))
      .catch(() => setAuditLogs([]));
  }, [canReadAudit]);

  useEffect(() => {
    if (!isAdmin) return;
    authFetch('/api/admin/users')
      .then((r) => (r.ok ? r.json() : { users: [] }))
      .then((d: { users?: AdminUserRow[] }) => setAdminUsers(d.users ?? []))
      .catch(() => setAdminUsers([]));
  }, [isAdmin]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await authFetch('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName, designation }),
    });
    if (res.ok) {
      setFeedback('Profile updated successfully.');
      await onRefresh();
    } else {
      setFeedback('Unable to update profile.');
    }
  };

  const handleRoleChange = async (userId: number, roleCode: RoleCode) => {
    const res = await authFetch(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ roleCode }),
    });
    if (res.ok) {
      setAdminUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, roleCode } : u)),
      );
      setFeedback('User role updated and recorded in audit trail.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Notifications, Audit Trail & Administration
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Review scheme notifications, immutable activity records, profile settings, and role permissions.
        </p>
      </div>

      {feedback && (
        <div className="p-3 rounded-md bg-blue-50 border border-blue-200 text-sm text-blue-900">
          {feedback}
        </div>
      )}

      {/* Notifications & Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <Bell className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Recent Notifications</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No notifications recorded.</div>
            ) : (
              notifications.map((n) => (
                <div key={n.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{n.title}</div>
                    <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {n.category} · {n.severity} · {formatShortDate(n.createdAt)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Your Profile</h2>
          </div>
          {profile ? (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                <div className="text-sm font-mono text-slate-800">{profile.email}</div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Assigned Role</label>
                <div className="text-sm font-medium text-blue-800">{profile.roleName}</div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
                <input
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                Save Profile
              </button>
            </form>
          ) : (
            <div className="space-y-3 text-sm text-slate-600">
              <p>Sign in with Google to view your profile, permissions, and restricted audit logs.</p>
              <button
                type="button"
                onClick={onRequireSignIn}
                className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                Sign In
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Immutable System Audit Trail</h2>
            <p className="text-xs text-slate-500">Accessible to System Administrators and Auditors</p>
          </div>
          {!canReadAudit && <Lock className="w-4 h-4 text-slate-400" aria-hidden="true" />}
        </div>
        {!canReadAudit ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Sign in with a System Administrator or Auditor account to inspect security and modification logs.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-800">{log.actorEmail}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-900">{log.action}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                      {log.entityType}:{log.entityId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Role Management (Admin Only) */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">User & Role Management</h2>
            <p className="text-xs text-slate-500">Assign RBAC roles to registered portal users</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Name</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Joined</th>
                  <th className="py-2.5 px-4">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {adminUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">{u.fullName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{u.email}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{formatShortDate(u.createdAt)}</td>
                    <td className="py-3 px-4">
                      <select
                        value={u.roleCode}
                        onChange={(e) => void handleRoleChange(u.id, e.target.value as RoleCode)}
                        aria-label={`Assign role for ${u.email}`}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {ROLE_OPTIONS.map((ro) => (
                          <option key={ro.code} value={ro.code}>{ro.label}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
