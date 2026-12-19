'use client';
import { CircleCheck, Droplets, Sprout, Timer } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { RunsTable } from '@/components/lists';
import { StatCard } from '@/components/stat-card';
import { TICK, useWidth } from '@/components/time-chart';
import { Button, Card, KeepHeight, PageHeader, Segmented } from '@/components/ui';
import type { Irrigation, Source } from '@/lib/api';
import { day, duration, num } from '@/lib/format';
import { useDevice } from '@/lib/device';
import { RANGES, useFrom, useRuns, type RangeId } from '@/lib/hooks';
import { SOURCE } from '@/lib/labels';

const PAGE = 20;
type Day = { t: number; seconds: number; runs: number };

/** Pump seconds for every day of the period, also the days without watering. */
function perDay(runs: Irrigation[], from: string) {
  const days: Day[] = [];
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  for (; d.getTime() <= Date.now(); d.setDate(d.getDate() + 1)) days.push({ t: d.getTime(), seconds: 0, runs: 0 });
  for (const r of runs) {
    const bucket = days.find((x) => x.t === new Date(r.startedAt).setHours(0, 0, 0, 0));
    if (bucket) {
      bucket.seconds += r.durationSec;
      bucket.runs++;
    }
  }
  return days;
}

function DayChart({ days }: { days: Day[] }) {
  const [ref, width] = useWidth();
  return (
    <div ref={ref} className="h-[230px]">
      {width > 0 && (
        <BarChart width={width} height={230} data={days} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="t" tickFormatter={(t) => day(t)} tick={TICK} axisLine={{ stroke: 'var(--axis)' }} tickLine={false} minTickGap={16} />
          <YAxis width={44} tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: 'var(--panel-2)' }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as Day | undefined;
              return active && d ? (
                <div className="rounded-xl border border-line bg-panel px-3 py-2 text-sm shadow-lg">
                  <p className="text-muted">{day(d.t)}</p>
                  <p><strong>{duration(d.seconds)}</strong> <span className="text-muted">in {d.runs} {d.runs === 1 ? 'run' : 'runs'}</span></p>
                </div>
              ) : null;
            }}
          />
          <Bar dataKey="seconds" fill="var(--soil)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      )}
    </div>
  );
}

export default function WateringView() {
  const [range, setRange] = useState<RangeId>('7d');
  const [shown, setShown] = useState(PAGE);
  const { link } = useDevice();
  const from = useFrom(range);
  const runs = useRuns({ from, limit: 5000 });

  const total = runs.reduce((a, r) => a + r.durationSec, 0);
  const rises = runs.filter((r) => r.soilBefore != null && r.soilAfter != null).map((r) => r.soilAfter! - r.soilBefore!);
  const rise = rises.length ? rises.reduce((a, b) => a + b, 0) / rises.length : link === 'ready' ? null : 0;
  const reached = runs.filter((r) => r.stopReason === 'TARGET_REACHED').length;

  return (
    <div className="grid gap-4 lg:gap-5">
      <PageHeader title="Watering" sub="Every pump run the ESP32 reported: when, how long, and what it did to the soil." />
      <div>
        <Segmented label="Time range" value={range} options={RANGES.slice(1)} onChange={(r) => { setRange(r); setShown(PAGE); }} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard icon={Droplets} color="var(--soil)" label="Pump runs" value={num(runs.length)} footer="In this period" />
        <StatCard icon={Timer} color="var(--tank)" label="Total pump time" value={duration(total)} footer="All runs together" />
        <StatCard icon={Sprout} color="var(--hum)" label="Average soil rise" value={num(rise, 1)} unit="points" footer="Per run" />
        <StatCard icon={CircleCheck} color="var(--good)" label="Reached the target" value={`${reached} of ${runs.length}`} footer="The others stopped earlier" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-5">
        <Card title="Pump time per day, in seconds"><DayChart days={perDay(runs, from)} /></Card>
        <Card title="What started the pump">
          <ul className="grid gap-4 pt-1">
            {(Object.keys(SOURCE) as Source[]).map((s) => {
              const n = runs.filter((r) => r.source === s).length;
              return (
                <li key={s}>
                  <p className="flex justify-between text-[15px]"><span>{SOURCE[s]}</span><strong className="tnum">{n}</strong></p>
                  <div className="mt-1.5 h-2 rounded-full bg-panel-2">
                    <div className="h-full rounded-full bg-soil" style={{ width: `${runs.length ? (n / runs.length) * 100 : 0}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Card title="All runs, newest first">
        <KeepHeight>
          <RunsTable runs={runs.slice().reverse().slice(0, shown)} />
          {runs.length > shown && <Button className="mt-4" onClick={() => setShown(shown + PAGE)}>Show more</Button>}
        </KeepHeight>
      </Card>
    </div>
  );
}
