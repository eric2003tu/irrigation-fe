'use client';
import { Clock, Database, Tag, Timer } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { pick, scaleOf } from '@/components/all-sensors-chart';
import { CalibrationChart } from '@/components/calibration-chart';
import { StatCard } from '@/components/stat-card';
import { TimeChart } from '@/components/time-chart';
import { Code, Key, KeepHeight, PageHeader, Segmented, StatusIcon, cx, levelInk, type Level } from '@/components/ui';
import type { Reading, SensorInfo, SeriesPoint } from '@/lib/api';
import { agrees, modelOf } from '@/lib/conversion';
import { useDevice, type Link } from '@/lib/device';
import { ago, duration, num, stamp } from '@/lib/format';
import { useHistory, useLatest, useNow, useSensors, useSummary } from '@/lib/hooks';
import { useFresh, useRecent } from '@/lib/stream';
import { SENSOR, SENSOR_KEYS, type SensorKey } from '@/lib/sensors';
import { niceScale, type Point } from '@/lib/series';

/** The assignment asks for at least this many readings. */
const GOAL = 10_000;

/** points: at most this many readings per graph when the period holds more than 3000. */
const PERIODS = [
  { id: '10m', label: '10 min', ms: 10 * 60_000, words: 'the last 10 minutes', points: 3000 },
  { id: '1h', label: '1 hour', ms: 3600_000, words: 'the last hour', points: 3600 },
  { id: '24h', label: '24 hours', ms: 24 * 3600_000, words: 'the last 24 hours', points: 720 },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'];

/** The reference values the ESP32 sends with its sensor list, in words. */
const CAL_LABEL: Record<string, string> = {
  reference_c: 'Reference thermometer read (°C)',
  sensor_c: 'DHT22 read at the same time (°C)',
  offset_c: 'Offset added to every value (°C)',
  reference_pct: 'Reference humidity (%)',
  sensor_pct: 'DHT22 read at the same time (%)',
  offset_pct: 'Offset added to every value (%)',
  dry_raw: 'Raw in dry air = 0 %',
  wet_raw: 'Raw in water up to its line = 100 %',
  empty_raw: 'Raw with the stripes dry = 0 %',
  full_raw: 'Raw with the stripes in water = 100 %',
  reference_lux: 'Reference lux meter read (lux)',
  raw_at_reference: 'Raw at that moment',
  m: 'Slope m (GL5528 datasheet)',
  b: 'b (moved to match the reference)',
  // Names of firmware v9
  offset: 'Offset added to every value',
  raw_dry: 'Raw in dry air = 0 %',
  raw_wet: 'Raw in water up to its line = 100 %',
  raw_empty: 'Raw with the probe dry = 0 %',
  raw_full: 'Raw with the traces in water = 100 %',
  B: 'B (GL5528 datasheet)',
};
const ORDER = Object.keys(CAL_LABEL);
// Said by the labels above already
const SKIP = new Set(['method', 'source', 'reference', 'dry_ref', 'wet_ref', 'empty_ref', 'full_ref', 'dry_ref_pct', 'wet_ref_pct', 'empty_ref_pct', 'full_ref_pct']);

function References({ calibration }: { calibration: SensorInfo['calibration'] }) {
  const entries = Object.entries(calibration ?? {})
    .filter(([k]) => !SKIP.has(k))
    .sort(([a], [b]) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  // Firmware v9 says in words what the calibration rests on
  const reference = calibration?.reference;
  if (!entries.length && !reference) return <p className="text-[15px] text-muted">--</p>;
  return (
    <>
      {entries.length > 0 && (
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-[15px]">
          {entries.map(([k, v]) => [
            <dt key={k} className="text-muted">{CAL_LABEL[k] ?? k}</dt>,
            <dd key={`${k}-v`} className="text-right font-semibold tnum">{v ?? '--'}</dd>,
          ])}
        </dl>
      )}
      {reference != null && <p className="mt-2 text-[15px]"><span className="text-muted">Reference: </span>{reference}</p>}
    </>
  );
}

/** Low, high, average and standard deviation, counting every reading. */
function spread(values: number[]) {
  if (!values.length) return null;
  let lo = Infinity, hi = -Infinity, sum = 0;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; sum += v; }
  const avg = sum / values.length;
  let sq = 0;
  for (const v of values) sq += (v - avg) ** 2;
  return { n: values.length, lo, hi, avg, sd: Math.sqrt(sq / values.length) };
}

function Pill({ level, children }: { level: Level; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-sm font-semibold', levelInk(level))}>
      <StatusIcon level={level} className="!size-4" />
      {children}
    </span>
  );
}

function statusOf(k: SensorKey, reading: Reading, hasReading: boolean, online: boolean, link: Link): { level: Level; text: string } {
  if (link === 'down') return { level: 'info', text: 'No data' };
  if (!hasReading) return { level: 'info', text: 'No reading yet' };
  if (!online) return { level: 'warning', text: 'Not sending' };
  if (k === 'soilPct' && reading.sensorFault) return { level: 'critical', text: 'Sensor fault' };
  if (reading[k] == null) return { level: 'warning', text: 'No value' };
  return { level: 'good', text: 'Sending' };
}

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 text-[15px] font-semibold">{children}</h3>;
}

/** The readings of the chosen period, the same for every sensor. */
type Period = { rows: SeriesPoint[]; w0: number; w1: number; live: boolean; gapMs: number; words: string; points: number; note: string };

type CardProps = { k: SensorKey; info?: SensorInfo; reading: Reading; hasReading: boolean; online: boolean; link: Link; now: number; period: Period };

function SensorCard({ k, info, reading, hasReading, online, link, now, period }: CardProps) {
  const { label, unit, digits, color, raw: rawKey } = SENSOR[k];
  const raw = reading[rawKey];
  const value = reading[k];
  const status = statusOf(k, reading, hasReading, online, link);
  const model = modelOf(k, info);
  const cal = info?.calibration ?? null;
  const source = cal?.source ? String(cal.source) : null;

  // The graph: every reading of the period, or one real reading per time slot
  const { rows, w0, w1, live, gapMs } = period;
  // Up to 3000 readings every one is drawn (slots of 0.1 s), else at most period.points
  const max = rows.length <= 3000 ? Math.ceil((w1 - w0) / 100) : period.points;
  const values = useMemo(() => rows.map((r) => r[k]).filter((v): v is number => v != null), [rows, k]);
  const st = live ? spread(values) : { n: 0, lo: 0, hi: 0, avg: 0, sd: 0 };
  const points: Point[] = useMemo(
    () => (live
      ? pick(rows, w0, w1, gapMs, max).map(({ t, row }) => ({ t, v: row ? row[k] : null, raw: row?.[rawKey] ?? null, fault: k === 'soilPct' && !!row?.sensorFault }))
      : [{ t: w0, v: 0, raw: 0 }, { t: w1, v: 0, raw: 0 }]),
    [live, rows, w0, w1, gapMs, max, k, rawKey],
  );
  const { domain, ticks } = niceScale(...scaleOf(k, live ? values : [], 'fit'), 4);
  const drawn = points.filter((p) => p.v != null).length;
  const caption = !live ? period.note
    : !st ? `No value in ${period.words}.`
    : drawn >= st.n ? `${st.n} readings in ${period.words}, every one drawn.`
    : `${st.n} readings in ${period.words}. ${drawn} drawn: the newest real reading of every ${duration((w1 - w0) / max / 1000)}.`;

  // The conversion of the newest raw number, and whether it gives the value the ESP32 sent
  const workRaw = hasReading ? raw : null;
  const computed = model && workRaw != null ? model.value(workRaw) : null;
  const check: { level: Level; text: string } = !hasReading ? { level: 'info', text: link === 'down' ? 'No data from the backend' : 'No reading yet' }
    : raw == null ? { level: 'info', text: 'This reading came without a raw number' }
    : value == null ? { level: 'info', text: 'The ESP32 sent no value (--)' }
    : computed == null ? { level: 'info', text: 'Cannot be worked out: not calibrated' }
    : agrees(k, computed, value, digits) ? { level: 'good', text: 'Same as the value the ESP32 sent' }
    : { level: 'warning', text: `Differs: the ESP32 sent ${num(value, digits)} ${unit}. Its reference values may have changed after this reading.` };
  const chart = model?.chart(workRaw);
  const onLine = model && chart && workRaw != null && computed != null ? { x: chart.xOf(workRaw), y: computed } : null;

  const stat = (name: string, v: number | null | undefined, d: number, title?: string) => [
    <dt key={name} className="text-muted" title={title}>{name}</dt>,
    <dd key={`${name}-v`} className="text-right tnum"><strong>{v == null ? '--' : num(v, d)}</strong> {name === 'Readings' ? '' : unit}</dd>,
  ];

  return (
    <section className="rounded-2xl border border-line bg-panel p-4 sm:p-5" aria-label={label}>
      <header className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-2 text-[19px] font-semibold"><Key color={color} />{info?.name ?? label}</h2>
        <span className="rounded-lg border border-line bg-panel-2 px-2.5 py-1 font-mono text-sm font-semibold" title="Sensor id">{info?.id ?? 'no id yet'}</span>
        <Pill level={status.level}>{status.text}</Pill>
        <p className="w-full text-[15px] text-muted lg:ml-auto lg:w-auto">{info ? `${info.model} · ${info.pin}` : 'Model and pin arrive with the sensor list'}</p>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <Heading>{label} over {period.words}</Heading>
          <TimeChart data={points} name={label} color={color} unit={unit} digits={digits} from={w0} to={w1} domain={domain} yTicks={ticks} height={250} />
          <p className="mt-1 min-h-[3em] text-[13px] text-muted sm:min-h-[1.5em]">{caption}</p>
        </div>

        <div className="grid content-start gap-4 border-t border-line pt-4 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
          <div>
            <Heading>Now</Heading>
            <p className="tnum"><span className="text-[34px] font-semibold leading-none">{num(value, digits)}</span> <span className="text-muted">{unit}</span></p>
            <p className="mt-2 text-[15px] tnum"><span className="text-muted">Raw number</span> <strong>{num(raw)}</strong></p>
            <p className="text-[13px] text-muted">{info?.raw_unit ?? SENSOR[k].rawUnit}</p>
            <p className="mt-1 text-[13px] text-muted tnum">{hasReading ? `${stamp(reading.ts)} · ${ago(reading.ts, now)}` : '--'}</p>
          </div>
          <div>
            <Heading>In {period.words}</Heading>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-[15px]">
              {stat('Low', st?.lo, digits)}
              {stat('High', st?.hi, digits)}
              {stat('Average', st?.avg, digits + 1)}
              {stat('Spread (σ)', st?.sd, digits + 1, 'Standard deviation: how far the readings lie from their average. With nothing changing, it is the noise of the sensor.')}
              {stat('Readings', st?.n, 0)}
            </dl>
          </div>
        </div>
      </div>

      {!info ? (
        <p className="mt-4 flex items-start gap-2 border-t border-line pt-4 text-[15px] text-muted">
          <StatusIcon level="info" className="mt-0.5" />
          The id, the formula, the worked conversion of the raw number and the calibration line of this sensor appear here
          when the ESP32 sends its sensor list (firmware v9).
        </p>
      ) : (
        <div className="mt-5 grid gap-5 border-t border-line pt-5 lg:grid-cols-2">
          <div className="min-w-0">
            <Heading>From raw number to value</Heading>
            <p className="text-[15px]"><Code>{info?.formula ?? '--'}</Code></p>
            {model ? (
              <>
                <p className="mb-1.5 mt-3 text-[13px] text-muted">Worked out with the newest raw number</p>
                <div className="grid gap-1.5">
                  {model.steps(workRaw).map((s) => (
                    <div key={s.expr} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg bg-panel-2 px-3 py-2 text-[15px]">
                      <code className="min-w-0 [overflow-wrap:anywhere]">{s.expr}</code>
                      <span className="ml-auto tnum">= <strong>{s.result}</strong></span>
                    </div>
                  ))}
                </div>
                <p className={cx('mt-2.5 flex items-center gap-1.5 text-sm font-semibold', levelInk(check.level))}>
                  <StatusIcon level={check.level} className="!size-4" />{check.text}
                </p>
              </>
            ) : (
              <p className="mt-3 text-[15px] text-muted">
                Not calibrated, so the ESP32 sends no value yet.
              </p>
            )}
          </div>

          <div className="min-w-0 border-t border-line pt-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            <Heading>Calibration</Heading>
            <p className="mb-2 text-[15px] text-muted">
              {cal?.method ? `${String(cal.method).charAt(0).toUpperCase()}${String(cal.method).slice(1)}. ` : ''}
              {info?.calibrated_at ? `Calibrated ${stamp(info.calibrated_at)}.` : source?.startsWith('built-in') ? `Values built into the firmware${source.slice(8)}.` : source ? 'Calibrated while the ESP32 had no clock.' : ''}
            </p>
            {model && chart ? (
              <CalibrationChart chart={chart} color={color} unit={unit} yTitle={label} digits={digits} now={onLine} />
            ) : (
              <div className="grid h-[220px] place-items-center rounded-xl border border-dashed border-line px-6 text-center text-[15px] text-muted">
                Not calibrated yet.
              </div>
            )}
            <div className="mt-3"><References calibration={cal} /></div>
          </div>
        </div>
      )}
    </section>
  );
}

/** The readings from a time on: the rows are sorted by time. */
function since(rows: SeriesPoint[], from: number) {
  const cut = new Date(from).toISOString();
  let lo = 0, hi = rows.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].ts < cut) lo = mid + 1; else hi = mid; }
  return rows.slice(lo);
}

export default function SensorsView() {
  const { link } = useDevice();
  const list = useSensors();
  const { summary, live } = useSummary();
  const { reading, live: hasReading } = useLatest();
  const history = useHistory('24h');
  const recent = useRecent();
  const fresh = useFresh();
  const now = useNow(5_000);
  const [periodId, setPeriodId] = useState<PeriodId>('10m');
  const byKind = (k: SensorKey) => list?.find((s) => s.kind === SENSOR[k].kind);

  // Every reading of the last 24 hours, and the ones the stream brought since (every second)
  const rows = useMemo(() => {
    if (!history.live) return [];
    const last = history.rows[history.rows.length - 1]?.ts ?? '';
    const newer = recent.filter((r) => r.ts > last);
    return newer.length ? [...history.rows, ...newer] : history.rows;
  }, [history.live, history.rows, recent]);
  const end = Math.max(now, rows.length ? new Date(rows[rows.length - 1].ts).getTime() : 0);
  const p = PERIODS.find((x) => x.id === periodId)!;
  const inPeriod = useMemo(() => since(rows, end - p.ms), [rows, end, p.ms]);
  const period: Period = {
    rows: inPeriod, w0: end - p.ms, w1: end, live: history.live, gapMs: history.gapMs, words: p.words, points: p.points,
    note: link === 'down' ? 'No data from the backend.' : 'Loading the readings…',
  };

  // How fast readings arrive, and how long until the goal at that speed
  const last10 = useMemo(() => since(rows, end - 10 * 60_000), [rows, end]);
  const gaps = last10.slice(1).map((r, i) => new Date(r.ts).getTime() - new Date(last10[i].ts).getTime()).sort((a, b) => a - b);
  const every = gaps.length ? gaps[gaps.length >> 1] / 1000 : null;
  const withRawRows = last10.filter((r) => SENSOR_KEYS.some((k) => r[SENSOR[k].raw] != null));
  const span = withRawRows.length > 1 ? (new Date(withRawRows.at(-1)!.ts).getTime() - new Date(withRawRows[0].ts).getTime()) / 1000 : 0;
  const rate = span > 0 ? (withRawRows.length - 1) / span : 0;

  // The counts come every 15 s; the readings the stream brought since are added, so both move every second
  const sinceSummary = summary.last_ts ? recent.filter((r) => r.ts > summary.last_ts!) : [];
  const total = summary.total + sinceSummary.length;
  const newestTs = sinceSummary.length ? sinceSummary[sinceSummary.length - 1].ts : summary.last_ts;
  const { with_raw: withRaw } = summary;
  const left = Math.max(0, GOAL - withRaw.total);
  const eta = left && rate ? left / rate : null;

  const sub = link === 'down' || !live
    ? `No data from the backend, so every value shows 0.${list?.length ? ' The sensor descriptions are the last ones the ESP32 sent.' : ''}`
    : !list?.length ? 'The ESP32 has not listed its sensors yet, so ids, raw numbers and calibration lines are still missing. Firmware v9 lists them at every start.'
    : 'Each sensor has its own id. Every reading holds the raw number and the value of each sensor, all with the same time.';

  return (
    <div className="grid gap-4 lg:gap-5">
      <PageHeader title="Sensors" sub={sub}>
        <Segmented label="Period of the graphs" value={periodId} onChange={setPeriodId} options={PERIODS} />
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Database} color="var(--action)" label="Readings stored" value={total}
          footer={summary.first_ts ? `Since ${stamp(summary.first_ts)}` : '--'} />
        <StatCard icon={Tag} color="var(--action)" label="With sensor ids and raw numbers" value={withRaw.total} unit={`of ${GOAL}`}
          footer={(
            <span className="grid gap-1.5">
              <span className="block h-2 overflow-hidden rounded-full bg-panel-2" role="progressbar" aria-valuemin={0} aria-valuemax={GOAL} aria-valuenow={withRaw.total} aria-label="Readings with sensor ids and raw numbers">
                <span className="block h-full rounded-full bg-action" style={{ width: `${Math.min(100, (withRaw.total / GOAL) * 100)}%` }} />
              </span>
              {left ? `${left} more${eta ? ` · about ${duration(eta)} at this speed` : ''}` : `${GOAL} reached`}
            </span>
          )} />
        <StatCard icon={Timer} color="var(--action)" label="Time between readings" value={every != null ? every.toFixed(1) : link === 'down' ? '0.0' : '--'} unit="s"
          footer={`${last10.length} readings in the last 10 min`} />
        <StatCard icon={Clock} color="var(--action)" label="Newest reading" value={newestTs ? stamp(newestTs).slice(11) : '--'}
          footer={newestTs ? `${stamp(newestTs).slice(0, 10)} · ${ago(newestTs, now)}` : '--'} />
      </div>

      <KeepHeight>
        <div className="grid gap-4 lg:gap-5">
          {SENSOR_KEYS.map((k) => (
            <SensorCard key={k} k={k} info={byKind(k)} reading={reading} hasReading={hasReading} online={fresh} link={link} now={now} period={period} />
          ))}
        </div>
      </KeepHeight>
    </div>
  );
}
