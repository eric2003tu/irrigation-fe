'use client';
import { useId, useState, type PointerEvent } from 'react';
import type { CalChart } from '@/lib/conversion';
import { niceTicks } from '@/lib/series';
import { useWidth } from './time-chart';

const H = 220;
const M = { l: 46, r: 14, t: 26, b: 40 };
const FONT = 12;

const powersOfTen = (lo: number, hi: number) => {
  const out: number[] = [];
  for (let e = Math.ceil(Math.log10(lo)); e <= Math.floor(Math.log10(hi)); e++) out.push(10 ** e);
  return out;
};
const short = (v: number) => (v >= 1000 ? `${v / 1000}k` : String(+v.toFixed(2)));
const textWidth = (s: string) => s.length * FONT * 0.56 + 4;

type Box = { x: number; y: number; w: number; h: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Does the line from (x1, y1) to (x2, y2) cross the box, with 2 px room? (Liang-Barsky) */
function hits([x1, y1, x2, y2]: [number, number, number, number], b: Box) {
  const dx = x2 - x1, dy = y2 - y1;
  let t0 = 0, t1 = 1;
  const edges: [number, number][] = [[-dx, x1 - (b.x - 2)], [dx, b.x + b.w + 2 - x1], [-dy, y1 - (b.y - 2)], [dy, b.y + b.h + 2 - y1]];
  for (const [p, q] of edges) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}

type Props = {
  chart: CalChart;
  color: string;
  unit: string;
  /** Name of the value axis, e.g. "Soil moisture" */
  yTitle: string;
  digits: number;
  /** The newest reading on the line */
  now: { x: number; y: number } | null;
};

/**
 * How every raw number becomes a value: the line the ESP32 uses, the reference points it was calibrated
 * with, and the newest reading on it. Pointing at the chart gives the value of any raw number.
 */
export function CalibrationChart({ chart, color, unit, yTitle, digits, now }: Props) {
  const [ref, width] = useWidth();
  const clip = useId();
  const [hover, setHover] = useState<number | null>(null);
  const { x: [x0, x1], y: [y0, y1], log, f } = chart;
  const iw = Math.max(1, width - M.l - M.r), ih = H - M.t - M.b;
  const ty = (v: number) => (log ? Math.log10(v) : v);
  const px = (x: number) => M.l + ((x - x0) / (x1 - x0)) * iw;
  const py = (v: number) => M.t + (1 - (ty(v) - ty(y0)) / (ty(y1) - ty(y0))) * ih;
  const ok = (v: number | null): v is number => v != null && Number.isFinite(v) && (!log || v > 0);

  // The line, sampled finely, with its corners exactly
  const xs = [...Array.from({ length: 241 }, (_, i) => x0 + ((x1 - x0) * i) / 240), ...chart.breaks.filter((b) => b > x0 && b < x1)].sort((a, b) => a - b);
  const pts: [number, number][] = [];
  let d = '', drawing = false;
  for (const x of xs) {
    const v = f(x);
    if (!ok(v)) { drawing = false; continue; }
    const p: [number, number] = [px(x), py(v)];
    pts.push(p);
    d += `${drawing ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    drawing = true;
  }

  // Labels next to their point, where they cover no line, no point and no other label
  const segs: [number, number, number, number][] = [];
  for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]);
  if (chart.identity) segs.push([px(x0), py(x0), px(x1), py(x1)]);
  const bounds: Box = { x: M.l + 2, y: M.t - 4, w: iw - 4, h: ih + 2 };
  const taken: Box[] = [];
  const mark = (cx: number, cy: number) => taken.push({ x: cx - 7, y: cy - 7, w: 14, h: 14 });
  function place(cx: number, cy: number, text: string): Box {
    const w = textWidth(text), h = FONT + 4;
    const tries = [[9, -h - 3], [-9 - w, -h - 3], [9, 5], [-9 - w, 5], [-w / 2, -h - 9], [-w / 2, 9], [9, -h - 15], [-9 - w, -h - 15], [12, -h / 2], [-12 - w, -h / 2]];
    // The first free place; when none is free (a narrow chart), the one that covers least
    let best: { box: Box; cost: number } | null = null;
    for (const [dx, dy] of tries) {
      const y = cy + dy;
      if (y < bounds.y || y + h > bounds.y + bounds.h) continue;
      const x = Math.min(Math.max(cx + dx, bounds.x), bounds.x + bounds.w - w); // pushed back inside, sideways
      const box = { x, y, w, h };
      const cost = 10 * taken.filter((t) => overlaps(t, box)).length + segs.filter((sg) => hits(sg, box)).length;
      if (!cost) { taken.push(box); return box; }
      if (!best || cost < best.cost) best = { box, cost };
    }
    const box = best?.box ?? { x: cx + 9, y: cy - h - 3, w, h };
    taken.push(box);
    return box;
  }

  const xTicks = niceTicks(x0, x1, Math.max(2, Math.floor(iw / 70)));
  const yTicks = log ? powersOfTen(y0, y1) : niceTicks(y0, y1, 4);
  const fmtX = (x: number) => `${chart.xName} ${x.toFixed(chart.xStep < 1 ? 1 : 0)}${chart.xUnit ? ` ${chart.xUnit}` : ''}`;
  const fmtY = (v: number | null) => (ok(v) ? `${v.toFixed(digits)} ${unit}` : `-- ${unit}`);

  const nowIn = now && ok(now.y) && now.x >= x0 && now.x <= x1 ? now : null;
  const refs = chart.refs.filter((r) => r.x >= x0 && r.x <= x1 && ok(r.y) && r.y >= y0 && r.y <= y1);
  refs.forEach((r) => mark(px(r.x), py(r.y)));
  if (nowIn) mark(px(nowIn.x), py(nowIn.y));
  const refLabels = refs.map((r) => place(px(r.x), py(r.y), r.label));
  const nowLabel = nowIn && place(px(nowIn.x), py(nowIn.y), 'Now');

  const hoverY = hover == null ? null : f(hover);
  function onMove(e: PointerEvent<SVGSVGElement>) {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    if (x < M.l || x > M.l + iw) return setHover(null);
    setHover(Math.round((x0 + ((x - M.l) / iw) * (x1 - x0)) / chart.xStep) * chart.xStep);
  }

  const summary = `${yTitle} for every ${chart.xTitle.toLowerCase()}. ${refs.map((r) => `${r.label}: ${fmtX(r.x)} = ${fmtY(r.y)}`).join('. ')}`;
  return (
    <div>
      <div ref={ref} className="relative w-full" style={{ height: H }}>
        {width > 0 && (
          <svg width={width} height={H} role="img" aria-label={summary} onPointerMove={onMove} onPointerLeave={() => setHover(null)} className="touch-pan-y select-none">
            <defs>
              <clipPath id={clip}><rect x={M.l} y={M.t - 6} width={iw} height={ih + 12} /></clipPath>
            </defs>
            <text x={4} y={14} fontSize={FONT} fill="var(--muted)">{yTitle} ({unit})</text>
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={M.l} x2={M.l + iw} y1={py(v)} y2={py(v)} stroke="var(--grid)" />
                <text x={M.l - 8} y={py(v) + 4} textAnchor="end" fontSize={FONT} fill="var(--muted)" className="tnum">{short(v)}</text>
              </g>
            ))}
            <line x1={M.l} x2={M.l + iw} y1={M.t + ih} y2={M.t + ih} stroke="var(--axis)" />
            {xTicks.map((x) => (
              <text key={x} x={px(x)} y={M.t + ih + 17} textAnchor="middle" fontSize={FONT} fill="var(--muted)" className="tnum">{+x.toFixed(2)}</text>
            ))}
            <text x={M.l + iw} y={H - 4} textAnchor="end" fontSize={FONT} fill="var(--muted)">{chart.xTitle}</text>

            <g clipPath={`url(#${clip})`}>
              {chart.identity && (
                <line x1={px(x0)} y1={py(x0)} x2={px(x1)} y2={py(x1)} stroke="var(--axis)" strokeWidth={1.5} strokeDasharray="5 4" />
              )}
              <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {nowIn && (
                <g stroke="var(--muted)" strokeDasharray="3 3" strokeOpacity={0.7}>
                  <line x1={px(nowIn.x)} x2={px(nowIn.x)} y1={py(nowIn.y)} y2={M.t + ih} />
                  <line x1={M.l} x2={px(nowIn.x)} y1={py(nowIn.y)} y2={py(nowIn.y)} />
                </g>
              )}
            </g>

            {refs.map((r, i) => (
              <g key={r.label}>
                <circle cx={px(r.x)} cy={py(r.y)} r={5} fill="var(--panel)" stroke="var(--ink)" strokeWidth={2} />
                <text x={refLabels[i].x + 2} y={refLabels[i].y + FONT} fontSize={FONT} fontWeight={600} fill="var(--ink)" stroke="var(--panel)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">{r.label}</text>
              </g>
            ))}
            {nowIn && nowLabel && (
              <g>
                <circle cx={px(nowIn.x)} cy={py(nowIn.y)} r={6} fill={color} stroke="var(--panel)" strokeWidth={2} />
                <text x={nowLabel.x + 2} y={nowLabel.y + FONT} fontSize={FONT} fontWeight={600} fill="var(--ink)" stroke="var(--panel)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">Now</text>
              </g>
            )}

            {hover != null && (
              <g pointerEvents="none">
                <line x1={px(hover)} x2={px(hover)} y1={M.t} y2={M.t + ih} stroke="var(--axis)" />
                {ok(hoverY) && hoverY >= y0 && hoverY <= y1 && <circle cx={px(hover)} cy={py(hoverY)} r={4} fill={color} stroke="var(--panel)" strokeWidth={2} />}
              </g>
            )}
          </svg>
        )}
        {hover != null && (
          <div className="pointer-events-none absolute top-1 rounded-xl border border-line bg-panel px-3 py-2 text-sm shadow-lg tnum"
            style={px(hover) > width / 2 ? { right: width - px(hover) + 10 } : { left: px(hover) + 10 }}>
            <p className="text-muted">{fmtX(hover)}</p>
            <p className="font-semibold">{fmtY(hoverY)}</p>
          </div>
        )}
      </div>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted" aria-label="What the chart shows">
        <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 rounded-full" style={{ background: color }} aria-hidden />Conversion of the ESP32</li>
        {chart.identity && <li className="flex items-center gap-1.5"><span className="inline-block w-4 border-t-[1.5px] border-dashed" style={{ borderColor: 'var(--axis)' }} aria-hidden />Without the offset</li>}
        {refs.length > 0 && <li className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full border-2 border-ink" aria-hidden />Reference point</li>}
        {nowIn && <li className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full" style={{ background: color }} aria-hidden />Newest reading</li>}
      </ul>
    </div>
  );
}
