'use client';
import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { fetcher, qs, type Alert, type Config, type Correlation, type Irrigation, type Prediction, type PumpStatus, type Reading, type SensorInfo, type Series, type SeriesPoint, type Summary } from './api';
import { useDevice } from './device';
import { SENSOR_KEYS, type SensorKey } from './sensors';
import { stats } from './series';
import { useRecent } from './stream';
import { DEFAULT_CONFIG, ZERO_CORRELATION, ZERO_READING, ZERO_STATUS, ZERO_SUMMARY, zeroLine } from './zero';

/** The current time, updated every few seconds, for "2 min ago" texts. */
export function useNow(everyMs = 10_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

export const RANGES = [
  { id: '24h', label: '24 hours', hours: 24 },
  { id: '7d', label: '7 days', hours: 24 * 7 },
  { id: '30d', label: '30 days', hours: 24 * 30 },
] as const;
export type RangeId = (typeof RANGES)[number]['id'];

/** Start of a range, rounded to the minute so the request stays the same for a minute. */
export function useFrom(range: RangeId) {
  const now = useNow(60_000);
  const hours = RANGES.find((r) => r.id === range)!.hours;
  return new Date(Math.floor(now / 60_000) * 60_000 - hours * 3600_000).toISOString();
}

/**
 * Data of the current device, or undefined while there is none to show.
 * When the backend goes away this becomes undefined at once, also for data that was loaded before.
 */
function useDeviceData<T>(path: string, params: Record<string, string | number | undefined> = {}) {
  const { link, deviceId } = useDevice();
  const ready = link === 'ready' && deviceId;
  const { data } = useSWR<T>(ready ? `/api/${path}?${qs({ device_id: deviceId, ...params })}` : null);
  return ready ? data : undefined;
}

// Every hook below always returns something to draw. `live` is false when those are zeros.

/** The newest reading, from the stream: it changes the moment the ESP32 sends. */
export function useLatest() {
  const recent = useRecent();
  const newest = recent[recent.length - 1];
  return { reading: newest ?? ZERO_READING, live: !!newest };
}

export const usePumpStatus = () => useDeviceData<PumpStatus>('pump/status') ?? ZERO_STATUS;

/** Every reading from a time on, in parts (one reading every 2 s is 43,200 a day). url: /api/readings?device_id=... */
async function allSince(url: string, from: string, until?: string) {
  const part = 10_000;
  const byId = new Map<number, Reading>();
  for (let to = until; ;) {
    const rows: Reading[] = await fetcher(`${url}&${qs({ from, to, limit: part })}`);
    const before = byId.size;
    for (const r of rows) byId.set(r.id, r);
    if (rows.length < part || byId.size === before) break;
    to = rows[0].ts; // rows with the same time come again and replace themselves
  }
  return [...byId.values()].sort((a, b) => a.ts.localeCompare(b.ts));
}

/** Every reading of the last 24 hours. Each one is loaded once, after that only the new ones. */
const day = new Map<string, Reading[]>();
async function loadDay(url: string) {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const known = day.get(url);
  let newestId = 0; // a loop: 86,400 readings a day are too many arguments for Math.max
  for (const r of known ?? []) if (r.id > newestId) newestId = r.id;
  const fresh: Reading[] = known?.length
    ? await fetcher(`${url}&${qs({ from: since, after_id: newestId, limit: 20_000 })}`)
    : await allSince(url, since);
  const byId = new Map([...(day.get(url) ?? []), ...fresh].map((r) => [r.id, r]));
  const rows = [...byId.values()].filter((r) => r.ts >= since).sort((a, b) => a.ts.localeCompare(b.ts));
  day.set(url, rows);
  return rows;
}

type Stats = Record<SensorKey, { min: number | null; avg: number | null; max: number | null }>;

/**
 * What the charts draw. Nothing here is averaged or rounded: for 24 hours it is every reading, for longer
 * periods (or with all = false) one real reading per step. Low, average and high always count every reading.
 * The result stays the same object until new data comes, so memoized charts do not draw again for nothing.
 */
export function useHistory(range: RangeId, points = 300, all = true) {
  const { link, deviceId } = useDevice();
  const { sample_sec } = useConfig();
  const from = useFrom(range);
  const ready = link === 'ready' && deviceId;
  const isDay = range === '24h' && all;
  const day = useSWR<Reading[]>(ready && isDay ? `/api/readings?${qs({ device_id: deviceId })}` : null, loadDay).data;
  const series = useSWR<Series>(ready && !isDay ? `/api/readings/series?${qs({ device_id: deviceId, from, points })}` : null).data;

  return useMemo(() => {
    // While another period loads, the picture of the previous one stays
    const every = ready && (isDay || !series) ? day?.filter((r) => !isDay || r.ts >= from) : undefined;
    const steps = ready && !every ? series : undefined;
    const rows: SeriesPoint[] | undefined = every ?? steps?.points;
    const shown = rows ?? zeroLine(from);
    return {
      from,
      rows: shown,
      live: !!rows,
      total: steps?.total ?? every?.length ?? 0,
      step_sec: steps?.step_sec ?? 0,
      gapMs: every ? Math.max(3 * sample_sec, 180) * 1000 : Infinity, // the steps already hold their own gaps
      stats: Object.fromEntries(SENSOR_KEYS.map((k) => [k, steps ? { min: steps.min[k], avg: steps.avg[k], max: steps.max[k] } : stats(shown, k)])) as Stats,
    };
  }, [ready, isDay, day, series, from, sample_sec]);
}
export type History = ReturnType<typeof useHistory>;

/** The newest readings, exactly as stored. */
export function useReadings(from: string, limit: number) {
  return useDeviceData<Reading[]>('readings', { from, limit });
}

/** Every reading of a period, in parts, for a download. */
export const loadReadings = (deviceId: string, from: string, to?: string) => allSince(`/api/readings?${qs({ device_id: deviceId })}`, from, to);

/**
 * The readings of a zoomed part of the chart. Up to 3 hours: every reading (stepSec 0). Longer: one real reading
 * per step. undefined = not zoomed, or not loaded yet.
 */
export function useWindow(window: [number, number] | null, points = 600) {
  const { link, deviceId } = useDevice();
  const short = window && window[1] - window[0] <= 3 * 3600_000;
  const span = window && { device_id: deviceId!, from: new Date(window[0]).toISOString(), to: new Date(window[1]).toISOString() };
  const key = link === 'ready' && deviceId && span ? (short ? `/api/readings?${qs({ ...span, limit: 6000 })}` : `/api/readings/series?${qs({ ...span, points })}`) : null;
  const { data } = useSWR<Reading[] | Series>(key);
  if (!key || !data) return undefined;
  return Array.isArray(data) ? { rows: data as SeriesPoint[], stepSec: 0 } : { rows: data.points, stepSec: data.step_sec };
}

/**
 * The sensors as the ESP32 listed them (ids, formulas, calibration). [] = not listed yet.
 * Like the settings, the last known list stays without the backend; the measured numbers do not.
 */
export function useSensors() {
  const { deviceId } = useDevice();
  return useSWR<SensorInfo[]>(deviceId ? `/api/devices/${encodeURIComponent(deviceId)}/sensors` : null).data;
}

/** How many readings are stored, and how many came with sensor ids and raw numbers. */
export function useSummary() {
  const data = useDeviceData<Summary>('readings/summary');
  return { summary: data ?? ZERO_SUMMARY, live: !!data };
}

const NONE: never[] = [];
export const useRuns = (params: { from?: string; limit: number }) => useDeviceData<Irrigation[]>('irrigations', params) ?? NONE;
export const usePredictions = (from: string) => useDeviceData<Prediction[]>('predictions', { from, limit: 5000 }) ?? NONE;
export const useAlerts = () => useDeviceData<Alert[]>('alerts', { limit: 200 }) ?? NONE;
export const useCorrelation = (from: string) => useDeviceData<Correlation>('stats/correlation', { from }) ?? ZERO_CORRELATION;

/** The last known settings stay, also without the backend. */
export function useConfig(): Config {
  const { deviceId } = useDevice();
  return useSWR<Config>(deviceId ? `/api/devices/${encodeURIComponent(deviceId)}/config` : null).data ?? DEFAULT_CONFIG;
}
