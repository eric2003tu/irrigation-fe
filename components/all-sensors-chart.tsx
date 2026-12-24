'use client';
import { ZoomOut } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CartesianGrid, ComposedChart, Line, ReferenceArea, Tooltip, XAxis, YAxis } from 'recharts';
import type { SeriesPoint } from '@/lib/api';
import { day, duration, num, time } from '@/lib/format';
import { useWindow } from '@/lib/hooks';
import { SENSOR, SENSOR_KEYS, type SensorKey } from '@/lib/sensors';
import { niceScale, timeTicks } from '@/lib/series';
import { TICK, useWidth } from './time-chart';
import { Button, Card, Key, Segmented, cx } from './ui';

/** At most this many readings are drawn; zooming in shows every reading again. */
const MAX_POINTS = 720;

type Scale = [number, number];
/** units: real values, lux on its own axis on the right · fit, full: every line on its own range, 0 to 100 % */
type Mode = 'units' | 'fit' | 'full';
type Axis = { domain: Scale; ticks: number[] };

const clean = (v: number) => String(+v.toFixed(2));
/** 1, 2 or 5 times a power of ten, at least v. */
function niceCeil(v: number) {
  if (v <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 5, 10].map((m) => m * p).find((x) => x >= v)!;
}

/** The range one line is drawn on: its bottom is 0 on the axis, its top 100. */
export function scaleOf(k: SensorKey, values: number[], mode: Mode): Scale {
  const { full, minSpan } = SENSOR[k];
  let lo = Infinity, hi = -Infinity;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (mode !== 'fit' || !values.length) return [full[0], full[1] ?? Math.max(niceCeil(hi), minSpan)];
  // Fit to the data: small changes become visible, but never smaller than minSpan, so noise stays small
  if (hi - lo < minSpan) { const mid = (lo + hi) / 2; lo = mid - minSpan / 2; hi = mid + minSpan / 2; }
  const pad = (hi - lo) * 0.08;
  const step = 10 ** Math.floor(Math.log10((hi - lo + 2 * pad) / 5));
  lo = Math.floor((lo - pad) / step) * step;
  hi = Math.ceil((hi + pad) / step) * step;
  return [Math.max(lo, full[0]), full[1] == null ? hi : Math.min(hi, full[1])];
}

/** 1, 2, 2.5 or 5 times a power of ten, at least v. */
function niceStep(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= v)!;
}

/**
 * The two axes of the real units: percentages and °C on the left, lux on the right. The right axis has as many
 * steps as the left one, so both meet the same grid lines.
 */
function unitAxes(rows: SeriesPoint[], shown: SensorKey[]): { left: Axis; right: Axis } {
  let lo = Infinity, hi = -Infinity, lux = 0;
  for (const r of rows) {
    for (const k of shown) {
      const v = r[k];
      if (v == null) continue;
      if (k === 'lightLux') lux = Math.max(lux, v);
      else { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
  }
  if (lo > hi) { lo = 0; hi = 100; }
  const floor = lo >= 0 ? 0 : -Infinity; // no negative axis for values that never are
  if (hi - lo < 5) { const mid = (lo + hi) / 2; lo = Math.max(floor, mid - 2.5); hi = lo + 5; } // noise stays small
  const ceil = hi <= 100 ? 100 : Infinity; // percentages end at 100, and °C stays below it
  const pad = (hi - lo) * 0.08;
  const left = niceScale(Math.max(floor, lo - pad), Math.min(ceil, hi + pad), 5);
  const steps = left.ticks.length - 1;
  const step = niceStep(Math.max(lux, 10) / steps);
  const ticks = Array.from({ length: steps + 1 }, (_, i) => +(i * step).toFixed(6));
  return { left, right: { domain: [0, ticks[steps]], ticks } };
}

/** One real reading per time slot (the newest, as the API does), and a break where nothing arrived. */
export function pick(rows: SeriesPoint[], w0: number, w1: number, gapMs: number, max = MAX_POINTS) {
  const slot = (w1 - w0) / max;
  const out: { t: number; row: SeriesPoint | null }[] = [];
  let lastSlot = -1;
  for (const row of rows) {
    const t = new Date(row.ts).getTime();
    if (t < w0 || t > w1) continue;
    const s = Math.floor((t - w0) / slot);
    const prev = out.at(-1);
    if (prev && s === lastSlot) { out[out.length - 1] = { t, row }; continue; }
    if (prev?.row && t - prev.t > Math.max(gapMs, 2.5 * slot)) out.push({ t: prev.t + 1, row: null });
    out.push({ t, row });
    lastSlot = s;
  }
  return out;
}

type Props = {
  rows: SeriesPoint[];
  from: number;
  to: number;
  /** Time without data after which a line breaks */
  gapMs: number;
  /** false: no backend, the rows are zeros */
  live: boolean;
  /** 0: rows hold every reading. Else one real reading per step of this many seconds, so zooming loads the part */
  stepSec: number;
  ids: Record<SensorKey, string | undefined>;
  height?: number;
};

/**
 * Every sensor on one time axis. Values of one reading share one time, so a vertical line through the chart
 * meets the five values of the same moment. Real units: % and °C on the left axis, lux on a second axis on the
 * right, because light reaches tens of thousands. Or each line on its own range, 0 to 100 %: the legend says
 * which values the bottom and the top of each line are.
 */
export function AllSensorsChart({ rows, from, to, gapMs, live, stepSec, ids, height = 380 }: Props) {
  const [ref, width] = useWidth();
  const [hidden, setHidden] = useState<SensorKey[]>([]);
  const [mode, setMode] = useState<Mode>('units');
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);

  const [w0, w1] = zoom ?? [from, to];
  const loaded = useWindow(live && stepSec ? zoom : null);
  const source = loaded?.rows ?? rows;
  const step = loaded ? loaded.stepSec : stepSec;
  const shown = SENSOR_KEYS.filter((k) => !hidden.includes(k));
  const units = mode === 'units';
  const scaleMode: Mode = live || units ? mode : 'full'; // zeros sit on the bottom line, like everywhere else

  const { data, scales, axes, count, slot } = useMemo(() => {
    const inView = source.filter((r) => { const t = new Date(r.ts).getTime(); return t >= w0 && t <= w1; });
    const scales = Object.fromEntries(SENSOR_KEYS.map((k) => [
      k, scaleOf(k, inView.map((r) => r[k]).filter((v): v is number => v != null), scaleMode),
    ])) as Record<SensorKey, Scale>;
    const axes = unitAxes(inView, shown);
    const data = pick(source, w0, w1, gapMs).map(({ t, row }) => ({
      t,
      row,
      ...Object.fromEntries(SENSOR_KEYS.map((k) => {
        const v = row?.[k];
        const [lo, hi] = scales[k];
        return [k, v == null ? null : units ? v : ((v - lo) / (hi - lo || 1)) * 100];
      })),
    }));
    const real = inView.filter((r) => SENSOR_KEYS.some((k) => r[k] != null)).length;
    return { data, scales, axes, count: real, slot: (w1 - w0) / MAX_POINTS };
    // shown is new at every render: its content is the key
  }, [source, w0, w1, gapMs, scaleMode, units, shown.join()]);
  const right = units && shown.includes('lightLux');
  const left = !units || shown.some((k) => k !== 'lightLux');

  const { ticks, daily } = timeTicks(w0, w1, Math.max(2, Math.floor(width / 100)));
  const drawn = data.filter((d) => d.row).length;
  const finish = () => {
    if (drag && Math.abs(drag.b - drag.a) > 1000) setZoom([Math.min(drag.a, drag.b), Math.max(drag.a, drag.b)]);
    setDrag(null);
  };
  const toggle = (k: SensorKey) => setHidden(hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k]);

  return (
    <Card
      title="All sensors on one graph"
      action={(
        <div className="flex flex-wrap items-center gap-2">
          {zoom && <Button onClick={() => setZoom(null)} className="!min-h-10"><ZoomOut className="size-4" aria-hidden />Show the whole period</Button>}
          <Segmented label="Y-axis" value={mode} onChange={setMode} options={[{ id: 'units', label: 'Real units' }, { id: 'fit', label: 'Fitted' }, { id: 'full', label: 'Full range' }]} />
        </div>
      )}
    >
      {/* Legend and filter: one button per sensor, with the range its line is drawn on */}
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Sensors on the graph">
        {SENSOR_KEYS.map((k) => {
          const { label, unit, color } = SENSOR[k];
          const on = !hidden.includes(k);
          const [lo, hi] = scales[k];
          return (
            <button
              key={k}
              aria-pressed={on}
              onClick={() => toggle(k)}
              title={on ? `Hide ${label}` : `Show ${label}`}
              className={cx('flex min-h-10 items-center gap-2 rounded-xl border px-3 text-left text-sm transition-colors', on ? 'border-line bg-panel' : 'border-dashed border-line bg-panel-2 opacity-60')}
            >
              <Key color={on ? color : 'var(--axis)'} />
              <span>
                <span className={cx('font-semibold', !on && 'line-through')}>{label}</span>
                {ids[k] && <span className="text-muted"> · {ids[k]}</span>}
                <span className="block text-[13px] text-muted tnum">
                  {units ? `${unit}, ${k === 'lightLux' ? 'right' : 'left'} axis` : `${clean(lo)} to ${clean(hi)} ${unit}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* What the axes count; always there, so the graph keeps its place */}
      <p className="flex justify-between text-[13px] text-muted" aria-hidden>
        <span>{units ? (left ? '% and °C' : '') : '% of each range'}</span>
        <span>{right ? 'lux' : ''}</span>
      </p>
      <div ref={ref} style={{ height }} className="w-full touch-pan-y select-none">
        {width > 0 && (
          <ComposedChart
            width={width} height={height} data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
            onMouseDown={(e) => e?.activeLabel != null && setDrag({ a: Number(e.activeLabel), b: Number(e.activeLabel) })}
            onMouseMove={(e) => drag && e?.activeLabel != null && setDrag({ ...drag, b: Number(e.activeLabel) })}
            onMouseUp={finish}
            onMouseLeave={() => setDrag(null)}
          >
            <CartesianGrid vertical={false} stroke="var(--grid)" yAxisId={left ? 'left' : 'right'} />
            <XAxis dataKey="t" type="number" domain={[w0, w1]} ticks={ticks} tickFormatter={(t) => (daily ? day(t) : time(t))} tick={TICK} axisLine={{ stroke: 'var(--axis)' }} tickLine={false} allowDataOverflow />
            {units ? (
              <>
                <YAxis yAxisId="left" hide={!left} domain={axes.left.domain} ticks={axes.left.ticks} width={44} tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v) => clean(v)} allowDataOverflow />
                <YAxis yAxisId="right" orientation="right" hide={!right} domain={axes.right.domain} ticks={axes.right.ticks} width={52} tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v) => clean(v)} allowDataOverflow />
              </>
            ) : (
              <YAxis yAxisId="left" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} width={44} tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} allowDataOverflow />
            )}
            <Tooltip
              cursor={{ stroke: 'var(--axis)', strokeWidth: 1 }}
              isAnimationActive={false}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as { t: number; row: SeriesPoint | null } | undefined;
                if (!active || !point?.row || drag) return null;
                const row = point.row;
                return (
                  <div className="rounded-xl border border-line bg-panel px-3 py-2 text-sm shadow-lg">
                    <p className="text-muted">{day(row.ts)}, {time(row.ts, true)} · one reading, one time</p>
                    <table className="mt-1 tnum">
                      <tbody>
                        {shown.map((k) => (
                          <tr key={k}>
                            <td className="pr-2"><Key color={SENSOR[k].color} /></td>
                            <td className="pr-3">{SENSOR[k].label}</td>
                            <td className="pr-3 text-right font-semibold">{row[k] == null ? 'no value' : `${num(row[k], SENSOR[k].digits)} ${SENSOR[k].unit}`}</td>
                            <td className="text-right text-muted">{row[SENSOR[k].raw] != null && `raw ${row[SENSOR[k].raw]}`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }}
            />
            {shown.map((k) => (
              <Line key={k} yAxisId={units && k === 'lightLux' ? 'right' : 'left'} dataKey={k} name={SENSOR[k].label} stroke={SENSOR[k].color} strokeWidth={2} dot={false} isAnimationActive={false}
                strokeLinecap="round" strokeLinejoin="round" activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--panel)', fill: SENSOR[k].color }} />
            ))}
            {drag && drag.a !== drag.b && <ReferenceArea yAxisId={left ? 'left' : 'right'} x1={Math.min(drag.a, drag.b)} x2={Math.max(drag.a, drag.b)} fill="var(--action)" fillOpacity={0.12} stroke="var(--action)" strokeOpacity={0.4} />}
          </ComposedChart>
        )}
      </div>

      <p className="mt-3 text-[15px] text-muted">
        {units
          ? 'Every value in its own unit: soil, air humidity and tank in %, temperature in °C on the left axis; light in lux on the right axis, because it reaches tens of thousands.'
          : 'Each line is drawn on its own range, shown under its name: the bottom of the graph (0 %) is the low end and the top (100 %) the high end.'}{' '}
        Point at the graph for the exact values and raw numbers of that moment, and drag across it to zoom in.
      </p>
      {/* Its own line, as high with or without data, so the page does not move when the backend goes away */}
      <p className="mt-1 min-h-[4.5em] text-[15px] text-muted sm:min-h-[1.5em]">
        {!live ? 'No data from the backend, so every value shows 0.'
          : step ? `One real reading every ${duration(step)} is drawn, never an average. Zoom in to see each reading.`
          : drawn >= count ? `All ${count} ${count === 1 ? 'reading' : 'readings'} of this view are drawn.`
          : `${count} readings in this view; one real reading every ${duration(Math.max(1, Math.round(slot / 1000)))} is drawn, never an average. Zoom in to see each one.`}
      </p>
    </Card>
  );
}
