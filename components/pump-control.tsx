'use client';
import { Droplets, Power, RotateCcw, Square } from 'lucide-react';
import { useState } from 'react';
import { send, type Config, type Mode, type PumpStatus, type Reading } from '@/lib/api';
import { ago, duration, num, time } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { REFUSED, SOURCE, STOP } from '@/lib/labels';
import { refresh } from '@/lib/live';
import { isRunning } from '@/lib/pump';
import { uncalibrated } from '@/lib/sensors';
import { Button, Card, Notice, cx } from './ui';

/** Why "Water now" would be refused, so the button can say it first. */
function blocked(reading: Reading, status: PumpStatus, config: Config, live: boolean) {
  if (!live) return 'The buttons work again when data arrives.';
  if (!status.online) return 'The ESP32 is offline, so it cannot start the pump.';
  if (reading.sensorFault) return 'The soil sensor has a fault, so the pump is locked.';
  if (reading.tankPct != null && reading.tankPct < config.tank_empty) return 'The tank is empty. Refill it first.';
  if (reading.soilPct != null && reading.soilPct > config.soil_wet) return `The soil is already above ${num(config.soil_wet)} %.`;
  return null;
}

export function PumpControl({ reading, status, config, live }: { reading: Reading; status: PumpStatus; config: Config; live: boolean }) {
  const now = useNow(1000);
  const [busy, setBusy] = useState<Mode>();
  const [error, setError] = useState<string>();

  async function set(mode: Mode) {
    setBusy(mode);
    setError(undefined);
    try {
      await send('POST', '/pump', { device_id: status.device_id, mode });
      await refresh(status.device_id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  const command = status.active_command;
  const running = live && isRunning(reading, status, config, now);
  const waiting = !running && status.mode === 'ON';
  const off = status.mode === 'OFF';
  const reason = blocked(reading, status, config, live);
  const elapsed = Math.max(0, Math.round((now - new Date(reading.ts).getTime()) / 1000));

  const view = !live
    ? { title: 'No data', text: 'The ESP32 keeps watering by its own rules.' }
    : running
    ? { title: 'Watering now', text: `${elapsed} s so far, at most ${num(config.max_pump_sec)} s.` }
    : waiting
      ? { title: 'Starting…', text: status.online ? 'Waiting for the ESP32. It asks for commands every 15 seconds.' : `The ESP32 is offline. This request ends at ${command?.expiresAt ? time(command.expiresAt) : 'its time limit'}.` }
      : off
        ? { title: 'Switched off', text: 'No watering, even when the soil is dry.' }
        : { title: 'Automatic', text: uncalibrated(reading).length ? 'Does not water by itself before the calibration.' : `Waters by itself below ${num(config.soil_start)} % soil moisture.` };

  const last = status.last_irrigation;
  const none = live ? '--' : '0.0'; // zeros only without the backend
  return (
    <Card className="flex flex-col">
      <div className="flex items-center gap-3">
        <span className={cx('grid size-12 shrink-0 place-items-center rounded-full', running || waiting ? 'bg-action text-action-ink' : off ? 'bg-panel-2 text-muted' : 'bg-nav text-nav-ink')}>
          {off ? <Power className="size-6" aria-hidden /> : <Droplets className="size-6" aria-hidden />}
        </span>
        <div>
          <h2 className="text-sm text-muted">Pump</h2>
          <p className="text-2xl font-semibold leading-tight" aria-live="polite">{view.title}</p>
        </div>
      </div>
      <p className="mt-3 text-muted">{view.text}</p>

      <div className="mt-4 grid gap-2">
        {running ? (
          <Button variant="danger" busy={busy === 'OFF'} onClick={() => set('OFF')}><Square className="size-4" aria-hidden />Stop and switch off</Button>
        ) : off ? (
          <Button variant="primary" busy={busy === 'AUTO'} onClick={() => set('AUTO')}><RotateCcw className="size-4" aria-hidden />Back to automatic</Button>
        ) : (
          <>
            <Button variant="primary" busy={busy === 'ON' || waiting} disabled={!!reason || !!busy} onClick={() => set('ON')}><Droplets className="size-4" aria-hidden />Water now</Button>
            <Button busy={busy === 'OFF'} disabled={!live || !!busy} onClick={() => set('OFF')}><Power className="size-4" aria-hidden />Switch off</Button>
          </>
        )}
      </div>
      {!running && !off && !waiting && (
        <p className="mt-2 text-sm text-muted">{reason ?? `Waters once, up to ${num(config.soil_wet)} % or ${num(config.max_pump_sec)} s.`}</p>
      )}

      {error && <div className="mt-3"><Notice level="critical" title="The command was not sent">{error}</Notice></div>}
      {command?.result === 'REFUSED' && !running && (
        <div className="mt-3">
          <Notice level="warning" title="The ESP32 did not water">
            At {time(command.consumedAt!)}: {REFUSED[command.reason ?? ''] ?? command.reason ?? 'no reason given'}.
          </Notice>
        </div>
      )}

      <div className="mt-auto pt-5">
        <div className="border-t border-line pt-4 text-[15px]">
          <p className="text-muted">Last watering</p>
          {last ? (
            <>
              <p className="font-semibold">{ago(last.startedAt, now)}, for {duration(last.durationSec)}</p>
              <p>Soil {num(last.soilBefore, 1)} → {num(last.soilAfter, 1)} %. {STOP[last.stopReason]}.</p>
              <p className="text-muted">Started by: {SOURCE[last.source]}</p>
            </>
          ) : (
            <>
              <p className="font-semibold">{live ? 'No run yet' : 'No data, 0 s'}</p>
              <p>Soil {none} → {none} %</p>
              <p className="text-muted">Started by: --</p>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
