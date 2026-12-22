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
import type { DistrictDTO } from '../shared/types.ts';
import { formatLakhs } from '../lib/formatters.ts';
import { RiskLabel } from './RiskLabel.tsx';
import { categorizeRisk } from '../lib/anomalyEngine.ts';

interface DistrictsViewProps {
  districts: DistrictDTO[];
}

export function DistrictsView({ districts }: DistrictsViewProps) {
  const [stateFilter, setStateFilter] = useState('All');
  const states = ['All', ...new Set(districts.map((d) => d.state))].sort();
  const visible = stateFilter === 'All' ? districts : districts.filter((d) => d.state === stateFilter);

  const chartData = visible.map((d) => ({
    name: d.name.split(' ')[0],
    sanctioned: d.sanctionedTotal,
    released: d.releasedTotal,
    expenditure: d.expenditureTotal,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            District Performance Monitoring
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Compare sanction totals, release utilization, delayed schedules, and average fraud risk across districts.
          </p>
        </div>
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          aria-label="Filter districts by state"
          className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
        >
          {states.map((st) => (
            <option key={st} value={st}>{st === 'All' ? 'All States' : st}</option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-base font-semibold text-slate-900 mb-1">
          District Financial Comparison (INR Lakhs)
        </h2>
        <p className="text-xs text-slate-500 mb-4">Sanctioned vs Released vs Actual Recorded Expenditure</p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(v: unknown) => formatLakhs(Number(v))}
                contentStyle={{
                  backgroundColor: '#0b1628',
                  border: 'none',
                  borderRadius: '6px',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="sanctioned" name="Sanctioned" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              <Bar dataKey="released" name="Released" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
              <Bar dataKey="expenditure" name="Expenditure" fill="#0f172a" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">District</th>
                <th className="py-3 px-4 text-right">Projects</th>
                <th className="py-3 px-4 text-right">Delayed</th>
                <th className="py-3 px-4 text-right">Flagged</th>
                <th className="py-3 px-4 text-right">Sanctioned</th>
                <th className="py-3 px-4 text-right">Expenditure</th>
                <th className="py-3 px-4">Avg Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{d.name}</div>
                    <div className="text-xs text-slate-500">{d.state} · <span className="font-mono">{d.code}</span></div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-900">
                    {d.projectCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-amber-700">
                    {d.delayedCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-red-700">
                    {d.flaggedCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-900 whitespace-nowrap">
                    {formatLakhs(d.sanctionedTotal)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-900 whitespace-nowrap">
                    {formatLakhs(d.expenditureTotal)}
                  </td>
                  <td className="py-3 px-4">
                    <RiskLabel category={categorizeRisk(d.avgRiskScore)} score={d.avgRiskScore} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
