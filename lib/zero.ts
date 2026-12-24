import type { Config, Correlation, PumpStatus, Reading, SeriesPoint, Summary } from './api';

/**
 * What every page shows when there is no data: the backend is down, no ESP32 has reported, or the first load
 * is still running. The layout never changes, only the values become 0.
 */
export const ZERO_READING: Reading = {
  id: 0, deviceId: '', ts: new Date(0).toISOString(), tempC: 0, humPct: 0, lightLux: 0, soilPct: 0, tankPct: 0,
  tempRaw: 0, humRaw: 0, lightRaw: 0, soilRaw: 0, tankRaw: 0, pumpOn: false, state: null, sensorFault: false,
};

export const ZERO_STATUS: PumpStatus = {
  device_id: '', online: false, active_command: null, mode: 'AUTO', last_reported_pump_on: false, last_state: null,
  last_reading_at: null, last_irrigation: null,
};

export const ZERO_SUMMARY: Summary = { device_id: '', total: 0, first_ts: null, last_ts: null, with_raw: { total: 0, first_ts: null, last_ts: null } };

/** A flat line at 0 over the whole period. */
export function zeroLine(from: string): SeriesPoint[] {
  const start = new Date(from).getTime(), n = 48, step = (Date.now() - start) / n;
  return Array.from({ length: n + 1 }, (_, i) => ({ ...ZERO_READING, ts: new Date(start + i * step).toISOString() }));
}

const SENSORS = ['temp_c', 'hum_pct', 'light_lux', 'soil_pct', 'tank_pct'];
export const ZERO_CORRELATION: Correlation = {
  from: '', to: '', samples: 0, variables: SENSORS,
  matrix: Object.fromEntries(SENSORS.map((a) => [a, Object.fromEntries(SENSORS.map((b) => [b, 0]))])),
};

/** The limits are settings, not measurements: without the backend the scale keeps the last known or these defaults. */
export const DEFAULT_CONFIG: Config = {
  sample_sec: 60, max_pump_sec: 60, cooldown_min: 15, soil_start: 30, soil_stop: 45, soil_critical: 20, soil_wet: 60,
  temp_hot: 28, lux_bright: 20000, lux_dim: 1000, tank_empty: 15,
};
