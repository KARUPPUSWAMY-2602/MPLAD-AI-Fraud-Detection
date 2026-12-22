import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts';
import { Play, AlertTriangle } from 'lucide-react';
import type { DuplicateMatch, ProjectDTO, UserProfileDTO } from '../shared/types.ts';
import { analyzeProjects } from '../lib/anomalyEngine.ts';
import { RiskLabel } from './RiskLabel.tsx';
import { authFetch } from '../lib/firebase.ts';

interface AiEngineViewProps {
  projects: ProjectDTO[];
  duplicates: DuplicateMatch[];
  profile: UserProfileDTO | null;
  onSelectProject: (p: ProjectDTO) => void;
  onRefresh: () => Promise<void>;
  onRequireSignIn: () => void;
}

export function AiEngineView({
  projects,
  duplicates,
  profile,
  onSelectProject,
  onRefresh,
  onRequireSignIn,
}: AiEngineViewProps) {
  const [threshold, setThreshold] = useState(50);
  const [numTrees, setNumTrees] = useState(64);
  const [running, setRunning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  // Live deterministic simulation using the real Isolation Forest engine in the browser
  const liveAnalysis = useMemo(() => {
    return analyzeProjects(
      projects.map((p) => ({
        id: p.id,
        projectCode: p.projectCode,
        title: p.title,
        category: p.category,
        districtId: p.districtId,
        districtName: p.districtName,
        estimatedCost: p.estimatedCost,
        sanctionedAmount: p.sanctionedAmount,
        releasedAmount: p.releasedAmount,
        actualExpenditure: p.actualExpenditure,
        plannedDurationDays: p.plannedDurationDays,
        actualDurationDays: p.actualDurationDays,
        status: p.status,
      })),
      { suspiciousThreshold: threshold, numTrees },
    );
  }, [projects, threshold, numTrees]);

  const scatterData = liveAnalysis.predictions.map((pred) => {
    const p = projects.find((item) => item.id === pred.projectId)!;
    return {
      projectId: p.id,
      code: p.projectCode,
      district: p.districtName,
      costVariancePct: pred.costVariancePct,
      riskScore: pred.riskScore,
      amount: p.sanctionedAmount,
      classification: pred.classification,
      riskCategory: pred.riskCategory,
    };
  });

  const suspiciousCount = liveAnalysis.predictions.filter(
    (p) => p.classification === 'Suspicious',
  ).length;
  const criticalCount = liveAnalysis.predictions.filter((p) => p.riskCategory === 'Critical').length;

  const canScan =
    profile &&
    ['SYSTEM_ADMIN', 'DISTRICT_AUTHORITY', 'MONITORING_OFFICER', 'AUDITOR'].includes(
      profile.roleCode,
    );

  const handlePersistScan = async () => {
    if (!profile) {
      onRequireSignIn();
      return;
    }
    setRunning(true);
    setScanMessage(null);
    try {
      const res = await authFetch('/api/ai/scan', {
        method: 'POST',
        body: JSON.stringify({ suspiciousThreshold: threshold, numTrees }),
      });
      const json = (await res.json()) as {
        summary?: { scannedCount: number; suspiciousCount: number; newAlertsCount: number };
        error?: string;
      };
      if (!res.ok) {
        setScanMessage(json.error ?? 'Failed to persist AI scan.');
      } else if (json.summary) {
        setScanMessage(
          `Saved scan results for ${json.summary.scannedCount} projects (${json.summary.suspiciousCount} suspicious, ${json.summary.newAlertsCount} new alerts generated).`,
        );
        await onRefresh();
      }
    } catch (err) {
      setScanMessage(err instanceof Error ? err.message : 'Scan request failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            AI Fraud & Anomaly Detection Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Isolation Forest ensemble combined with peer-category Z-scores, cost-overrun analysis, schedule delay ratios, and Jaccard duplicate matching.
          </p>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={() => void handlePersistScan()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Play className="w-4 h-4" aria-hidden="true" />
          <span>{running ? 'Running Scan...' : canScan ? 'Save Batch Scan' : 'Sign In to Save Scan'}</span>
        </button>
      </div>

      {scanMessage && (
        <div className="p-3.5 rounded-md bg-blue-50 border border-blue-200 text-sm text-blue-900" role="status">
          {scanMessage}
        </div>
      )}

      {/* Interactive Model Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
        <div>
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-2">
            <label htmlFor="threshold-slider">Suspicious Score Threshold</label>
            <span className="font-mono tabular-nums font-semibold text-blue-700">{threshold} / 100</span>
          </div>
          <input
            id="threshold-slider"
            type="range"
            min={25}
            max={85}
            step={5}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="w-full accent-blue-700"
          />
          <p className="mt-1 text-xs text-slate-500">
            Projects scoring at or above {threshold} are classified as Suspicious.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-2">
            <label htmlFor="trees-select">Isolation Forest Ensemble Size</label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">{numTrees} trees</span>
          </div>
          <select
            id="trees-select"
            value={numTrees}
            onChange={(e) => setNumTrees(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value={32}>32 iTrees (Fast preview)</option>
            <option value={64}>64 iTrees (Standard balanced)</option>
            <option value={128}>128 iTrees (High stability)</option>
          </select>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">Evaluated</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
              {liveAnalysis.predictions.length}
            </div>
          </div>
          <div className="p-3 rounded-md bg-red-50 border border-red-200">
            <div className="text-[11px] text-red-700">Suspicious</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-red-700">
              {suspiciousCount}
            </div>
          </div>
          <div className="p-3 rounded-md bg-amber-50 border border-amber-200">
            <div className="text-[11px] text-amber-800">Critical</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-amber-800">
              {criticalCount}
            </div>
          </div>
        </div>
      </div>

      {/* Scatter Plot + Duplicate Detector */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Anomaly Landscape: Cost Variance vs Risk Score
            </h2>
            <p className="text-xs text-slate-500">
              Bubble size reflects sanctioned budget; dashed line shows active suspicious classification threshold ({threshold}).
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 14, right: 28, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  dataKey="costVariancePct"
                  name="Cost Variance"
                  unit="%"
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <YAxis
                  type="number"
                  dataKey="riskScore"
                  name="Risk Score"
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <ZAxis type="number" dataKey="amount" range={[60, 420]} name="Sanctioned (₹L)" />
                <ReferenceLine y={threshold} stroke="#dc2626" strokeDasharray="4 4" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ payload }) => {
                    const row = payload?.[0]?.payload as (typeof scatterData)[number] | undefined;
                    if (!row) return null;
                    return (
                      <div className="bg-[#0b1628] text-white text-xs p-2.5 rounded-md space-y-1">
                        <div className="font-mono font-semibold">{row.code}</div>
                        <div className="text-slate-300">{row.district}</div>
                        <div>Risk Score: {row.riskScore}/100 ({row.riskCategory})</div>
                        <div>Cost Variance: {row.costVariancePct >= 0 ? '+' : ''}{row.costVariancePct}%</div>
                      </div>
                    );
                  }}
                />
                <Scatter
                  data={scatterData}
                  onClick={(point: unknown) => {
                    const pObj = point as { projectId?: number };
                    const found = projects.find((p) => p.id === pObj?.projectId);
                    if (found) onSelectProject(found);
                  }}
                >
                  {scatterData.map((entry) => (
                    <Cell
                      key={entry.code}
                      fill={entry.classification === 'Suspicious' ? '#dc2626' : '#1d4ed8'}
                      fillOpacity={0.82}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-slate-900">Duplicate Work Detector</h2>
            <p className="text-xs text-slate-500">Normalized token Jaccard + bigram matching within same district</p>
          </div>
          {duplicates.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-8">
              No duplicate project candidates detected.
            </div>
          ) : (
            <div className="space-y-3">
              {duplicates.map((d, idx) => (
                <div key={idx} className="p-3.5 rounded-md border border-amber-200 bg-amber-50/70 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-900">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      {Math.round(d.similarity * 100)}% overlap
                    </span>
                    <span className="font-mono">{d.districtName}</span>
                  </div>
                  <div className="text-xs text-slate-800">
                    <span className="font-mono font-semibold">{d.projectACode}</span>: {d.projectATitle}
                  </div>
                  <div className="text-xs text-slate-800">
                    <span className="font-mono font-semibold">{d.projectBCode}</span>: {d.projectBTitle}
                  </div>
                  <p className="text-[11px] text-amber-800">{d.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Ranked Predictions Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Live Anomaly Evaluation Ranking</h2>
          <p className="text-xs text-slate-500">Sorted descending by computed ensemble risk score</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Project</th>
                <th className="py-2.5 px-4 text-right">IF Score</th>
                <th className="py-2.5 px-4 text-right">Max Z</th>
                <th className="py-2.5 px-4 text-right">Variance</th>
                <th className="py-2.5 px-4 text-right">Delay</th>
                <th className="py-2.5 px-4">Classification</th>
                <th className="py-2.5 px-4">Primary Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...liveAnalysis.predictions]
                .sort((a, b) => b.riskScore - a.riskScore)
                .map((pred) => {
                  const p = projects.find((item) => item.id === pred.projectId)!;
                  return (
                    <tr
                      key={pred.projectId}
                      onClick={() => onSelectProject(p)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900">{p.projectCode}</div>
                        <div className="text-xs text-slate-500">{p.districtName}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-800">
                        {pred.isolationForestScore.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-800">
                        {pred.zScoreMax.toFixed(2)}σ
                      </td>
                      <td className={`py-3 px-4 text-right font-mono tabular-nums text-xs ${pred.costVariancePct > 20 ? 'text-red-700 font-semibold' : 'text-slate-800'}`}>
                        {pred.costVariancePct >= 0 ? '+' : ''}{pred.costVariancePct.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-800">
                        {pred.delayRatio.toFixed(2)}×
                      </td>
                      <td className="py-3 px-4">
                        <RiskLabel category={pred.riskCategory} score={pred.riskScore} />
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-[300px] truncate">
                        {pred.reasons[0]}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
