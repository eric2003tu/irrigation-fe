'use client';
import { ChevronRight, Cylinder, Droplet, Droplets, Sprout, Sun, Thermometer, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { memo, useMemo } from 'react';
import { DataPath } from '@/components/data-path';
import { FieldView, SoilScale, earth } from '@/components/field-view';
import { RunsTable as Runs } from '@/components/lists';
import { PumpControl } from '@/components/pump-control';
import { SoilChart as Soil } from '@/components/soil-chart';
import { StatCard } from '@/components/stat-card';
import { Card, PageHeader, StatusIcon, type Level } from '@/components/ui';
import type { Config, Irrigation, Reading } from '@/lib/api';
import { useDevice } from '@/lib/device';
import { ago, dateTime, duration, num } from '@/lib/format';
import { useConfig, useHistory, useLatest, useNow, usePumpStatus, useRuns } from '@/lib/hooks';
import { ALERT, STATE } from '@/lib/labels';
import { isRunning, lastRun } from '@/lib/pump';
import { SENSOR, uncalibrated, type SensorKey } from '@/lib/sensors';
import { toPoints } from '@/lib/series';
import { useFresh, useRecent, useStream } from '@/lib/stream';

// Drawn again only when their data changes, not at every reading
const SoilChart = memo(Soil);
const RunsTable = memo(Runs);

/** A reading every second: the trend lines break after 10 s without one. */
const TREND_GAP_MS = 10_000;

type Status = { level: Level; text: string };
const NO_DATA: Status = { level: 'info', text: 'No data' };
const FAULT: Status = { level: 'serious', text: 'Sensor fault' };
const UNKNOWN: Status = { level: 'warning', text: 'Not calibrated' };

const SENSORS: { key: SensorKey; icon: LucideIcon; part: string }[] = [
  { key: 'soilPct', icon: Sprout, part: 'Soil probe, GPIO 34' },
  { key: 'tempC', icon: Thermometer, part: 'DHT22, GPIO 16' },
  { key: 'humPct', icon: Droplet, part: 'DHT22, GPIO 16' },
  { key: 'lightLux', icon: Sun, part: 'LDR, GPIO 35' },
  { key: 'tankPct', icon: Cylinder, part: 'Level sensor, GPIO 32' },
];

/** What each value means for the crop and the pump, with the limits from Settings. */
function judge(r: Reading, c: Config): Record<SensorKey, Status> {
  return {
    soilPct: r.sensorFault ? FAULT
      : r.soilPct == null ? UNKNOWN
      : r.soilPct < c.soil_critical ? { level: 'critical', text: 'Critical' }
      : r.soilPct < c.soil_start ? { level: 'warning', text: 'Dry' }
      : { level: 'good', text: r.soilPct > c.soil_wet ? 'Wet' : 'Good' },
    tempC: r.tempC == null ? FAULT : r.tempC > c.temp_hot ? { level: 'warning', text: 'Hot' } : { level: 'good', text: 'Normal' },
    humPct: r.humPct == null ? FAULT : { level: 'good', text: 'Measuring' },
    lightLux: r.lightLux == null ? FAULT : { level: 'info', text: r.lightLux > c.lux_bright ? 'Bright sun' : r.lightLux < c.lux_dim ? 'Dark' : 'Daylight' },
    tankPct: r.tankPct == null ? UNKNOWN
      : r.tankPct < c.tank_empty ? { level: 'critical', text: 'Empty' }
      : r.tankPct < c.tank_empty + 15 ? { level: 'warning', text: 'Low' }
      : { level: 'good', text: 'Enough' },
  };
}

/** A new reading arrives every second; past this the count waits for the next one */
const TICK_LIMIT_MS = 5000;

/**
 * Pump time of the last 24 hours: the runs the API stored, plus the run going on now, counting every second. A run
 * that just ended is counted from its readings until the API has stored it (a second or two later).
 */
function PumpTime({ runs, running, live, off }: { runs: Irrigation[]; running: boolean; live: boolean; off: boolean }) {
  const recent = useRecent();
  const { arrivedAt } = useStream();
  const run = useMemo(() => lastRun(recent), [recent]);
  const pending = live && run && !runs.some((r) => Math.abs(new Date(r.startedAt).getTime() - run.start) < TICK_LIMIT_MS) ? run : undefined;
  const ticking = !!pending?.running && running;
  const now = useNow(ticking ? 1000 : 60_000);
  let ms = pending ? pending.lastOn - pending.start : 0;
  // Between two readings the time goes on from the newest one (the browser clock may differ from the API's)
  if (ticking) ms += Math.min(Math.max(0, now - arrivedAt), TICK_LIMIT_MS);
  const total = runs.reduce((a, r) => a + r.durationSec, 0) + Math.floor(ms / 1000);
  const count = runs.length + (pending ? 1 : 0);
  return (
    <StatCard icon={Droplets} color="var(--action)" label="Pump time" value={duration(total)}
      status={!live ? NO_DATA : running ? { level: 'good', text: 'Watering' } : { level: 'info', text: off ? 'Switched off' : 'Idle' }}
      footer={<>{count} {count === 1 ? 'run' : 'runs'} in 24 h<br />Relay, GPIO 26</>} />
  );
}

export default function Overview() {
  const { link, databaseDown, device } = useDevice();
  const now = useNow(5000);
  // One real reading per 2 minutes for the day chart; the cards use the readings of the last 5 minutes
  const history = useHistory('24h', 720, false);
  const { from } = history;
  const { reading, live } = useLatest();
  const recent = useRecent();
  const fresh = useFresh();
  const status = usePumpStatus();
  const config = useConfig();
  const latestRuns = useRuns({ limit: 5 });
  const dayRuns = useRuns({ from, limit: 5000 });

  const running = live && isRunning(reading, status, config, now, fresh);
  const state = STATE[reading.state ?? 'NO_ACTION'];
  const is = useMemo(() => (live ? judge(reading, config) : undefined), [live, reading, config]);
  const trends = useMemo(() => Object.fromEntries(SENSORS.map(({ key }) => [key, toPoints(recent, key, TREND_GAP_MS)])) as Record<SensorKey, ReturnType<typeof toPoints>>, [recent]);
  const runs = useMemo(() => latestRuns.slice().reverse(), [latestRuns]);
  const unknown = uncalibrated(reading).join(' and the ');
  const alerts = device?.open_alerts ?? [];

  const [title, sub] =
    databaseDown ? ['Database offline', 'The backend runs but has no internet or no database. Every value shows 0 until it is back.']
    : link === 'down' ? ['Backend offline', 'Every value shows 0 until the connection is back. This page reconnects by itself.']
    : link === 'empty' ? ['Waiting for an ESP32', 'The backend is ready. Values appear here with the first reading.']
    : !live ? ['Field overview', 'Loading the latest reading…']
    : !fresh ? ['No contact with the ESP32', `No reading for more than 5 seconds. These values are from ${dateTime(reading.ts)}.`]
    : running ? ['Watering the field', `Updated ${ago(reading.ts, now)}.`]
    : reading.sensorFault ? ['Soil sensor fault', `Updated ${ago(reading.ts, now)}.`]
    : unknown ? ['Calibration needed', `The ESP32 sends no number for the ${unknown} yet, so it does not water by itself. Updated ${ago(reading.ts, now)}.`]
    : [state.title, `${state.text} Updated ${ago(reading.ts, now)}.`];

  return (
    <div className="grid gap-4 lg:gap-5">
      <PageHeader title={title} sub={sub} />

      <Link href="/alerts" className="flex items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3 hover:bg-panel-2">
        <StatusIcon level={!live || (unknown && !alerts.length) ? 'info' : alerts.length ? ALERT[alerts[0].type].level : 'good'} />
        <span className="min-w-0 truncate">
          <strong className="font-semibold">{alerts.length} open {alerts.length === 1 ? 'problem' : 'problems'}</strong>
          <span className="text-muted">{alerts.length ? `: ${alerts.map((a) => ALERT[a.type].title).join(', ')}` : unknown ? `. The ${unknown} can be checked after the calibration.` : live ? '. Tank, soil, sensors, pump and connection are fine.' : '. No data to check.'}</span>
        </span>
        <ChevronRight className="ml-auto size-5 shrink-0 text-muted" aria-hidden />
      </Link>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-4 xl:grid-cols-6">
        {SENSORS.map(({ key, icon, part }) => (
          <StatCard key={key} icon={icon} {...SENSOR[key]} value={num(reading[key], SENSOR[key].digits)}
            status={is?.[key] ?? NO_DATA} points={trends[key]} footer={part} />
        ))}
        <PumpTime runs={dayRuns} running={running} live={live} off={status.mode === 'OFF'} />
      </div>

      <div className="grid gap-4 lg:gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
        <section className="flex flex-col overflow-hidden rounded-2xl" style={{ background: earth(reading, live) }} aria-label="The field now">
          <FieldView reading={reading} config={config} running={running} live={live} />
          <div className="p-4 pt-2 text-white sm:px-6 sm:pb-6"><SoilScale reading={reading} config={config} live={live} /></div>
        </section>
        <PumpControl reading={reading} status={status} config={config} live={live} />
      </div>

      <DataPath reading={reading} live={live} received={history.total} />

      <Card title="Soil moisture, last 24 hours" action={<Link href="/history" className="text-[15px] font-semibold text-action hover:underline">Full history</Link>}>
        <SoilChart history={history} config={config} height={250} />
      </Card>

      <Card title="Latest pump runs" action={<Link href="/watering" className="text-[15px] font-semibold text-action hover:underline">All watering</Link>}>
        <RunsTable runs={runs} />
      </Card>
    </div>
  );
}
