import { useState } from 'react';
import { X, BrainCircuit, AlertTriangle } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { DuplicateMatch, ProjectDTO, UserProfileDTO } from '../shared/types.ts';
import { formatLakhs, formatShortDate } from '../lib/formatters.ts';
import { RiskLabel, StatusLabel } from './RiskLabel.tsx';
import { authFetch } from '../lib/firebase.ts';

interface ProjectDrawerProps {
  project: ProjectDTO | null;
  duplicates: DuplicateMatch[];
  profile: UserProfileDTO | null;
  onClose: () => void;
  onRequireSignIn: () => void;
  onNarrativeSaved: () => Promise<void>;
}

export function ProjectDrawer({
  project,
  duplicates,
  profile,
  onClose,
  onRequireSignIn,
  onNarrativeSaved,
}: ProjectDrawerProps) {
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [localNarrative, setLocalNarrative] = useState<string | null>(null);

  if (!project) return null;

  const pred = project.latestPrediction;
  const narrative = localNarrative ?? pred?.aiNarrative ?? null;
  const relatedDupes = duplicates.filter(
    (d) => d.projectAId === project.id || d.projectBId === project.id,
  );

  const handleGenerateBriefing = async () => {
    if (!profile) {
      onRequireSignIn();
      return;
    }
    setLoadingAi(true);
    setAiError(null);
    try {
      const res = await authFetch('/api/ai/explain', {
        method: 'POST',
        body: JSON.stringify({ projectId: project.id }),
      });
      const json = (await res.json()) as { narrative?: string; error?: string };
      if (!res.ok) {
        setAiError(json.error ?? 'Failed to generate AI audit briefing.');
      } else if (json.narrative) {
        setLocalNarrative(json.narrative);
        await onNarrativeSaved();
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoadingAi(false);
    }
  };

  const financialBars = [
    { label: 'Estimated', amount: project.estimatedCost },
    { label: 'Sanctioned', amount: project.sanctionedAmount },
    { label: 'Released', amount: project.releasedAmount },
    { label: 'Expenditure', amount: project.actualExpenditure },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-project-title"
    >
      <button
        type="button"
        aria-label="Close project detail drawer"
        className="flex-1 cursor-default"
        onClick={onClose}
      />
      <div className="w-full max-w-xl bg-white h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono text-slate-700">{project.projectCode}</span>
              <span aria-hidden="true">·</span>
              <span>{project.isDemo ? 'Demo record' : 'Verified entry'}</span>
            </div>
            <h2 id="drawer-project-title" className="mt-1 text-lg font-semibold text-slate-900 leading-snug">
              {project.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm border-b border-slate-200 pb-4">
            <StatusLabel status={project.status} />
            {pred && <RiskLabel category={pred.riskCategory} score={pred.riskScore} />}
            <span className="text-xs text-slate-600">
              {project.districtName}, {project.state}
            </span>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{project.description}</p>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs border-b border-slate-200 pb-5">
            <div>
              <dt className="text-slate-500">Constituency & MP</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{project.constituencyName}</dd>
              <dd className="text-slate-600">{project.mpName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Implementing Agency</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{project.implementingAgency}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Category & Location</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{project.category}</dd>
              <dd className="text-slate-600">{project.location}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Timeline</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                {project.actualDurationDays} / {project.plannedDurationDays} days
              </dd>
              <dd className="text-slate-600">
                {formatShortDate(project.startDate)} – {formatShortDate(project.targetEndDate)}
              </dd>
            </div>
          </dl>

          {/* Financial Comparison Chart */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Financial Comparison (INR Lakhs)
            </h3>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financialBars} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: unknown) => [formatLakhs(Number(val)), 'Amount']}
                    contentStyle={{
                      backgroundColor: '#0b1628',
                      border: 'none',
                      borderRadius: '6px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="amount" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Explainable AI Signals */}
          {pred && (
            <div className="space-y-4 border-t border-slate-200 pt-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Explainable Anomaly Assessment
                </h3>
                <span className="text-xs font-mono text-slate-500">{pred.modelVersion}</span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Isolation Forest</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900">
                    {pred.isolationForestScore.toFixed(2)}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Cost Variance</div>
                  <div
                    className={`mt-1 font-mono tabular-nums text-base font-semibold ${
                      pred.costVariancePct > 20 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {pred.costVariancePct >= 0 ? '+' : ''}
                    {pred.costVariancePct.toFixed(1)}%
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Max Z-Score</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900">
                    {pred.zScoreMax.toFixed(2)}σ
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">Identified Reasons</div>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {pred.reasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-slate-400 mt-0.5">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Feature Risk Contributions
                </div>
                <div className="space-y-2">
                  {pred.featureContributions.map((fc) => (
                    <div key={fc.feature} className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-slate-600 w-44 shrink-0">{fc.label}</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-700 rounded-full"
                          style={{ width: `${Math.min(100, (fc.impactScore / 28) * 100)}%` }}
                        />
                      </div>
                      <span className="font-mono tabular-nums text-slate-900 w-16 text-right">
                        {fc.rawValue}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {relatedDupes.length > 0 && (
                <div className="p-3.5 rounded-md bg-amber-50 border border-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Duplicate Work Match Detected</span>
                  </div>
                  {relatedDupes.map((d, idx) => (
                    <p key={idx} className="text-xs text-amber-800">
                      {d.projectACode} & {d.projectBCode} — {d.reason}
                    </p>
                  ))}
                </div>
              )}

              {/* Gemini Audit Briefing */}
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <BrainCircuit className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    <span>AI Auditor Briefing</span>
                  </span>
                  <button
                    type="button"
                    disabled={loadingAi}
                    onClick={() => void handleGenerateBriefing()}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md whitespace-nowrap"
                  >
                    {loadingAi ? 'Generating...' : narrative ? 'Refresh Briefing' : 'Generate Briefing'}
                  </button>
                </div>
                {aiError && <p className="text-xs text-red-700">{aiError}</p>}
                {narrative ? (
                  <p className="text-sm text-slate-700 leading-relaxed">{narrative}</p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Generate a concise executive audit summary and recommended field verification steps based on the anomaly scores above.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
