import type { Raws, Reading, SensorInfo, SensorKind } from './api';

export type SensorKey = 'soilPct' | 'tempC' | 'humPct' | 'lightLux' | 'tankPct';

type Sensor = {
  label: string; unit: string; digits: number; color: string;
  /** Column of the raw number, the kind the ESP32 lists, and what the raw number counts */
  raw: keyof Raws; kind: SensorKind; rawUnit: string;
  /** The whole range of the sensor (null = up to the highest value), and the smallest range the chart zooms to */
  full: [number, number | null]; minSpan: number;
};

/** The values of a reading, with the unit and the number of decimals the ESP32 prints and sends. */
export const SENSOR: Record<SensorKey, Sensor> = {
  soilPct: { label: 'Soil moisture', unit: '%', digits: 1, color: 'var(--soil)', raw: 'soilRaw', kind: 'SOIL', rawUnit: 'ADC 0-4095', full: [0, 100], minSpan: 5 },
  tempC: { label: 'Temperature', unit: '°C', digits: 1, color: 'var(--temp)', raw: 'tempRaw', kind: 'TEMP', rawUnit: '0.1 °C', full: [0, 50], minSpan: 2 },
  humPct: { label: 'Air humidity', unit: '%', digits: 1, color: 'var(--hum)', raw: 'humRaw', kind: 'HUM', rawUnit: '0.1 %', full: [0, 100], minSpan: 5 },
  lightLux: { label: 'Light', unit: 'lux', digits: 0, color: 'var(--light)', raw: 'lightRaw', kind: 'LIGHT', rawUnit: 'ADC 0-4095', full: [0, null], minSpan: 20 },
  tankPct: { label: 'Water tank', unit: '%', digits: 0, color: 'var(--tank)', raw: 'tankRaw', kind: 'TANK', rawUnit: 'ADC 0-4095', full: [0, 100], minSpan: 5 },
};
export const SENSOR_KEYS = Object.keys(SENSOR) as SensorKey[];

/** The id the ESP32 gave each sensor, or undefined while it has not listed its sensors. */
export function sensorIds(list: SensorInfo[] | undefined) {
  return Object.fromEntries(SENSOR_KEYS.map((k) => [k, list?.find((s) => s.kind === SENSOR[k].kind)?.id])) as Record<SensorKey, string | undefined>;
}

/** The ESP32 sends no number for the soil or the tank until that sensor is calibrated. */
export const uncalibrated = (r: Reading) =>
  r.sensorFault ? [] : [r.soilPct == null && 'soil', r.tankPct == null && 'tank'].filter((x): x is string => !!x);
