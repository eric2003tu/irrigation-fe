'use client';
import { Minus, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { num } from '@/lib/format';
import type { Point } from '@/lib/series';
import { Sparkline } from './time-chart';
import { StatusIcon, levelInk, type Level } from './ui';

type Props = {
  icon: LucideIcon;
  color: string;
  label: string;
  value: ReactNode;
  unit?: string;
  status?: { level: Level; text: string };
  /** Last 24 hours. Adds the trend line and the change over the last hour. */
  points?: Point[];
  digits?: number;
  footer?: ReactNode;
};

/** Change since one hour before the last point, or null when there is nothing to compare. */
function lastHour(points: Point[]) {
  const known = points.filter((p): p is { t: number; v: number } => p.v != null);
  const last = known.at(-1);
  if (!last || last !== points.at(-1)) return null; // no value right now
  const before = known.findLast((p) => p.t <= last.t - 3600_000);
  return before && last.t - before.t < 2 * 3600_000 ? last.v - before.v : null;
}

/** One number from the field, always the same size with or without data. */
export function StatCard({ icon: Icon, color, label, value, unit, status, points, digits = 0, footer }: Props) {
  const change = points ? lastHour(points) : null;
  const flat = change == null || Math.abs(change) < 0.5 * 10 ** -digits;
  const Trend = flat ? Minus : change > 0 ? TrendingUp : TrendingDown;
  return (
    <section className="flex flex-col rounded-2xl border border-line bg-panel p-4">
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${color} 16%, transparent)` }}>
          <Icon className="size-5" style={{ color }} aria-hidden />
        </span>
        <h2 className="text-[15px] font-medium leading-tight text-muted">{label}</h2>
      </div>
      <p className="mt-3 text-[26px] font-semibold leading-none sm:text-[30px]">
        {value}
        {unit && <span className="text-base font-medium text-muted"> {unit}</span>}
      </p>
      {status && (
        <p className={`mt-2 flex items-center gap-1.5 text-sm font-semibold ${levelInk(status.level)}`}>
          <StatusIcon level={status.level} className="!size-4" />
          {status.text}
        </p>
      )}
      {points && (
        <>
          <div className="mt-2"><Sparkline data={points} color={color} /></div>
          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted tnum">
            <Trend className="size-3.5" aria-hidden />
            {change == null ? 'No trend yet' : `${flat ? 'Steady' : `${change > 0 ? '+' : '−'}${num(Math.abs(change), digits)} ${unit}`} in 1 h`}
          </p>
        </>
      )}
      {footer && <p className="mt-auto pt-2 text-[13px] text-muted">{footer}</p>}
    </section>
  );
}
