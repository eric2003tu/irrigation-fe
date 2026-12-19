'use client';
import type { Config } from '@/lib/api';
import { num } from '@/lib/format';
import { usePredictions, useRuns, type History } from '@/lib/hooks';
import { toPoints } from '@/lib/series';
import { TimeChart } from './time-chart';
import { Key } from './ui';

/** Soil moisture with the watering limits, the pump runs and the forecasts from the Python job. */
export function SoilChart({ history, to, config, height, syncId }: { history: History; to?: number; config: Config; height: number; syncId?: string }) {
  const { from, rows, gapMs } = history;
  const runs = useRuns({ from, limit: 5000 });
  const all = usePredictions(from).map((f) => ({ t: new Date(f.targetTs).getTime(), v: f.soilPctPred }));
  const end = to ?? all.reduce((a, d) => Math.max(a, d.t), Date.now()); // room for forecasts that lie ahead
  const visible = all.filter((d) => d.t <= end);
  const dots = visible.length <= 400 ? visible : []; // more would hide the line
  return (
    <>
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <li className="flex items-center gap-2"><Key color="var(--soil)" />Measured</li>
        <li className="flex items-center gap-2"><Key color="var(--forecast)" dot />Forecast, made earlier</li>
        <li className="flex items-center gap-2"><span className="h-4 w-px bg-soil opacity-60" aria-hidden />Pump run</li>
      </ul>
      <TimeChart
        data={toPoints(rows, 'soilPct', gapMs)} name="Measured" color="var(--soil)" unit="%" from={new Date(from).getTime()} to={end} domain={[0, 100]} height={height} syncId={syncId}
        thresholds={[{ y: config.soil_start, label: `Start ${num(config.soil_start)} %` }, { y: config.soil_stop, label: `Stop ${num(config.soil_stop)} %` }]}
        events={runs.map((r) => new Date(r.startedAt).getTime())}
        dots={dots.length ? { points: dots, name: 'Forecast', color: 'var(--forecast)' } : undefined}
      />
    </>
  );
}
