'use client';
import type { Config, Reading } from '@/lib/api';
import { num } from '@/lib/format';
import { SENSOR } from '@/lib/sensors';

const PLANTS = [300, 410, 520, 630];
type Stress = 0 | 1 | 2; // fine, thirsty, critical

/** Mixes two hex colours, t from 0 to 1. */
function mix(a: string, b: string, t: number) {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}

function Plant({ x, stress }: { x: number; stress: Stress }) {
  const leaf = ['#3f9b3c', '#9cab3b', '#b9933c'][stress];
  const shade = ['#2c7a2e', '#7d8b2a', '#94732a'][stress];
  const tilt = [0, 34, 62][stress]; // leaves hang lower when the soil is dry
  const leaves = [
    { y: -16, a: 30 - tilt, flip: true, s: 1 },
    { y: -22, a: 30 - tilt, flip: false, s: 1 },
    { y: -38, a: 42 - tilt, flip: true, s: 0.85 },
    { y: -44, a: 42 - tilt, flip: false, s: 0.85 },
    { y: -54, a: 70 - tilt, flip: false, s: 0.6 },
  ];
  return (
    <g transform={`translate(${x} 212)`}>
      <ellipse cx="4" cy="2" rx="26" ry="4" opacity="0.14" />
      <path d="M0 0 C 2 -20 -2 -38 0 -56" stroke={shade} strokeWidth="3.5" fill="none" strokeLinecap="round" />
      {leaves.map((l, i) => (
        <g key={i} transform={`translate(0 ${l.y}) scale(${l.flip ? -l.s : l.s} ${l.s}) rotate(${-l.a})`}>
          <path d="M0 0 C 9 -10 26 -10 36 0 C 26 8 9 8 0 0 Z" fill={leaf} />
          <path d="M0 0 C 9 8 26 8 36 0 Z" fill={shade} opacity="0.55" />
        </g>
      ))}
    </g>
  );
}

/** Colour of the deep soil: darker when wetter. The moisture scale continues the picture with it. */
export function earth(reading: Reading, live: boolean) {
  return mix('#8d6440', '#33210f', !live || reading.sensorFault || reading.soilPct == null ? 0.4 : reading.soilPct / 100);
}

/** The field as a picture: sky from the light sensor, tank level, pump, drip line, and crops that wilt when dry. */
export function FieldView({ reading, config, running, live }: { reading: Reading; config: Config; running: boolean; live: boolean }) {
  const soil = reading.sensorFault ? null : reading.soilPct;
  const tank = reading.tankPct;
  const light = live ? (reading.lightLux ?? 0) : config.lux_bright; // no data must not look like night
  const taken = new Date(reading.ts);
  const phase = light < 50 ? 'night' : light < config.lux_dim ? 'dusk' : 'day';
  const sky = { day: ['#6fbcea', '#d3ecfb'], dusk: ['#ee9f74', '#fbdcbc'], night: ['#0c1832', '#2b3e6b'] }[phase];
  const hills = { day: ['#a9d290', '#84bd6c'], dusk: ['#b5ab74', '#8a9a58'], night: ['#264638', '#1b3429'] }[phase];
  const part = live ? Math.min(1, Math.max(0, (taken.getHours() + taken.getMinutes() / 60 - 6) / 12)) : 0.5; // of the day, 6 to 18 h
  const sun = { x: 190 + 520 * part, y: 150 - 105 * Math.sin(Math.PI * part) };
  const wet = !live || soil == null ? 0.4 : soil / 100;
  const stress: Stress = !live || soil == null || soil >= config.soil_start ? 0 : soil > config.soil_critical ? 1 : 2;
  const level = 212 - ((tank ?? 0) / 100) * 102;
  const tankEmpty = live && tank != null && tank < config.tank_empty;

  return (
    <svg viewBox="0 0 800 284" className="block h-auto w-full" role="img"
      aria-label={`Soil ${num(reading.soilPct, SENSOR.soilPct.digits)} %, tank ${num(tank)} %, pump ${running ? 'running' : 'off'}`}>
      <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop stopColor={sky[0]} /><stop offset="1" stopColor={sky[1]} /></linearGradient>
        <linearGradient id="water"><stop stopColor="#55a8f4" /><stop offset="1" stopColor="#1f6fc9" /></linearGradient>
        <linearGradient id="metal"><stop stopColor="#eef2f5" /><stop offset="0.6" stopColor="#cbd5dc" /><stop offset="1" stopColor="#9aa9b3" /></linearGradient>
        <linearGradient id="earth" x2="0" y2="1">
          <stop stopColor={mix('#c99b68', '#62432a', wet)} />
          <stop offset="1" stopColor={earth(reading, live)} />
        </linearGradient>
        <clipPath id="inside"><rect x="42" y="102" width="86" height="110" rx="8" /></clipPath>
      </defs>

      <rect width="800" height="216" fill="url(#sky)" />
      {phase === 'night' ? (
        <g fill="#fff">
          {[[190, 44], [270, 84], [350, 30], [450, 66], [540, 28], [730, 84], [600, 104]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.6" opacity="0.8" />)}
          <path d="M668 40 a24 24 0 1 0 22 34 a19 19 0 1 1 -22 -34 Z" fill="#f6f1d8" />
        </g>
      ) : (
        <g fill={phase === 'day' ? '#ffd23f' : '#ffb54a'}>
          <circle cx={sun.x} cy={sun.y} r="48" opacity="0.28" />
          <circle cx={sun.x} cy={sun.y} r="25" />
        </g>
      )}
      <path d="M0 168 C 120 128 250 150 360 160 S 620 118 800 150 V216 H0 Z" fill={hills[0]} />
      <path d="M0 196 C 170 170 320 192 480 186 S 700 168 800 186 V216 H0 Z" fill={hills[1]} />

      <rect y="212" width="800" height="73" fill="url(#earth)" />
      <path d="M0 250 C 200 244 400 258 800 246" fill="none" stroke="#000" strokeOpacity="0.08" strokeWidth="9" />
      <path d="M0 211 Q 100 206 200 211 T 400 210 T 600 211 T 800 209 V218 H0 Z" fill={stress === 2 ? '#a7a34a' : '#5d9e3e'} />
      {running && PLANTS.map((x) => <ellipse key={x} cx={x - 12} cy="230" rx="30" ry="11" opacity="0.28" />)}

      {/* tank */}
      <ellipse cx="90" cy="215" rx="56" ry="6" opacity="0.16" />
      <rect x="40" y="96" width="90" height="118" rx="10" fill="url(#metal)" />
      <g clipPath="url(#inside)">
        <rect x="42" y={level} width="86" height="112" fill="url(#water)" />
        <path d={`M42 ${level} q 21 -4 43 0 t 43 0`} stroke="#c9e6ff" strokeWidth="2" fill="none" />
      </g>
      <rect x="51" y="110" width="6" height="92" rx="3" fill="#fff" opacity="0.4" />
      <rect x="40" y="96" width="90" height="118" rx="10" fill="none" stroke={tankEmpty ? 'var(--critical)' : '#7f8f9a'} strokeWidth={tankEmpty ? 4 : 1.5} />
      <ellipse cx="85" cy="96" rx="45" ry="7" fill="#e3eaee" stroke="#7f8f9a" strokeWidth="1.5" />

      {/* pump and drip line */}
      <path d="M130 204 H150 M198 206 H690" stroke="#26322c" strokeWidth="6" strokeLinecap="round" />
      <rect x="148" y="182" width="52" height="32" rx="7" fill="#3c4a43" />
      <rect x="148" y="182" width="52" height="9" rx="4.5" fill="#5b6c62" />
      {running && <circle cx="187" cy="203" r="5" fill="#3fe06a" className="pulse" />}
      <circle cx="187" cy="203" r="5" fill={running ? '#3fe06a' : '#7d8c84'} />
      {running && <path d="M198 206 H690" stroke="#6cb8ff" strokeWidth="2.5" strokeDasharray="8 16" className="flow" />}
      {PLANTS.map((x) => (
        <g key={x}>
          <Plant x={x} stress={stress} />
          <rect x={x - 16} y="203" width="8" height="9" rx="2" fill="#26322c" />
          {running && [0, 0.35, 0.7].map((d) => (
            <circle key={d} cx={x - 12} cy="214" r="3" fill="#6cb8ff" className="drop" style={{ animationDelay: `${d}s` }} />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** The soil value on a 0–100 scale, with the limits the ESP32 works with. */
export function SoilScale({ reading, config, live }: { reading: Reading; config: Config; live: boolean }) {
  const soil = reading.soilPct;
  const zones = [
    { to: config.soil_critical, color: 'var(--critical)', name: 'Critical' },
    { to: config.soil_start, color: 'var(--warning)', name: 'Dry' },
    { to: config.soil_wet, color: 'var(--good)', name: 'Good' },
    { to: 100, color: 'var(--soil)', name: 'Wet' },
  ];
  const zone = !live ? 'No data' : reading.sensorFault ? 'Sensor fault' : soil == null ? 'Not calibrated' : (zones.find((z) => soil < z.to) ?? zones[3]).name;
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-4">
        <p>
          <span className="block text-[15px] font-medium">Soil moisture</span>
          <span className="text-[clamp(44px,6vw,60px)] font-semibold leading-none">{num(soil, SENSOR.soilPct.digits)}<span className="text-[0.5em]"> %</span></span>
        </p>
        <p className="pb-1 text-[15px] sm:text-right">
          <strong className="block text-lg">{zone}</strong>
          Waters below {num(config.soil_start)} %, stops at {num(config.soil_stop)} %
        </p>
      </div>
      <div className="relative mt-3">
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
          {zones.map((z, i) => <span key={z.name} title={z.name} style={{ width: `${z.to - (zones[i - 1]?.to ?? 0)}%`, background: z.color }} />)}
        </div>
        {soil != null && <span className="absolute -top-1.5 h-[22px] w-2 -translate-x-1/2 rounded-full bg-white ring-2 ring-black/70" style={{ left: `${soil}%` }} />}
      </div>
      <div className="relative mt-1.5 h-5 text-[13px] tnum" aria-hidden>
        {[0, config.soil_critical, config.soil_start, config.soil_wet, 100].map((v, i, all) => (
          <span key={i} className="absolute" style={{ left: `${v}%`, transform: `translateX(${i === 0 ? 0 : i === all.length - 1 ? -100 : -50}%)` }}>{num(v)}</span>
        ))}
      </div>
    </div>
  );
}
