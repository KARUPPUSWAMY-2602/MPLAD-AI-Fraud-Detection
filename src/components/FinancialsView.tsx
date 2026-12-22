import { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { AlertTriangle, Plus, X } from 'lucide-react';
import type {
  FundAllocationDTO,
  ProjectDTO,
  TransactionDTO,
  UserProfileDTO,
} from '../shared/types.ts';
import { formatLakhs, formatShortDate } from '../lib/formatters.ts';
import { StatusLabel } from './RiskLabel.tsx';
import { authFetch } from '../lib/firebase.ts';

interface FinancialsViewProps {
  projects: ProjectDTO[];
  allocations: FundAllocationDTO[];
  transactions: TransactionDTO[];
  profile: UserProfileDTO | null;
  onRefresh: () => Promise<void>;
  onRequireSignIn: () => void;
}

export function FinancialsView({
  projects,
  allocations,
  transactions,
  profile,
  onRefresh,
  onRequireSignIn,
}: FinancialsViewProps) {
  const [tab, setTab] = useState<'transactions' | 'allocations'>('transactions');
  const [showTxnModal, setShowTxnModal] = useState(false);
  const [showOnlyAnomalies, setShowOnlyAnomalies] = useState(false);
  const [txnError, setTxnError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [txnForm, setTxnForm] = useState({
    projectId: String(projects[0]?.id ?? ''),
    vendorName: '',
    invoiceNumber: '',
    amount: '',
    txnDate: '2026-04-12',
    paymentMode: 'PFMS / DBT',
    category: 'Civil Works',
  });

  const canWriteFinance =
    profile && ['SYSTEM_ADMIN', 'DISTRICT_AUTHORITY'].includes(profile.roleCode);

  const varianceChartData = [...projects]
    .sort(
      (a, b) =>
        Math.abs(b.actualExpenditure - b.estimatedCost) -
        Math.abs(a.actualExpenditure - a.estimatedCost),
    )
    .slice(0, 8)
    .map((p) => ({
      code: p.projectCode.replace('MPL-2025-', '#'),
      estimated: p.estimatedCost,
      actual: p.actualExpenditure,
    }));

  const visibleTxns = showOnlyAnomalies
    ? transactions.filter((t) => t.anomalyFlags.length > 0 || t.status === 'Flagged')
    : transactions;

  const flaggedTxnCount = transactions.filter(
    (t) => t.anomalyFlags.length > 0 || t.status === 'Flagged',
  ).length;

  const handleOpenTxn = () => {
    if (!profile) {
      onRequireSignIn();
      return;
    }
    setTxnError(null);
    setTxnForm((prev) => ({ ...prev, projectId: prev.projectId || String(projects[0]?.id ?? '') }));
    setShowTxnModal(true);
  };

  const handleTxnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxnError(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          ...txnForm,
          projectId: Number(txnForm.projectId),
          amount: Number(txnForm.amount),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setTxnError(json.error ?? 'Failed to record transaction.');
        return;
      }
      setShowTxnModal(false);
      await onRefresh();
    } catch (err) {
      setTxnError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Fund Allocation & Vendor Ledger
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Monitor release tranches, estimated vs actual cost deviations, duplicate invoices, and split-billing patterns.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenTxn}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{canWriteFinance ? 'Record Transaction' : 'Sign In to Record'}</span>
        </button>
      </div>

      {/* Cost Variance Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Largest Estimated vs Actual Cost Variances
            </h2>
            <p className="text-xs text-slate-500">Top 8 projects ranked by absolute spending deviation (INR Lakhs)</p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" aria-hidden="true" />
              Estimated
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-700" aria-hidden="true" />
              Actual Spend
            </span>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={varianceChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="code" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(val: unknown) => formatLakhs(Number(val))}
                contentStyle={{
                  backgroundColor: '#0b1628',
                  border: 'none',
                  borderRadius: '6px',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="estimated" name="Estimated" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
              <Bar dataKey="actual" name="Actual Spend" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tabbed Ledger */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setTab('transactions')}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                tab === 'transactions' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Vendor Transactions ({transactions.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('allocations')}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                tab === 'allocations' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Fund Tranches ({allocations.length})
            </button>
          </div>
          {tab === 'transactions' && (
            <button
              type="button"
              onClick={() => setShowOnlyAnomalies((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                showOnlyAnomalies
                  ? 'border-red-300 bg-red-50 text-red-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Anomalies Only ({flaggedTxnCount})</span>
            </button>
          )}
        </div>

        {tab === 'transactions' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Reference / Invoice</th>
                  <th className="py-2.5 px-4">Project & Vendor</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Anomaly Signals</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleTxns.map((t) => (
                  <tr key={t.id} className={t.anomalyFlags.length > 0 ? 'bg-red-50/35' : ''}>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-xs font-medium text-slate-900">{t.txnRef}</div>
                      <div className="font-mono text-[11px] text-slate-500">{t.invoiceNumber}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-medium text-slate-900">{t.vendorName}</div>
                      <div className="text-xs text-slate-500">
                        {t.projectCode} · {t.districtName}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {formatShortDate(t.txnDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {formatLakhs(t.amount)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {t.anomalyFlags.length > 0 ? (
                        <div className="text-red-700 font-medium space-y-0.5">
                          {t.anomalyFlags.map((flag, i) => (
                            <div key={i}>{flag}</div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">Nominal</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={t.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Project</th>
                  <th className="py-2.5 px-4">FY / Tranche</th>
                  <th className="py-2.5 px-4">Release Date</th>
                  <th className="py-2.5 px-4 text-right">Sanctioned</th>
                  <th className="py-2.5 px-4 text-right">Released</th>
                  <th className="py-2.5 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allocations.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-medium text-slate-900">{a.projectCode}</div>
                      <div className="text-xs text-slate-500 truncate max-w-[240px]">{a.districtName} · {a.projectTitle}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {a.fiscalYear} · T{a.trancheNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {formatShortDate(a.releaseDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {formatLakhs(a.sanctionedAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {formatLakhs(a.releasedAmount)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{a.remarks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showTxnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white rounded-lg border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Record Vendor Transaction</h2>
              <button type="button" onClick={() => setShowTxnModal(false)} aria-label="Close modal" className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleTxnSubmit(e)} className="p-6 space-y-4">
              {txnError && (
                <div className="p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-700">
                  {txnError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Project</label>
                <select
                  value={txnForm.projectId}
                  onChange={(e) => setTxnForm({ ...txnForm, projectId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.projectCode} — {p.districtName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vendor Name</label>
                  <input
                    required
                    value={txnForm.vendorName}
                    onChange={(e) => setTxnForm({ ...txnForm, vendorName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Invoice Number</label>
                  <input
                    required
                    value={txnForm.invoiceNumber}
                    onChange={(e) => setTxnForm({ ...txnForm, invoiceNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount (₹ Lakhs)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={txnForm.amount}
                    onChange={(e) => setTxnForm({ ...txnForm, amount: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Transaction Date</label>
                  <input
                    type="date"
                    required
                    value={txnForm.txnDate}
                    onChange={(e) => setTxnForm({ ...txnForm, txnDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={txnForm.paymentMode}
                    onChange={(e) => setTxnForm({ ...txnForm, paymentMode: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="PFMS / DBT">PFMS / DBT</option>
                    <option value="RTGS">RTGS</option>
                    <option value="NEFT">NEFT</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expense Head</label>
                  <input
                    required
                    value={txnForm.category}
                    onChange={(e) => setTxnForm({ ...txnForm, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
                <button type="button" onClick={() => setShowTxnModal(false)} className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-md">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-60">
                  {submitting ? 'Recording...' : 'Save & Re-Scan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
