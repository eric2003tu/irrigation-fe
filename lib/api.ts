export type State = 'NO_ACTION' | 'IRRIGATE_SOON' | 'IRRIGATE_NOW' | 'LOCKED';
export type AlertType = 'TANK_EMPTY' | 'SOIL_CRITICAL' | 'SOIL_SENSOR_FAULT' | 'DHT_SENSOR_FAULT' | 'PUMP_NO_EFFECT' | 'DEVICE_OFFLINE';
export type Source = 'RULE' | 'MANUAL' | 'PREDICTION';
export type StopReason = 'TARGET_REACHED' | 'MAX_TIME' | 'TANK_EMPTY' | 'SENSOR_FAULT' | 'CANCELLED';
export type Mode = 'ON' | 'OFF' | 'AUTO';

export type Reading = {
  id: number; deviceId: string; ts: string;
  tempC: number | null; humPct: number | null; lightLux: number | null; soilPct: number | null; tankPct: number | null;
  pumpOn: boolean; state: State | null; sensorFault: boolean;
};

export type Config = {
  sample_sec: number; max_pump_sec: number; cooldown_min: number;
  soil_start: number; soil_stop: number; soil_critical: number; soil_wet: number;
  temp_hot: number; lux_bright: number; lux_dim: number; tank_empty: number;
};

export type Device = {
  id: string; name: string | null; last_seen: string | null; online: boolean;
  open_alerts: { id: number; type: AlertType; message: string; opened_at: string }[];
};

export type Command = {
  id: number; deviceId: string; mode: Mode; source: 'MANUAL' | 'PREDICTION';
  createdAt: string; expiresAt: string | null; consumedAt: string | null;
  result: 'STARTED' | 'REFUSED' | null; reason: string | null;
};

export type Irrigation = {
  id: number; deviceId: string; startedAt: string; durationSec: number; source: Source; commandId: number | null;
  soilBefore: number | null; soilAfter: number | null; stopReason: StopReason;
};

export type PumpStatus = {
  device_id: string; online: boolean; active_command: Command | null; mode: Mode;
  last_reported_pump_on: boolean | null; last_state: State | null; last_reading_at: string | null;
  last_irrigation: Irrigation | null;
};

export type Alert = { id: number; deviceId: string; type: AlertType; message: string; openedAt: string; resolvedAt: string | null };

export type SeriesPoint = Pick<Reading, 'ts' | 'tempC' | 'humPct' | 'lightLux' | 'soilPct' | 'tankPct' | 'sensorFault'>;
type Values = Pick<Reading, 'tempC' | 'humPct' | 'lightLux' | 'soilPct' | 'tankPct'>;
/** One real reading per step. total, min, avg and max count every reading. */
export type Series = { step_sec: number; total: number; min: Values; avg: Values; max: Values; points: SeriesPoint[] };

export type Prediction = { id: number; deviceId: string; createdAt: string; targetTs: string; horizonMin: number; soilPctPred: number; modelVersion: string };

export type Correlation = { from: string; to: string; samples: number; variables: string[]; matrix: Record<string, Record<string, number | null>> };

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function read(res: Response) {
  const body = await res.json().catch(() => null);
  if (res.ok) return body;
  const message = Array.isArray(body?.message) ? body.message.join('. ') : body?.message;
  throw new ApiError(message || `Request failed (${res.status})`, res.status);
}

/** Every request goes through this app's /api, which adds the API key on the server. */
export const fetcher = (url: string) => fetch(url, { cache: 'no-store' }).then(read);

export async function send<T>(method: 'POST' | 'PATCH', path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return read(res);
}

/** Query string without empty values. */
export function qs(params: Record<string, string | number | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') p.set(k, String(v));
  return p.toString();
}
