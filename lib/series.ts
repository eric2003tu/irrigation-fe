import type { SeriesPoint } from './api';
import type { SensorKey } from './sensors';

/** fault: the ESP32 sent this value together with "sensor fault". raw: the raw number it sent with the value. */
export type Point = { t: number; v: number | null; fault?: boolean; raw?: number | null };

/** One sensor of many readings. The line breaks where nothing arrived for longer than gapMs. */
export function toPoints(rows: SeriesPoint[], key: SensorKey, gapMs = Infinity): Point[] {
  const points: Point[] = [];
  for (const r of rows) {
    const t = new Date(r.ts).getTime();
    const last = points.at(-1);
    if (last && t - last.t > gapMs) points.push({ t: last.t + 1, v: null });
    points.push({ t, v: r[key], fault: key === 'soilPct' && r.sensorFault });
  }
  return points;
}

export function stats(rows: SeriesPoint[], key: SensorKey) {
  // A loop: a day at one reading per second is too many arguments for Math.min(...)
  let min = Infinity, max = -Infinity, sum = 0, n = 0;
  for (const r of rows) {
    const v = r[key];
    if (v == null) continue;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    n++;
  }
  return n ? { min, max, avg: sum / n } : { min: null, avg: null, max: null };
}

/** At most max points to draw: one real reading per time slot (the newest), and every break in the line. */
export function thin(points: Point[], max: number) {
  if (points.length <= max) return points;
  const t0 = points[0].t, slot = (points[points.length - 1].t - t0) / max || 1;
  const out: Point[] = [];
  let last = -1;
  for (const p of points) {
    const s = Math.floor((p.t - t0) / slot);
    if (p.v != null && s === last && out[out.length - 1]?.v != null) out[out.length - 1] = p;
    else out.push(p);
    last = p.v == null ? -1 : s;
  }
  return out;
}

/** Download rows as a CSV file that Excel opens. */
export function downloadCsv(name: string, rows: Record<string, string | number | null>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const cell = (v: string | number | null) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Axis ticks at round local times: minutes for a zoomed chart, hours for a day, days for longer. */
export function timeTicks(from: number, to: number, max: number) {
  const M = 60_000, H = 60 * M, D = 24 * H;
  const steps = [M, 2 * M, 5 * M, 10 * M, 15 * M, 30 * M, H, 2 * H, 3 * H, 6 * H, 12 * H, D, 2 * D, 3 * D, 7 * D, 14 * D];
  const step = steps.find((s) => (to - from) / s <= max) ?? 14 * D;
  const tick = new Date(from);
  if (step >= H) tick.setHours(0, 0, 0, 0);
  else tick.setMinutes(0, 0, 0);
  const ticks: number[] = [];
  while (tick.getTime() <= to) {
    if (tick.getTime() >= from) ticks.push(tick.getTime());
    if (step >= D) tick.setDate(tick.getDate() + step / D);
    else if (step >= H) tick.setHours(tick.getHours() + step / H);
    else tick.setMinutes(tick.getMinutes() + step / M);
  }
  return { ticks, daily: step >= D };
}

/** Round ticks: 1, 2, 2.5 or 5 times a power of ten, at most about max of them. */
export function niceTicks(lo: number, hi: number, max: number) {
  return niceScale(lo, hi, max, false).ticks;
}

/** A step of 1, 2, 2.5 or 5 times a power of ten. outward: the range grows to whole steps. */
export function niceScale(lo: number, hi: number, max = 5, outward = true) {
  const rough = (hi - lo || Math.abs(hi) || 1) / Math.max(1, max);
  const p = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= rough)!;
  const a = outward ? Math.floor(lo / step + 1e-9) * step : Math.ceil(lo / step - 1e-9) * step;
  const b = outward ? Math.ceil(hi / step - 1e-9) * step : hi;
  const ticks: number[] = [];
  for (let v = a; v <= b + step * 1e-9; v += step) ticks.push(+v.toFixed(9));
  return { domain: [ticks[0], outward ? ticks[ticks.length - 1] : hi] as [number, number], ticks };
}
