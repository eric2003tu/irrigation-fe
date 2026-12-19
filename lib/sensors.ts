import type { Reading } from './api';

export type SensorKey = 'soilPct' | 'tempC' | 'humPct' | 'lightLux' | 'tankPct';

/** The values of a reading, with the unit and the number of decimals the ESP32 prints and sends. */
export const SENSOR: Record<SensorKey, { label: string; unit: string; digits: number; color: string }> = {
  soilPct: { label: 'Soil moisture', unit: '%', digits: 1, color: 'var(--soil)' },
  tempC: { label: 'Temperature', unit: '°C', digits: 1, color: 'var(--temp)' },
  humPct: { label: 'Air humidity', unit: '%', digits: 1, color: 'var(--hum)' },
  lightLux: { label: 'Light', unit: 'lux', digits: 0, color: 'var(--light)' },
  tankPct: { label: 'Water tank', unit: '%', digits: 0, color: 'var(--tank)' },
};
export const SENSOR_KEYS = Object.keys(SENSOR) as SensorKey[];

/** The ESP32 sends no number for the soil or the tank until that sensor is calibrated. */
export const uncalibrated = (r: Reading) =>
  r.sensorFault ? [] : [r.soilPct == null && 'soil', r.tankPct == null && 'tank'].filter((x): x is string => !!x);
