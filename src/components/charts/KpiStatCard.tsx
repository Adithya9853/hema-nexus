import type React from 'react';
import { HemaCard } from '../ui/HemaPrimitives.tsx';

export type KpiTone = 'brand' | 'teal' | 'amber' | 'rose' | 'neutral';

interface KpiStatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: KpiTone;
}

const TONE_MAP: Record<
  KpiTone,
  { iconBg: string; iconText: string; valueText: string }
> = {
  brand: {
    iconBg: 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-500/30',
    iconText: 'text-[#005EB8] dark:text-sky-300',
    valueText: 'text-[#005EB8] dark:text-sky-300',
  },
  teal: {
    iconBg: 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-500/30',
    iconText: 'text-teal-700 dark:text-teal-300',
    valueText: 'text-teal-700 dark:text-teal-300',
  },
  amber: {
    iconBg: 'bg-amber-50 dark:bg-amber-950/45 border-amber-200 dark:border-amber-500/30',
    iconText: 'text-amber-700 dark:text-amber-300',
    valueText: 'text-amber-700 dark:text-amber-300',
  },
  rose: {
    iconBg: 'bg-rose-50 dark:bg-rose-950/45 border-rose-200 dark:border-rose-500/30',
    iconText: 'text-rose-700 dark:text-rose-300',
    valueText: 'text-rose-700 dark:text-rose-300',
  },
  neutral: {
    iconBg: 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700',
    iconText: 'text-slate-700 dark:text-slate-300',
    valueText: 'text-slate-900 dark:text-slate-100',
  },
};

export function KpiStatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'neutral',
}: KpiStatCardProps) {
  const styles = TONE_MAP[tone];

  return (
    <HemaCard className="p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
          {label}
        </div>
        <div
          className={`mt-1.5 font-display text-2xl font-bold tabular-nums-mono tracking-tight ${styles.valueText}`}
        >
          {value}
        </div>
        {hint && (
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {hint}
          </div>
        )}
      </div>
      <div
        className={`h-9 w-9 rounded-lg border flex items-center justify-center shrink-0 ${styles.iconBg}`}
      >
        <Icon className={`w-4 h-4 ${styles.iconText}`} />
      </div>
    </HemaCard>
  );
}
