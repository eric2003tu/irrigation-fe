'use client';
import { Fragment, useState } from 'react';
import { SoilChart } from '@/components/soil-chart';
import { Card, Code, PageHeader, Segmented } from '@/components/ui';
import type { Correlation, Prediction } from '@/lib/api';
import { num } from '@/lib/format';
import { RANGES, useConfig, useCorrelation, useHistory, usePredictions, type History, type RangeId } from '@/lib/hooks';

const NAMES: Record<string, string> = { temp_c: 'Temperature', hum_pct: 'Humidity', light_lux: 'Light', soil_pct: 'Soil', tank_pct: 'Tank' };

/** Compares each forecast with the soil that was measured at that time. */
function accuracy(predictions: Prediction[], { rows, step_sec, live }: History, sampleSec: number) {
  if (!live) return { n: 0, off: 0, bias: 0, worst: 0 };
  const step = (step_sec || 2 * sampleSec) * 1000;
  const slot = (ts: string) => Math.floor(new Date(ts).getTime() / step);
  const measured = new Map(rows.filter((r) => !r.sensorFault).map((r) => [slot(r.ts), r.soilPct]));
  const errors = predictions.flatMap((p) => {
    const real = measured.get(slot(p.targetTs));
    return real == null ? [] : [p.soilPctPred - real];
  });
  if (!errors.length) return { n: 0, off: 0, bias: 0, worst: 0 };
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const sizes = errors.map(Math.abs);
  return { n: errors.length, off: mean(sizes), bias: mean(errors), worst: Math.max(...sizes) };
}

const strength = (r: number) => (Math.abs(r) >= 0.7 ? 'Strong' : Math.abs(r) >= 0.4 ? 'Moderate' : 'Weak');

function Matrix({ data }: { data: Correlation }) {
  const rows = data.variables.slice(1), cols = data.variables.slice(0, -1); // every pair once
  return (
    <div
      className="grid gap-0.5 text-center text-[15px]"
      style={{ gridTemplateColumns: `minmax(82px,auto) repeat(${cols.length}, minmax(0,1fr))` }}
    >
      {rows.map((a, i) => (
        <Fragment key={a}>
          <div className="self-center pr-2 text-left text-sm text-muted">{NAMES[a] ?? a}</div>
          {cols.map((b, j) => {
            if (j > i) return <div key={b} />;
            const r = data.matrix[a][b];
            const label = `${NAMES[a] ?? a} and ${NAMES[b] ?? b}: ${r == null ? 'not enough data' : num(r, 2)}`;
            return (
              <div
                key={b} title={label} aria-label={label}
                className="grid h-14 place-items-center rounded-md font-semibold tnum"
                style={{
                  background: r == null ? 'var(--panel-2)' : `color-mix(in oklab, ${r > 0 ? 'var(--corr-pos)' : 'var(--corr-neg)'} ${Math.round(Math.abs(r) * 100)}%, var(--corr-mid))`,
                  color: r != null && Math.abs(r) > 0.6 ? '#fff' : 'var(--ink)',
                }}
              >
                {num(r, 2)}
              </div>
            );
          })}
        </Fragment>
      ))}
      <div />
      {cols.map((b) => <div key={b} className="truncate pt-1 text-[13px] text-muted">{NAMES[b] ?? b}</div>)}
    </div>
  );
}

export default function InsightsView() {
  const [range, setRange] = useState<RangeId>('7d');
  const config = useConfig();
  const history = useHistory(range, 1000);
  const { from } = history;
  const predictions = usePredictions(from);
  const corr = useCorrelation(from);

  const acc = accuracy(predictions, history, config.sample_sec);
  const pairs = corr.variables
    .flatMap((a, i) => corr.variables.slice(i + 1).map((b) => ({ a, b, r: corr.matrix[a][b] })))
    .filter((p): p is { a: string; b: string; r: number } => p.r != null && Math.abs(p.r) >= 0.2)
    .sort((x, y) => Math.abs(y.r) - Math.abs(x.r))
    .slice(0, 4);

  return (
    <div className="grid gap-4 lg:gap-5">
      <PageHeader title="Insights" sub="How good the forecasts are, and how the sensors move together." />
      <div><Segmented label="Time range" value={range} options={RANGES} onChange={setRange} /></div>

      <Card title="Soil forecast against reality">
        <p className="mb-4 max-w-[70ch]">
          <strong className="text-[26px] font-semibold">{num(acc.n || !history.live ? acc.off : null, 1)} points</strong> off on average, over {acc.n} {acc.n === 1 ? 'forecast' : 'forecasts'}.{' '}
          <span className="text-muted">
            {!acc.n ? <>The Python job sends forecasts with <Code>POST /predictions</Code>.</> : (
              <>
                The largest miss was {num(acc.worst, 1)} points.{' '}
                {Math.abs(acc.bias) < 0.5 ? 'They are not clearly too high or too low.' : acc.bias > 0 ? 'They tend to be too high (wetter than reality).' : 'They tend to be too low (drier than reality).'}
              </>
            )}
          </span>
        </p>
        <SoilChart history={history} config={config} height={280} />
      </Card>

      <Card title="How the sensors move together">
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div>
            <Matrix data={corr} />
            <div className="mt-4 flex items-center gap-3 text-[13px] text-muted">
              <span>−1 opposite</span>
              <span className="h-2 flex-1 rounded-full" style={{ background: 'linear-gradient(90deg in oklab, var(--corr-neg), var(--corr-mid), var(--corr-pos))' }} />
              <span>+1 together</span>
            </div>
          </div>
          <div>
            <ul className="grid gap-3">
              {pairs.length ? pairs.map((p) => (
                <li key={p.a + p.b}>
                  <strong className="font-semibold">{NAMES[p.a]} and {NAMES[p.b].toLowerCase()}: {num(p.r, 2)}</strong>
                  <p className="text-[15px] text-muted">{strength(p.r)}. When one is high, the other tends to be {p.r > 0 ? 'high too' : 'low'}.</p>
                </li>
              )) : <li>No clear relation between the sensors in this period.</li>}
            </ul>
            <p className="mt-5 text-sm text-muted">Pearson correlation over {num(corr.samples)} readings. It shows what happens together, not what causes it.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
