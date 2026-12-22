import { useMemo, useState } from 'react';
import { ArrowUpDown, Plus, Search, Trash2, X } from 'lucide-react';
import type { DistrictDTO, ProjectDTO, UserProfileDTO } from '../shared/types.ts';
import { formatLakhs } from '../lib/formatters.ts';
import { RiskLabel, StatusLabel } from './RiskLabel.tsx';
import { authFetch } from '../lib/firebase.ts';

interface ProjectsViewProps {
  projects: ProjectDTO[];
  districts: DistrictDTO[];
  profile: UserProfileDTO | null;
  onSelectProject: (p: ProjectDTO) => void;
  onRefresh: () => Promise<void>;
  onRequireSignIn: () => void;
}

const CATEGORIES = [
  'Drinking Water',
  'Education',
  'Roads & Bridges',
  'Healthcare',
  'Energy & Lighting',
  'Sanitation',
  'Community Infrastructure',
] as const;

type SortField = 'code' | 'sanctioned' | 'expenditure' | 'riskScore';

export function ProjectsView({
  projects,
  districts,
  profile,
  onSelectProject,
  onRefresh,
  onRequireSignIn,
}: ProjectsViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [districtFilter, setDistrictFilter] = useState('All');
  const [riskFilter, setRiskFilter] = useState('All');
  const [sortField, setSortField] = useState<SortField>('riskScore');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: '',
    category: 'Drinking Water',
    description: '',
    districtId: String(districts[0]?.id ?? ''),
    location: '',
    estimatedCost: '',
    sanctionedAmount: '',
    releasedAmount: '0',
    actualExpenditure: '0',
    plannedDurationDays: '180',
    actualDurationDays: '0',
    startDate: '2026-04-01',
    targetEndDate: '2026-09-28',
    status: 'Sanctioned',
    implementingAgency: '',
  });

  const canCreate =
    profile &&
    ['SYSTEM_ADMIN', 'MP_REPRESENTATIVE', 'DISTRICT_AUTHORITY'].includes(profile.roleCode);
  const canDelete = profile?.roleCode === 'SYSTEM_ADMIN';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects
      .filter((p) => {
        if (q) {
          const hit =
            p.projectCode.toLowerCase().includes(q) ||
            p.title.toLowerCase().includes(q) ||
            p.districtName.toLowerCase().includes(q) ||
            p.location.toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (statusFilter !== 'All' && p.status !== statusFilter) return false;
        if (districtFilter !== 'All' && String(p.districtId) !== districtFilter) return false;
        if (riskFilter !== 'All' && (p.latestPrediction?.riskCategory ?? 'Low') !== riskFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const mult = sortDir === 'asc' ? 1 : -1;
        if (sortField === 'code') return a.projectCode.localeCompare(b.projectCode) * mult;
        if (sortField === 'sanctioned') return (a.sanctionedAmount - b.sanctionedAmount) * mult;
        if (sortField === 'expenditure') return (a.actualExpenditure - b.actualExpenditure) * mult;
        const sa = a.latestPrediction?.riskScore ?? 0;
        const sb = b.latestPrediction?.riskScore ?? 0;
        return (sa - sb) * mult;
      });
  }, [projects, query, statusFilter, districtFilter, riskFilter, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const handleOpenCreate = () => {
    if (!profile) {
      onRequireSignIn();
      return;
    }
    setFormError(null);
    setForm((prev) => ({ ...prev, districtId: prev.districtId || String(districts[0]?.id ?? '') }));
    setModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          districtId: Number(form.districtId),
          estimatedCost: Number(form.estimatedCost),
          sanctionedAmount: Number(form.sanctionedAmount),
          releasedAmount: Number(form.releasedAmount),
          actualExpenditure: Number(form.actualExpenditure),
          plannedDurationDays: Number(form.plannedDurationDays),
          actualDurationDays: Number(form.actualDurationDays),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error ?? 'Failed to register project.');
        return;
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, project: ProjectDTO) => {
    e.stopPropagation();
    if (!canDelete) return;
    try {
      const res = await authFetch(`/api/projects/${project.id}`, { method: 'DELETE' });
      if (res.ok) await onRefresh();
    } catch {
      // handled silently via refresh
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            MPLAD Project Registry
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track sanctioned works, budget execution, completion timelines, and live AI risk evaluations.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{canCreate ? 'Register Project' : 'Sign In to Register'}</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by project ID, title, district, or location..."
            aria-label="Search projects"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="All">All Statuses</option>
          <option value="Sanctioned">Sanctioned</option>
          <option value="Ongoing">Ongoing</option>
          <option value="Completed">Completed</option>
          <option value="Delayed">Delayed</option>
          <option value="Flagged">Flagged</option>
        </select>

        <select
          value={districtFilter}
          onChange={(e) => setDistrictFilter(e.target.value)}
          aria-label="Filter by district"
          className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="All">All Districts</option>
          {districts.map((d) => (
            <option key={d.id} value={String(d.id)}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          aria-label="Filter by risk category"
          className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="All">All Risk Levels</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">
                  <button type="button" onClick={() => toggleSort('code')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Project <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-4">District</th>
                <th className="py-3 px-4 text-right">
                  <button type="button" onClick={() => toggleSort('sanctioned')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Sanctioned <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button type="button" onClick={() => toggleSort('expenditure')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Expenditure <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">
                  <button type="button" onClick={() => toggleSort('riskScore')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    AI Risk <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                {canDelete && <th className="py-3 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 7 : 6} className="py-10 px-4 text-center text-sm text-slate-500">
                    No projects match the current search or filters.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => onSelectProject(p)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-medium text-slate-900">{p.projectCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{p.category}</span>
                      </div>
                      <div className="font-medium text-slate-900 truncate max-w-[300px] mt-0.5">
                        {p.title}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      <div>{p.districtName}</div>
                      <div className="text-slate-500">{p.state}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-900 whitespace-nowrap">
                      {formatLakhs(p.sanctionedAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                      <span
                        className={
                          p.actualExpenditure > p.sanctionedAmount ? 'text-red-700 font-semibold' : 'text-slate-900'
                        }
                      >
                        {formatLakhs(p.actualExpenditure)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={p.status} />
                    </td>
                    <td className="py-3 px-4">
                      {p.latestPrediction ? (
                        <RiskLabel
                          category={p.latestPrediction.riskCategory}
                          score={p.latestPrediction.riskScore}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Pending</span>
                      )}
                    </td>
                    {canDelete && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => void handleDelete(e, p)}
                          aria-label={`Delete project ${p.projectCode}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-md"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
          <span>
            Showing <strong className="font-mono tabular-nums">{filtered.length}</strong> of{' '}
            <strong className="font-mono tabular-nums">{projects.length}</strong> projects
          </span>
          <span>Click any row to inspect explainable AI breakdown</span>
        </div>
      </div>

      {/* Create Project Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-project-title"
        >
          <div className="w-full max-w-2xl bg-white rounded-lg border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="create-project-title" className="text-lg font-semibold text-slate-900">
                Register New MPLAD Project
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateSubmit(e)} className="p-6 overflow-y-auto space-y-4">
              {formError && (
                <div className="p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-700">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Project Title</label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="e.g., Solar Drinking Water Station Ward 9"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">District</label>
                  <select
                    required
                    value={form.districtId}
                    onChange={(e) => setForm({ ...form, districtId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {districts.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {d.name} ({d.state})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Location / Ward</label>
                  <input
                    required
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Implementing Agency</label>
                  <input
                    required
                    value={form.implementingAgency}
                    onChange={(e) => setForm({ ...form, implementingAgency: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estimated Cost (₹ Lakhs)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={form.estimatedCost}
                    onChange={(e) => setForm({ ...form, estimatedCost: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Sanctioned Amount (₹ Lakhs)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={form.sanctionedAmount}
                    onChange={(e) => setForm({ ...form, sanctionedAmount: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Target End Date</label>
                  <input
                    type="date"
                    required
                    value={form.targetEndDate}
                    onChange={(e) => setForm({ ...form, targetEndDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Scope Description</label>
                  <textarea
                    required
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md"
                >
                  {submitting ? 'Saving & Scanning...' : 'Register & Evaluate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
