import type { SeriesPoint } from './api';
import type { SensorKey } from './sensors';

/** fault: the ESP32 sent this value together with "sensor fault". */
export type Point = { t: number; v: number | null; fault?: boolean };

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
  const v = rows.map((r) => r[key]).filter((x): x is number => x != null);
  if (!v.length) return { min: null, avg: null, max: null };
  return { min: Math.min(...v), max: Math.max(...v), avg: v.reduce((a, b) => a + b, 0) / v.length };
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

/** Axis ticks at round local times: hours for a day, days for longer. */
export function timeTicks(from: number, to: number, max: number) {
  const H = 3600_000, D = 24 * H;
  const steps = [H, 2 * H, 3 * H, 6 * H, 12 * H, D, 2 * D, 3 * D, 7 * D, 14 * D];
  const step = steps.find((s) => (to - from) / s <= max) ?? 14 * D;
  const tick = new Date(from);
  tick.setHours(0, 0, 0, 0);
  const ticks: number[] = [];
  while (tick.getTime() <= to) {
    if (tick.getTime() >= from) ticks.push(tick.getTime());
    if (step >= D) tick.setDate(tick.getDate() + step / D);
    else tick.setHours(tick.getHours() + step / H);
  }
  return { ticks, daily: step >= D };
}
