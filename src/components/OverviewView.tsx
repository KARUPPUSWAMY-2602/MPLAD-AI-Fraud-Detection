import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import type { DashboardPayload, ProjectDTO } from '../shared/types.ts';
import { formatLakhs } from '../lib/formatters.ts';
import { AnimatedCounter } from './AnimatedCounter.tsx';
import { RiskLabel, StatusLabel } from './RiskLabel.tsx';
import type { NavSection } from './Sidebar.tsx';

interface OverviewViewProps {
  data: DashboardPayload;
  onNavigate: (section: NavSection) => void;
  onSelectProject: (project: ProjectDTO) => void;
}

const RISK_COLORS: Record<string, string> = {
  Low: '#16a34a',
  Medium: '#d97706',
  High: '#ea580c',
  Critical: '#dc2626',
};

export function OverviewView({ data, onNavigate, onSelectProject }: OverviewViewProps) {
  const { overview, districts, alerts, projects } = data;

  const utilizationPct =
    overview.totalReleasedLakhs > 0
      ? Math.round((overview.totalExpenditureLakhs / overview.totalReleasedLakhs) * 100)
      : 0;

  const topDistrictData = [...districts]
    .sort((a, b) => b.avgRiskScore - a.avgRiskScore)
    .slice(0, 6)
    .map((d) => ({
      name: d.name.split(' ')[0],
      riskScore: d.avgRiskScore,
      flagged: d.flaggedCount,
    }));

  const topAlerts = alerts
    .filter((a) => a.status !== 'Resolved' && a.status !== 'Dismissed')
    .slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Executive Monitoring Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Consolidated fund utilization, project execution status, and AI-detected anomalies across {districts.length} districts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('ai-engine')}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open AI Fraud Engine</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total MPLAD Projects</div>
          <div className="mt-2 text-2xl sm:text-3xl font-semibold text-slate-900">
            <AnimatedCounter value={overview.totalProjects} />
          </div>
          <div className="mt-2 text-xs text-slate-600">
            {overview.completedProjects} completed · {overview.ongoingProjects} ongoing · {overview.delayedProjects} delayed
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total Sanctioned Allocation</div>
          <div className="mt-2 text-2xl sm:text-3xl font-semibold text-slate-900">
            <AnimatedCounter value={overview.totalAllocatedLakhs} formatter={formatLakhs} />
          </div>
          <div className="mt-2 text-xs text-slate-600">
            Released: <span className="font-mono tabular-nums text-slate-800">{formatLakhs(overview.totalReleasedLakhs)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Recorded Expenditure</div>
          <div className="mt-2 text-2xl sm:text-3xl font-semibold text-slate-900">
            <AnimatedCounter value={overview.totalExpenditureLakhs} formatter={formatLakhs} />
          </div>
          <div className="mt-2 text-xs text-slate-600">
            <span className={`font-mono tabular-nums font-medium ${utilizationPct > 100 ? 'text-red-700' : 'text-slate-800'}`}>
              {utilizationPct}%
            </span>{' '}
            of released funds utilized
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Flagged Works & Duplicates</div>
          <div className="mt-2 text-2xl sm:text-3xl font-semibold text-red-700">
            <AnimatedCounter value={overview.flaggedProjects} />
          </div>
          <div className="mt-2 text-xs text-slate-600">
            {overview.criticalAlertsCount} critical {overview.criticalAlertsCount === 1 ? 'alert' : 'alerts'} · Avg risk{' '}
            <span className="font-mono tabular-nums text-slate-800">{overview.avgRiskScore}/100</span>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Fund Release vs Expenditure Trend</h2>
              <p className="text-xs text-slate-500">Monthly disbursement and billing totals (INR Lakhs)</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-700" aria-hidden="true" />
                Released
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-800" aria-hidden="true" />
                Expenditure
              </span>
            </div>
          </div>
          <div className="h-64 w-full" data-testid="trend-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={overview.monthlyTrends} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1628',
                    border: 'none',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="released"
                  name="Released (₹L)"
                  stroke="#1d4ed8"
                  fill="#1d4ed8"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="expenditure"
                  name="Expenditure (₹L)"
                  stroke="#0f172a"
                  fill="#0f172a"
                  fillOpacity={0.08}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Risk Distribution</h2>
            <p className="text-xs text-slate-500">Projects grouped by Isolation Forest band</p>
          </div>
          <div className="h-64 w-full" data-testid="risk-dist-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.riskDistribution} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{
                    backgroundColor: '#0b1628',
                    border: 'none',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Projects" radius={[4, 4, 0, 0]}>
                  {overview.riskDistribution.map((entry) => (
                    <Cell key={entry.category} fill={RISK_COLORS[entry.category] ?? '#1d4ed8'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Priority Alerts Table + District Risk Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Active Anomaly Alerts</h2>
              <p className="text-xs text-slate-500">Click any record to inspect explainable AI breakdown</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              View all alerts
            </button>
          </div>
          {topAlerts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No active fraud alerts detected across current projects.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Project</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4">Risk</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topAlerts.map((alert) => {
                    const proj = projects.find((p) => p.id === alert.projectId);
                    return (
                      <tr
                        key={alert.id}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                        onClick={() => proj && onSelectProject(proj)}
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono text-xs font-medium text-slate-900">
                            {alert.projectCode}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[260px]">
                            {alert.districtName} · {alert.projectTitle}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                          {alert.alertType}
                        </td>
                        <td className="py-3 px-4">
                          <RiskLabel category={alert.severity} score={alert.riskScore ?? undefined} />
                        </td>
                        <td className="py-3 px-4">
                          <StatusLabel status={alert.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">District Risk Index</h2>
              <p className="text-xs text-slate-500">Average project score (0–100)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('districts')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              All
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topDistrictData}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={78} tick={{ fontSize: 12, fill: '#334155' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{
                    backgroundColor: '#0b1628',
                    border: 'none',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="riskScore" name="Avg Risk Score" radius={[0, 4, 4, 0]}>
                  {topDistrictData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={
                        entry.riskScore >= 55
                          ? '#dc2626'
                          : entry.riskScore >= 30
                            ? '#d97706'
                            : '#1d4ed8'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
