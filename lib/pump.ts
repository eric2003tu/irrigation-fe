import type { Config, PumpStatus, Reading } from './api';

/**
 * fresh (a reading younger than 5 s): the ESP32 sends every second, so its pump_on is the truth.
 * Otherwise: an ESP32 that sends seldom sends a reading with pumpOn just before it starts the pump, and reports the
 * run when it stops, so the pump is running when there is no report yet for the newest reading.
 */
export function isRunning(reading: Reading | undefined, status: PumpStatus | undefined, config: Config | undefined, now: number, fresh = false) {
  if (fresh) return !!reading?.pumpOn;
  if (!reading?.pumpOn || !status || !config) return false;
  const started = new Date(reading.ts).getTime();
  const reported = status.last_irrigation && new Date(status.last_irrigation.startedAt).getTime() >= started;
  return !reported && now - started < (config.max_pump_sec + 30) * 1000;
}

/** The first reading of the pump run going on now (all readings since have pump_on), or undefined. */
export function runStart(recent: Reading[]) {
  let i = recent.length - 1;
  if (i < 0 || !recent[i].pumpOn) return undefined;
  while (i > 0 && recent[i - 1].pumpOn) i--;
  return recent[i];
}

/** pump_on readings further apart than this belong to two runs (the API counts the same way) */
const RUN_GAP_MS = 15_000;
/** The ESP32 sends its first pump_on reading after the first second of watering */
const FIRST_STEP_MS = 1000;

/**
 * The newest pump run in the readings, going on now or just ended, counted like the API stores it: from one second
 * before the first pump_on reading to the last one. A single pump_on reading that ended is not a run.
 */
export function lastRun(recent: Reading[]) {
  const t = (r: Reading) => new Date(r.ts).getTime();
  let end = recent.length - 1;
  while (end >= 0 && !recent[end].pumpOn) end--;
  if (end < 0) return undefined;
  let i = end;
  while (i > 0 && recent[i - 1].pumpOn && t(recent[i]) - t(recent[i - 1]) <= RUN_GAP_MS) i--;
  const running = end === recent.length - 1;
  if (i === end && !running) return undefined;
  const offBefore = i > 0 && !recent[i - 1].pumpOn ? t(recent[i - 1]) : -Infinity;
  return { start: Math.max(t(recent[i]) - FIRST_STEP_MS, offBefore), lastOn: t(recent[end]), running };
}
