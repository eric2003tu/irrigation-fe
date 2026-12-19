import type { Config, PumpStatus, Reading } from './api';

/**
 * The ESP32 sends a reading with pumpOn just before it starts the pump, and reports the run when it stops.
 * So the pump is running when there is no report yet for the newest reading.
 */
export function isRunning(reading: Reading | undefined, status: PumpStatus | undefined, config: Config | undefined, now: number) {
  if (!reading?.pumpOn || !status || !config) return false;
  const started = new Date(reading.ts).getTime();
  const reported = status.last_irrigation && new Date(status.last_irrigation.startedAt).getTime() >= started;
  return !reported && now - started < (config.max_pump_sec + 30) * 1000;
}
