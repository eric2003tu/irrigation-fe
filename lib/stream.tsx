'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { mutate } from 'swr';
import { fetcher, qs, type ApiError, type Reading } from './api';
import { useDevice } from './device';
import { apiUrl, refresh } from './live';

/** Readings kept for the trend lines: 5 minutes at one reading per second. */
export const KEEP = 300;
/** The ESP32 counts as online while its newest reading is younger than this. */
export const FRESH_MS = 5000;
/** Without the stream, GET /readings/latest is asked this often. */
export const POLL_MS = 1000;
/** Pump status, history, runs, alerts and health are asked again this often, at the pace of the readings. */
const SLOW_MS = 15_000;
/** The API sends a ping every 15 s: after this long without any event the stream is opened again. */
const SILENT_MS = 40_000;
/** A stream the browser gave up on is opened again after this long. */
const REOPEN_MS = 3000;

/** stream: Server-Sent Events from the API · polling: GET /readings/latest every second · connecting: neither yet */
export type StreamMode = 'connecting' | 'stream' | 'polling';

type Live = {
  deviceId?: string;
  /** The newest readings, oldest first, at most KEEP. id is null for a reading the API sent before saving it. */
  readings: Reading[];
  /** When the newest reading reached this screen (ms since 1970), 0 = none yet */
  arrivedAt: number;
  mode: StreamMode;
};

const EMPTY: Live = { readings: [], arrivedAt: 0, mode: 'connecting' };
const Context = createContext<Live>(EMPTY);

/** Adds readings. One time is one reading: the stored copy replaces the one sent before the save. */
function merge(list: Reading[], more: Reading[]) {
  const byTs = new Map(list.map((r) => [r.ts, r]));
  let changed = false;
  for (const r of more) {
    const known = byTs.get(r.ts);
    if (known && (known.id != null || r.id == null)) continue;
    byTs.set(r.ts, r);
    changed = true;
  }
  if (!changed) return list;
  return [...byTs.values()].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0)).slice(-KEEP);
}

/**
 * The readings of the chosen ESP32, the moment the API gets them: Server-Sent Events from GET /readings/stream,
 * straight from the API (NEXT_PUBLIC_API_URL). While the stream is down, GET /readings/latest every second through
 * this app, and the stream is opened again by itself.
 */
export function StreamProvider({ children }: { children: React.ReactNode }) {
  const { link, deviceId } = useDevice();
  const ready = link === 'ready' && !!deviceId;
  const [live, setLive] = useState<Live>(EMPTY);

  useEffect(() => {
    if (!ready || !deviceId) return;
    const id = deviceId;
    let closed = false;
    let source: EventSource | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    let reopen: ReturnType<typeof setTimeout> | undefined;
    let silence: ReturnType<typeof setTimeout> | undefined;
    let asking = false;
    let failures = 0;
    let lastSlow = Date.now();
    setLive({ ...EMPTY, deviceId: id });

    /** old: stored before this screen opened, so its age comes from its time, not from now */
    const take = (rows: Reading[], old: boolean) => setLive((s) => {
      if (s.deviceId !== id) return s;
      const readings = merge(s.readings, rows.filter((r) => r?.deviceId === id));
      if (readings === s.readings) return s;
      const newest = readings[readings.length - 1];
      if (newest.ts === s.readings[s.readings.length - 1]?.ts) return { ...s, readings }; // an older one, or the stored copy
      const at = old ? Math.min(Date.now(), Date.parse(newest.ts)) : Date.now();
      return { ...s, readings, arrivedAt: Math.max(s.arrivedAt, at) };
    });
    const setMode = (mode: StreamMode) => setLive((s) => (s.deviceId === id && s.mode !== mode ? { ...s, mode } : s));
    /** Everything that does not change every second, asked again at most every SLOW_MS */
    const slow = () => {
      if (Date.now() - lastSlow < SLOW_MS) return;
      lastSlow = Date.now();
      void refresh(id);
    };

    // The last 5 minutes, so the trend lines are not empty at the start
    fetcher(`/api/readings?${qs({ device_id: id, from: new Date(Date.now() - KEEP * 1000).toISOString(), limit: KEEP })}`)
      .then((rows: Reading[]) => !closed && take(rows, true))
      .catch(() => undefined);

    let polledOnce = false;
    const pollOnce = async () => {
      if (asking) return; // the answer before is still on its way
      asking = true;
      try {
        const r: Reading = await fetcher(`/api/readings/latest?${qs({ device_id: id })}`);
        if (closed) return;
        failures = 0;
        take([r], !polledOnce);
        polledOnce = true;
      } catch (e) {
        // 404: no reading yet. Anything else: find out at once if the whole backend is gone
        if (!closed && (e as ApiError).status !== 404 && failures++ % 5 === 0) void mutate('/api/devices');
      } finally {
        asking = false;
      }
      if (!closed) slow();
    };
    const startPolling = () => {
      setMode('polling');
      if (poll) return;
      poll = setInterval(pollOnce, POLL_MS);
      void pollOnce();
    };
    const stopPolling = () => {
      clearInterval(poll);
      poll = undefined;
    };

    const open = () => {
      if (closed) return;
      const es = new EventSource(`${apiUrl()}/readings/stream?${qs({ device_id: id })}`);
      source = es;
      let first = true; // the first reading after opening is the newest stored one, not a new one
      const alive = () => {
        clearTimeout(silence);
        silence = setTimeout(() => {
          es.close();
          startPolling();
          open();
        }, SILENT_MS);
      };
      es.onopen = () => {
        first = true;
        alive();
        stopPolling();
        setMode('stream');
      };
      es.addEventListener('reading', (e) => {
        alive();
        try {
          take([JSON.parse((e as MessageEvent<string>).data)], first);
        } catch {
          // not a reading
        }
        first = false;
        slow();
      });
      es.addEventListener('ping', () => {
        alive();
        slow();
      });
      es.onerror = () => {
        startPolling();
        // The browser tries again by itself, unless the answer was no stream at all (old API, blocked address)
        if (es.readyState === EventSource.CLOSED) {
          clearTimeout(silence);
          reopen = setTimeout(open, REOPEN_MS);
        }
      };
    };
    open();

    return () => {
      closed = true;
      source?.close();
      stopPolling();
      clearTimeout(reopen);
      clearTimeout(silence);
    };
  }, [ready, deviceId]);

  return <Context.Provider value={live}>{children}</Context.Provider>;
}

/** The readings of the current device, without a check whether the backend is there. */
function useLiveOfDevice() {
  const { link, deviceId } = useDevice();
  const live = useContext(Context);
  const mine = link === 'ready' && !!deviceId && live.deviceId === deviceId;
  return { live, mine };
}

const NONE: Reading[] = [];

/** The last 5 minutes of readings, oldest first, for the trend lines. Empty without the backend. */
export function useRecent() {
  const { live, mine } = useLiveOfDevice();
  return mine ? live.readings : NONE;
}

/** How the readings arrive, and when the newest one came (0 = none yet). */
export function useStream() {
  const { live, mine } = useLiveOfDevice();
  return { mode: live.mode, arrivedAt: mine ? live.arrivedAt : 0 };
}

/** true while the newest reading is younger than 5 s. Turns false by itself when nothing new comes. */
export function useFresh() {
  const { arrivedAt } = useStream();
  const [, tick] = useState(0);
  useEffect(() => {
    const left = arrivedAt + FRESH_MS - Date.now();
    if (left <= 0) return;
    const t = setTimeout(() => tick((n) => n + 1), left + 20);
    return () => clearTimeout(t);
  }, [arrivedAt]);
  return arrivedAt > 0 && Date.now() - arrivedAt < FRESH_MS;
}
