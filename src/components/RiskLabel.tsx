import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  ShieldAlert,
} from 'lucide-react';
import type { RiskCategory } from '../shared/types.ts';

export function RiskLabel({ category, score }: { category: RiskCategory; score?: number }) {
  const styles: Record<RiskCategory, { cls: string; Icon: typeof Info }> = {
    Critical: { cls: 'text-red-700', Icon: AlertOctagon },
    High: { cls: 'text-orange-700', Icon: ShieldAlert },
    Medium: { cls: 'text-amber-700', Icon: AlertTriangle },
    Low: { cls: 'text-emerald-700', Icon: CheckCircle2 },
  };
  const cfg = styles[category] ?? styles.Low;
  const Icon = cfg.Icon;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${cfg.cls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{category}</span>
      {typeof score === 'number' && (
        <span className="font-mono tabular-nums text-slate-600 font-medium">({score})</span>
      )}
    </span>
  );
}

export function StatusLabel({ status }: { status: string }) {
  if (status === 'Completed' || status === 'Resolved' || status === 'Cleared') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (status === 'Flagged' || status === 'Escalated') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (status === 'Delayed' || status === 'Open' || status === 'Under Review') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
      <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
