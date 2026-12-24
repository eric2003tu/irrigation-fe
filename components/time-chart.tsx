'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid, ComposedChart, Line, ReferenceLine, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { day, num, time } from '@/lib/format';
import { thin, timeTicks, type Point } from '@/lib/series';
import { Key } from './ui';

/** More points than this are thinned to one real reading per slot (a day at one reading per second is 86,400). */
const MAX_DRAWN = 3000;

/** Axis labels */
export const TICK = { fill: 'var(--muted)', fontSize: 12 };

export type Threshold = { y: number; label: string };

type Props = {
  data: Point[];
  name: string;
  color: string;
  unit: string;
  digits?: number;
  from: number;
  to: number;
  domain?: [number | 'auto', number | 'auto'];
  /** Values on the y-axis; without them the chart picks whole numbers */
  yTicks?: number[];
  thresholds?: Threshold[];
  dots?: { points: Point[]; name: string; color: string };
  events?: number[];
  height?: number;
  syncId?: string;
};

/** The width of an element, so charts can be drawn at their real size. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** One measure over time: a thin line with gaps where data is missing, and limits as dashed lines. */
export function TimeChart({ data, name, color, unit, digits = 1, from, to, domain = ['auto', 'auto'], yTicks, thresholds = [], dots, events = [], height = 220, syncId }: Props) {
  const [ref, width] = useWidth();
  const drawn = useMemo(() => thin(data, MAX_DRAWN), [data]);
  const { ticks, daily } = timeTicks(from, to, Math.max(2, Math.floor(width / 95)));
  return (
    <div ref={ref} style={{ height }} className="w-full">
      {width > 0 && (
        <ComposedChart width={width} height={height} data={drawn} syncId={syncId} syncMethod="value" margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="t" type="number" domain={[from, to]} ticks={ticks} tickFormatter={(t) => (daily ? day(t) : time(t))} tick={TICK} axisLine={{ stroke: 'var(--axis)' }} tickLine={false} allowDataOverflow />
          <YAxis domain={domain} ticks={yTicks} width={44} tick={TICK} tickLine={false} axisLine={false}
            tickFormatter={(v) => (yTicks ? String(+Number(v).toFixed(2)) : num(v))} allowDecimals={!!yTicks} />
          {events.map((t) => (
            <ReferenceLine key={t} x={t} stroke={color} strokeOpacity={0.4} ifOverflow="hidden" />
          ))}
          {thresholds.map((th) => (
            <ReferenceLine key={th.label} y={th.y} stroke="var(--muted)" strokeDasharray="6 4" strokeWidth={1.5}
              label={{ value: th.label, position: 'insideBottomRight', fill: 'var(--muted)', fontSize: 12 }} />
          ))}
          <Tooltip
            cursor={{ stroke: 'var(--axis)', strokeWidth: 1 }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as Point | undefined;
              if (!active || !row) return null;
              return (
                <div className="rounded-xl border border-line bg-panel px-3 py-2 text-sm shadow-lg">
                  <p className="text-muted">{daily && `${day(row.t)}, `}{time(row.t, true)}</p>
                  {payload!.map((p) => (
                    <p key={String(p.name)} className="flex items-center gap-2">
                      <Key color={p.name === dots?.name ? dots!.color : color} dot={p.name === dots?.name} />
                      <strong className="tnum">{p.value == null ? 'no data' : `${num(Number(p.value), digits)} ${unit}`}</strong>
                      <span className="text-muted">{p.name}</span>
                    </p>
                  ))}
                  {row.raw != null && <p className="text-muted tnum">Raw number {row.raw}</p>}
                  {row.fault && <p className="text-serious-ink">Sensor fault</p>}
                </div>
              );
            }}
          />
          {/* below the line, so the measurement stays visible */}
          {dots && (
            <Scatter data={dots.points} dataKey="v" name={dots.name} fill={dots.color} isAnimationActive={false}
              shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={dots.points.length > 60 ? 2.5 : 4} fill={dots.color} />} />
          )}
          <Line dataKey="v" name={name} stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} strokeLinecap="round" strokeLinejoin="round"
            activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--panel)', fill: color }} />
        </ComposedChart>
      )}
    </div>
  );
}

/** A small line without axes, for the tiles. */
export function Sparkline({ data, color }: { data: Point[]; color: string }) {
  const known = data.filter((p): p is { t: number; v: number } => p.v != null);
  if (known.length < 2) return <div className="h-10" />;
  const t0 = data[0].t, t1 = data[data.length - 1].t;
  const lo = Math.min(...known.map((p) => p.v)), hi = Math.max(...known.map((p) => p.v));
  let d = '', drawing = false;
  for (const p of data) {
    if (p.v == null) {
      drawing = false;
      continue;
    }
    const x = ((p.t - t0) / (t1 - t0 || 1)) * 100, y = 37 - ((p.v - lo) / (hi - lo || 1)) * 34;
    d += drawing ? `L${x.toFixed(2)} ${y.toFixed(2)}` : `M${x.toFixed(2)} ${y.toFixed(2)}h0`; // h0: a single reading is a dot
    drawing = true;
  }
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-10 w-full" aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
