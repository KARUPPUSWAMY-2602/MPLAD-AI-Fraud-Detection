import { useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type {
  AlertStatus,
  DashboardPayload,
  FraudAlertDTO,
  ProjectDTO,
  UserProfileDTO,
} from '../shared/types.ts';
import { buildCsvDocument, formatShortDate } from '../lib/formatters.ts';
import { RiskLabel, StatusLabel } from './RiskLabel.tsx';
import { authFetch } from '../lib/firebase.ts';

interface AlertsReportsViewProps {
  data: DashboardPayload;
  profile: UserProfileDTO | null;
  onSelectProject: (p: ProjectDTO) => void;
  onRefresh: () => Promise<void>;
  onRequireSignIn: () => void;
}

function triggerCsvDownload(fileName: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function AlertsReportsView({
  data,
  profile,
  onSelectProject,
  onRefresh,
  onRequireSignIn,
}: AlertsReportsViewProps) {
  const [statusFilter, setStatusFilter] = useState('All');
  const [editing, setEditing] = useState<FraudAlertDTO | null>(null);
  const [nextStatus, setNextStatus] = useState<AlertStatus>('Under Review');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const canTriage =
    profile &&
    ['SYSTEM_ADMIN', 'DISTRICT_AUTHORITY', 'MONITORING_OFFICER', 'AUDITOR'].includes(
      profile.roleCode,
    );

  const filtered =
    statusFilter === 'All'
      ? data.alerts
      : data.alerts.filter((a) => a.status === statusFilter);

  const openTriage = (alert: FraudAlertDTO) => {
    if (!profile) {
      onRequireSignIn();
      return;
    }
    setEditing(alert);
    setNextStatus(alert.status);
    setNotes(alert.resolutionNotes);
    setErrMsg(null);
  };

  const handleSaveTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await authFetch(`/api/alerts/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, resolutionNotes: notes }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrMsg(json.error ?? 'Failed to update alert.');
      } else {
        setEditing(null);
        await onRefresh();
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setSaving(false);
    }
  };

  const exportProjectsCsv = () => {
    const csv = buildCsvDocument(
      [
        'Project Code',
        'Title',
        'District',
        'State',
        'Category',
        'Estimated (INR Lakhs)',
        'Sanctioned (INR Lakhs)',
        'Released (INR Lakhs)',
        'Expenditure (INR Lakhs)',
        'Status',
        'Risk Score',
        'Risk Category',
        'Classification',
        'Demo Record',
      ],
      data.projects.map((p) => [
        p.projectCode,
        p.title,
        p.districtName,
        p.state,
        p.category,
        p.estimatedCost,
        p.sanctionedAmount,
        p.releasedAmount,
        p.actualExpenditure,
        p.status,
        p.latestPrediction?.riskScore ?? '',
        p.latestPrediction?.riskCategory ?? '',
        p.latestPrediction?.classification ?? '',
        p.isDemo ? 'Yes' : 'No',
      ]),
    );
    triggerCsvDownload('MPLAD_Projects_Audit_Report.csv', csv);
  };

  const exportAlertsCsv = () => {
    const csv = buildCsvDocument(
      ['Alert Code', 'Project Code', 'District', 'Type', 'Severity', 'Status', 'Description', 'Notes'],
      data.alerts.map((a) => [
        a.alertCode,
        a.projectCode,
        a.districtName,
        a.alertType,
        a.severity,
        a.status,
        a.description,
        a.resolutionNotes,
      ]),
    );
    triggerCsvDownload('MPLAD_Fraud_Alerts_Report.csv', csv);
  };

  const exportDistrictsCsv = () => {
    const csv = buildCsvDocument(
      ['Code', 'District', 'State', 'Projects', 'Completed', 'Delayed', 'Flagged', 'Sanctioned (L)', 'Released (L)', 'Expenditure (L)', 'Avg Risk'],
      data.districts.map((d) => [
        d.code,
        d.name,
        d.state,
        d.projectCount,
        d.completedCount,
        d.delayedCount,
        d.flaggedCount,
        d.sanctionedTotal,
        d.releasedTotal,
        d.expenditureTotal,
        d.avgRiskScore,
      ]),
    );
    triggerCsvDownload('MPLAD_District_Summary_Report.csv', csv);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Fraud Alerts & Audit Reports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Triage flagged anomaly cases and export formula-safe CSV/Excel or print-ready PDF audit reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
        >
          <Printer className="w-4 h-4" aria-hidden="true" />
          <span>Print / Save PDF Report</span>
        </button>
      </div>

      {/* Report Export Strip */}
      <div className="no-print grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-slate-900">Scheme Project Report</div>
            <div className="text-xs text-slate-500 mt-0.5">All {data.projects.length} works & AI scores (CSV/Excel)</div>
          </div>
          <button
            type="button"
            onClick={exportProjectsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-slate-900">Fraud Alert Audit Log</div>
            <div className="text-xs text-slate-500 mt-0.5">{data.alerts.length} alerts with triage notes (CSV/Excel)</div>
          </div>
          <button
            type="button"
            onClick={exportAlertsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-slate-900">District Financial Summary</div>
            <div className="text-xs text-slate-500 mt-0.5">{data.districts.length} districts rollup (CSV/Excel)</div>
          </div>
          <button
            type="button"
            onClick={exportDistrictsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export
          </button>
        </div>
      </div>

      {/* Alert Queue */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-900">Alert Triage Queue</div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter alerts by status"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Under Review">Under Review</option>
            <option value="Escalated">Escalated</option>
            <option value="Resolved">Resolved</option>
            <option value="Dismissed">Dismissed</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Alert / Project</th>
                <th className="py-2.5 px-4">Finding</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Updated</th>
                <th className="py-2.5 px-4 text-right no-print">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((a) => {
                const proj = data.projects.find((p) => p.id === a.projectId);
                return (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => proj && onSelectProject(proj)}
                        className="text-left group"
                      >
                        <div className="font-mono text-xs font-semibold text-blue-700 group-hover:underline">
                          {a.alertCode} · {a.projectCode}
                        </div>
                        <div className="text-xs text-slate-500">{a.districtName}</div>
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-medium text-slate-900">{a.alertType}</div>
                      <div className="text-xs text-slate-600 max-w-[320px]">{a.description}</div>
                      {a.resolutionNotes && (
                        <div className="text-[11px] text-slate-500 mt-1">Note: {a.resolutionNotes}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <RiskLabel category={a.severity} score={a.riskScore ?? undefined} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={a.status} />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {formatShortDate(a.updatedAt)}
                    </td>
                    <td className="py-3 px-4 text-right no-print">
                      <button
                        type="button"
                        onClick={() => openTriage(a)}
                        className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                      >
                        {canTriage ? 'Update' : 'Sign In'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white rounded-lg border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Update {editing.alertCode}
              </h2>
              <button type="button" onClick={() => setEditing(null)} aria-label="Close dialog" className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveTriage(e)} className="p-6 space-y-4">
              {errMsg && (
                <div className="p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-700">
                  {errMsg}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Alert Status</label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as AlertStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="Open">Open</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Escalated">Escalated</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Dismissed">Dismissed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Audit / Resolution Notes</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="Document field inspection findings or escalation reason..."
                />
              </div>
              <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-md">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-60">
                  {saving ? 'Saving...' : 'Save Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
