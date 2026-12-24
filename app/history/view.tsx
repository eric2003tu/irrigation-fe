'use client';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { AllSensorsChart } from '@/components/all-sensors-chart';
import { SoilChart } from '@/components/soil-chart';
import { TimeChart } from '@/components/time-chart';
import { Button, Card, Key, PageHeader, Segmented } from '@/components/ui';
import { useDevice } from '@/lib/device';
import { duration, num, stamp } from '@/lib/format';
import { RANGES, loadReadings, useConfig, useHistory, useReadings, useSensors, type RangeId } from '@/lib/hooks';
import { SENSOR, SENSOR_KEYS, sensorIds, type SensorKey } from '@/lib/sensors';
import { downloadCsv, toPoints } from '@/lib/series';

const DOMAIN: Record<SensorKey, [number | 'auto', number | 'auto']> = {
  soilPct: [0, 100], tempC: ['auto', 'auto'], humPct: [0, 100], lightLux: [0, 'auto'], tankPct: [0, 100],
};

/** The readings one by one, as the ESP32 sent them. */
function ReadingsTable({ from, total, ids }: { from: string; total: number; ids: Record<SensorKey, string | undefined> }) {
  const [limit, setLimit] = useState(200);
  const [cols, setCols] = useState<'values' | 'raw'>('values');
  const raw = cols === 'raw';
  const data = useReadings(from, limit);
  // Without the backend the table keeps its size, filled with zeros
  const [size, setSize] = useState(10);
  if (data?.length && data.length !== size) setSize(data.length);
  const rows = data?.slice().reverse();

  return (
    <Card
      title={rows ? `${total} ${total === 1 ? 'reading' : 'readings'}, newest first` : '0 readings'}
      action={<Segmented label="Columns" value={cols} onChange={setCols} options={[{ id: 'values', label: 'Values' }, { id: 'raw', label: 'Values and raw numbers' }]} />}
    >
      <div className="max-h-[70vh] overflow-auto">
        <table className={`${raw ? 'w-[max(100%,1350px)]' : 'w-[max(100%,900px)]'} table-fixed text-[15px] tnum [&_td]:whitespace-nowrap [&_td]:border-b [&_td]:border-line [&_td]:px-1.5 [&_td]:py-2 [&_td]:text-right [&_th]:px-1.5 [&_th]:py-2 [&_th]:text-right [&_th]:align-bottom [&_th]:text-sm [&_th]:font-medium [&_th]:text-muted`}>
          <thead className="sticky top-0 bg-panel">
            <tr>
              <th className="w-40 !text-left">Time</th>
              {SENSOR_KEYS.map((k) => [
                <th key={k} title={ids[k]}>{SENSOR[k].label} ({SENSOR[k].unit})</th>,
                raw && <th key={`${k}-raw`} title={ids[k]} className="!text-muted/80">raw {ids[k] ?? ''}</th>,
              ])}
              <th className="w-15">Pump</th><th className="w-32 !text-left">State</th><th>Soil sensor fault</th>
            </tr>
          </thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td className="!text-left">{stamp(r.ts)}</td>
                {SENSOR_KEYS.map((k) => [
                  <td key={k}>{num(r[k], SENSOR[k].digits)}</td>,
                  raw && <td key={`${k}-raw`} className="text-muted">{num(r[SENSOR[k].raw])}</td>,
                ])}
                <td>{r.pumpOn ? 'ON' : 'OFF'}</td>
                <td className="!text-left">{r.state ?? '--'}</td>
                <td className={r.sensorFault ? 'text-serious-ink' : undefined}>{r.sensorFault ? 'Yes' : 'No'}</td>
              </tr>
            ))}
            {!rows && Array.from({ length: size }, (_, i) => (
              <tr key={i} className="text-muted">
                <td className="!text-left">--</td>
                {SENSOR_KEYS.map((k) => [
                  <td key={k}>{num(0, SENSOR[k].digits)}</td>,
                  raw && <td key={`${k}-raw`}>0</td>,
                ])}
                <td>OFF</td><td className="!text-left">--</td><td>--</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(rows ? rows.length < total : size >= limit) && (
        <Button className="mt-4" disabled={!rows} onClick={() => setLimit(limit + 500)}>Show older readings</Button>
      )}
    </Card>
  );
}

export default function HistoryView() {
  const { deviceId } = useDevice();
  const [range, setRange] = useState<RangeId>('24h');
  const [view, setView] = useState<'all' | 'charts' | 'table'>('all');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const config = useConfig();
  const history = useHistory(range);
  const { from, rows, gapMs, live, total, step_sec } = history;
  const ids = sensorIds(useSensors());
  const tag = (k: SensorKey) => (ids[k] ? ` [${ids[k]}]` : '');

  const exportCsv = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const all = await loadReadings(deviceId!, from);
      // One row per reading: every sensor's value and raw number under its id, with the one time they share
      downloadCsv(`${deviceId}-${range}.csv`, all.map((r) => ({
        Reading: r.id,
        Time: stamp(r.ts),
        'Time (UTC)': r.ts,
        ...Object.fromEntries(SENSOR_KEYS.flatMap((k) => [
          [`${SENSOR[k].label} (${SENSOR[k].unit})${tag(k)}`, r[k] == null ? null : num(r[k], SENSOR[k].digits)],
          [`${SENSOR[k].label} raw (${SENSOR[k].rawUnit})${tag(k)}`, r[SENSOR[k].raw]],
        ])),
        Pump: r.pumpOn ? 'ON' : 'OFF',
        State: r.state,
        'Soil sensor fault': r.sensorFault ? 'Yes' : 'No',
      })));
    } catch {
      setFailed(true);
    }
    setLoading(false);
  };

  const sub = !live ? 'No data from the backend, so every value shows 0.'
    : failed ? 'The download did not work. Please try again.'
    : step_sec ? `Values exactly as the ESP32 sent them. The lines use one reading every ${duration(step_sec)}. Low, average and high count all ${total}.`
    : `Every value exactly as the ESP32 sent it: ${total} ${total === 1 ? 'reading' : 'readings'}. A gap means no data arrived.`;

  return (
    <div className="grid gap-4 lg:gap-5">
      <PageHeader title="History" sub={sub} />
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
        <Segmented label="View" value={view} onChange={setView} options={[{ id: 'all', label: 'One graph' }, { id: 'charts', label: 'One per sensor' }, { id: 'table', label: 'Table' }]} />
        <Button onClick={exportCsv} busy={loading} disabled={!live || !total} className="sm:ml-auto">{!loading && <Download className="size-4" aria-hidden />}Download CSV</Button>
      </div>

      {view === 'all' && (
        <AllSensorsChart rows={rows} from={new Date(from).getTime()} to={Date.now()} gapMs={gapMs} live={live} stepSec={step_sec} ids={ids} />
      )}
      {view === 'table' && <ReadingsTable from={from} total={total} ids={ids} />}
      {view === 'charts' && SENSOR_KEYS.map((k) => {
        const { label, unit, digits, color } = SENSOR[k];
        const { min, avg, max } = history.stats[k];
        return (
          <Card
            key={k}
            title={<span className="flex items-center gap-2"><Key color={color} />{label}</span>}
            action={(
              <p className="text-[15px] text-muted tnum">
                Low <strong className="text-ink">{num(min, digits)}</strong> · Average <strong className="text-ink">{num(avg, digits)}</strong> · High{' '}
                <strong className="text-ink">{num(max, digits)}</strong> {unit}
              </p>
            )}
          >
            {k === 'soilPct' ? (
              <SoilChart history={history} to={Date.now()} config={config} height={230} syncId="history" />
            ) : (
              <TimeChart
                data={toPoints(rows, k, gapMs)} name={label} color={color} unit={unit} digits={digits} from={new Date(from).getTime()} to={Date.now()} domain={DOMAIN[k]} height={160} syncId="history"
                thresholds={k === 'tankPct' ? [{ y: config.tank_empty, label: `Pump locked ${num(config.tank_empty)} %` }] : []}
              />
            )}
          </Card>
        );
      })}
    </div>
  );
}
