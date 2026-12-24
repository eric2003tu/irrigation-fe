'use client';
import { Minus, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { memo, type ReactNode } from 'react';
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
  /** The last minutes. Adds the trend line and the change from its first to its last value. */
  points?: Point[];
  digits?: number;
  footer?: ReactNode;
};

/** Change from the first to the last value of the line, and the time between them; null with nothing to compare. */
function trend(points: Point[]) {
  const known = points.filter((p): p is { t: number; v: number } => p.v != null);
  const first = known[0], last = known.at(-1);
  if (!first || !last || last !== points.at(-1) || last.t - first.t < 20_000) return null; // no value now, or too short
  return { change: last.v - first.v, sec: (last.t - first.t) / 1000 };
}

const span = (sec: number) => (sec < 90 ? `${Math.round(sec)} s` : `${Math.round(sec / 60)} min`);

/** One number from the field, always the same size with or without data. Draws again only when its values change. */
export const StatCard = memo(function StatCard({ icon: Icon, color, label, value, unit, status, points, digits = 0, footer }: Props) {
  const t = points ? trend(points) : null;
  const change = t?.change ?? null;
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
            {change == null ? 'No trend yet' : `${flat ? 'Steady' : `${change > 0 ? '+' : '−'}${num(Math.abs(change), digits)} ${unit}`} in ${span(t!.sec)}`}
          </p>
        </>
      )}
      {footer && <p className="mt-auto pt-2 text-[13px] text-muted">{footer}</p>}
    </section>
  );
});
