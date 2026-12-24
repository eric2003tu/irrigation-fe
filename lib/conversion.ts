import type { SensorInfo } from './api';
import type { SensorKey } from './sensors';

/**
 * The conversions of the ESP32 (firmware v9), done again in the browser with the reference values the ESP32
 * listed. They show how a raw number becomes a value, and check that the value the ESP32 sent follows from it.
 */

/** One line of a worked conversion: what is computed, and what comes out. */
export type Step = { expr: string; result: string };

/** What the calibration chart draws: the value of every x, and the reference points. */
export type CalChart = {
  x: [number, number];
  y: [number, number];
  /** y on a log scale (light) */
  log?: boolean;
  f: (x: number) => number | null;
  /** x where the line bends, so the corners are drawn exactly */
  breaks: number[];
  refs: { x: number; y: number; label: string }[];
  /** Also draw y = x dashed: the value without the offset (DHT22) */
  identity?: boolean;
  /** Axis title, and how x is written when pointing at the chart */
  xTitle: string;
  xName: string;
  xUnit: string;
  xStep: number;
  /** x of a raw number: the raw number itself, or the DHT22's own reading (raw / 10) */
  xOf: (raw: number) => number;
};

export type Model = {
  /** The value of a raw number, as the ESP32 computes it */
  value: (raw: number) => number | null;
  /** The worked conversion of a raw number. null: no raw number, the numbers become -- */
  steps: (raw: number | null) => Step[];
  /** The chart; the DHT22 charts are drawn around the newest reading */
  chart: (raw: number | null) => CalChart;
};

type Cal = NonNullable<SensorInfo['calibration']>;
/** The first of the names that holds a number: firmware v9 writes raw_dry, B and offset, older lists dry_raw, b and offset_c. */
const get = (cal: Cal, ...keys: string[]) => {
  for (const key of keys) {
    const v = cal[key];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
};

const ADC_MAX = 4095, VREF = 3.3, R_FIXED = 10_000;
const NONE = '--';
const clamp100 = (v: number) => Math.min(100, Math.max(0, v));
/** 2 decimals, with a real minus sign */
const fix = (v: number, d: number) => v.toFixed(d).replace(/^-(?=.*[1-9])/, '−').replace(/^-/, '');
const plus = (v: number, d: number) => `${v < 0 ? '−' : '+'} ${Math.abs(v).toFixed(d)}`;
const kept = (x: number, v: number, d: number, unit: string) => (x === v ? `${fix(v, d)} ${unit}` : `${fix(x, d)}, kept at ${fix(v, d)} ${unit}`);

const ADC_AXIS = { x: [0, ADC_MAX] as [number, number], xTitle: 'Raw number (ADC count)', xName: 'Raw', xUnit: '', xStep: 1, xOf: (raw: number) => raw };

/** Soil and tank: a straight line through two reference points, kept between 0 and 100 %. */
function twoPoint(zeroRaw: number, fullRaw: number, digits: number, labels: [string, string]): Model | null {
  // Like the ESP32: less than 200 between the points is not a calibration
  if (Math.abs(fullRaw - zeroRaw) <= 200) return null;
  const pct = (raw: number) => ((raw - zeroRaw) * 100) / (fullRaw - zeroRaw);
  // Soil: (dry - raw) / (dry - wet); tank: (raw - empty) / (full - empty). Both are pct() above.
  const soilLike = fullRaw < zeroRaw;
  return {
    value: (raw) => clamp100(pct(raw)),
    steps: (raw) => {
      const r = raw == null ? NONE : String(raw);
      const expr = soilLike ? `(${zeroRaw} − ${r}) × 100 / (${zeroRaw} − ${fullRaw})` : `(${r} − ${zeroRaw}) × 100 / (${fullRaw} − ${zeroRaw})`;
      if (raw == null) return [{ expr, result: `${NONE} %` }];
      const x = pct(raw);
      return [{ expr, result: kept(x, clamp100(x), digits, '%') }];
    },
    chart: () => ({
      ...ADC_AXIS,
      y: [0, 100],
      f: (raw) => clamp100(pct(raw)),
      breaks: [zeroRaw, fullRaw],
      refs: [{ x: zeroRaw, y: 0, label: labels[0] }, { x: fullRaw, y: 100, label: labels[1] }],
    }),
  };
}

/** Light: voltage divider with 10 kOhm, then the power law of the LDR (slope m, b). */
function ldr(m: number, b: number, refLux: number | null, refRaw: number | null): Model {
  const lux = (raw: number) => {
    let v = (raw * VREF) / ADC_MAX;
    if (v < 0.01) return 0;
    if (v > 3.29) v = 3.29;
    const r = (R_FIXED * (VREF - v)) / v;
    return 10 ** ((Math.log10(r) - b) / m);
  };
  return {
    value: lux,
    steps: (raw) => {
      if (raw == null) {
        return [
          { expr: `V = ${NONE} × 3.3 / 4095`, result: `${NONE} V` },
          { expr: 'R = 10000 × (3.3 − V) / V', result: `${NONE} Ω` },
          { expr: `lux = 10^((log10 R − ${fix(b, 3)}) / ${fix(m, 2)})`, result: `${NONE} lux` },
        ];
      }
      const v0 = (raw * VREF) / ADC_MAX;
      const first = { expr: `V = ${raw} × 3.3 / 4095`, result: v0 > 3.29 ? `${v0.toFixed(3)}, kept at 3.290 V` : `${v0.toFixed(3)} V` };
      if (v0 < 0.01) {
        return [first, { expr: 'Below 0.01 V: too dark to measure', result: `${NONE} Ω` }, { expr: 'The ESP32 then sends 0 lux', result: '0 lux' }];
      }
      const v = Math.min(v0, 3.29);
      const r = (R_FIXED * (VREF - v)) / v;
      return [
        first,
        { expr: `R = 10000 × (3.3 − ${v.toFixed(3)}) / ${v.toFixed(3)}`, result: `${r.toFixed(0)} Ω` },
        { expr: `lux = 10^((log10 ${r.toFixed(0)} − ${fix(b, 3)}) / ${fix(m, 2)})`, result: `${lux(raw).toFixed(0)} lux` },
      ];
    },
    chart: () => ({
      ...ADC_AXIS,
      y: [0.1, 100_000],
      log: true,
      f: (raw) => (lux(raw) > 0 ? lux(raw) : null),
      breaks: [],
      refs: refLux != null && refRaw != null ? [{ x: refRaw, y: refLux, label: 'Lux meter' }] : [],
    }),
  };
}

/** DHT22: its own reading (tenths) plus the offset found against a reference instrument. */
function offset(off: number, unit: '°C' | '%', ref: number | null, sens: number | null, refName: string): Model {
  const hum = unit === '%';
  const corrected = (x: number) => (hum ? clamp100(x + off) : x + off);
  return {
    value: (raw) => corrected(raw / 10),
    steps: (raw) => {
      const expr = `${raw == null ? NONE : raw} / 10 ${plus(off, 2)}`;
      if (raw == null) return [{ expr, result: `${NONE} ${unit}` }];
      const x = raw / 10 + off;
      return [{ expr, result: kept(x, corrected(raw / 10), 1, unit) }];
    },
    chart: (raw) => {
      // Around the newest reading, wide enough for the reference point too
      const half = hum ? 10 : 6;
      let c = Math.round(raw != null ? raw / 10 : sens ?? (hum ? 60 : 25));
      if (hum) c = Math.min(100 - half, Math.max(half, c));
      const x: [number, number] = [c - half, c + half];
      if (sens != null) { x[0] = Math.min(x[0], Math.floor(sens - 1)); x[1] = Math.max(x[1], Math.ceil(sens + 1)); }
      if (hum) { x[0] = Math.max(0, x[0]); x[1] = Math.min(100, x[1]); }
      let y: [number, number] = [Math.floor(x[0] + Math.min(0, off)), Math.ceil(x[1] + Math.max(0, off))];
      if (hum) y = [Math.max(0, y[0]), Math.min(100, y[1])];
      return {
        x, y, f: corrected, breaks: [], identity: true,
        refs: ref != null && sens != null ? [{ x: sens, y: ref, label: refName }] : [],
        xTitle: `DHT22 reading (${unit})`, xName: 'DHT22', xUnit: unit, xStep: 0.1, xOf: (r) => r / 10,
      };
    },
  };
}

/** The conversion of one sensor, or null while the ESP32 has not listed it or it is not calibrated. */
export function modelOf(k: SensorKey, info?: SensorInfo): Model | null {
  const cal = info?.calibration;
  if (!cal) return null;
  switch (k) {
    case 'soilPct': {
      const dry = get(cal, 'dry_raw', 'raw_dry'), wet = get(cal, 'wet_raw', 'raw_wet');
      return dry == null || wet == null ? null : twoPoint(dry, wet, 1, ['Dry air', 'Water']);
    }
    case 'tankPct': {
      const empty = get(cal, 'empty_raw', 'raw_empty'), full = get(cal, 'full_raw', 'raw_full');
      return empty == null || full == null ? null : twoPoint(empty, full, 0, ['Dry', 'In water']);
    }
    case 'lightLux': {
      const m = get(cal, 'm'), b = get(cal, 'b', 'B');
      return m == null || b == null || m === 0 ? null : ldr(m, b, get(cal, 'reference_lux'), get(cal, 'raw_at_reference'));
    }
    case 'tempC': {
      const off = get(cal, 'offset_c', 'offset');
      return off == null ? null : offset(off, '°C', get(cal, 'reference_c'), get(cal, 'sensor_c'), 'Thermometer');
    }
    case 'humPct': {
      const off = get(cal, 'offset_pct', 'offset');
      return off == null ? null : offset(off, '%', get(cal, 'reference_pct'), get(cal, 'sensor_pct'), 'Hygrometer');
    }
  }
}

/**
 * Does the value the ESP32 sent follow from its raw number? The ESP32 rounds with float numbers and sends the
 * offsets with 2 decimals, so one step in the last decimal is allowed; light (a power law) within 1 %.
 */
export function agrees(k: SensorKey, computed: number, sent: number, digits: number) {
  if (computed.toFixed(digits) === sent.toFixed(digits)) return true;
  const diff = Math.abs(computed - sent);
  return diff <= 1.5 * 10 ** -digits || (k === 'lightLux' && diff <= Math.max(1, Math.abs(sent) * 0.01));
}
