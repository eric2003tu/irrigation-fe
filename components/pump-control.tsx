'use client';
import { Droplets, Power, RotateCcw, Square } from 'lucide-react';
import { useState } from 'react';
import { send, type Command, type Config, type Mode, type PumpStatus, type Reading } from '@/lib/api';
import { ago, duration, num, time } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { REFUSED, SOURCE, STOP } from '@/lib/labels';
import { refresh } from '@/lib/live';
import { isRunning, runStart } from '@/lib/pump';
import { useFresh, useRecent, useStream } from '@/lib/stream';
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

/** How long "Sending…" may last: the ESP32 asks for commands every 3 s, and its next reading follows. */
const CONFIRM_MS = 10_000;
const ASKS_MS = 3000;

type Pending = { mode: Mode; at: number; id: number; running: boolean };

/** Whether the ESP32 shows that it has the command: it took the ON, or a reading after the click shows it. */
function confirmed(p: Pending, reading: Reading, arrivedAt: number, status: PumpStatus) {
  const cmd = status.active_command;
  if (p.mode === 'ON' && cmd?.id === p.id && cmd.consumedAt) return true;
  if (arrivedAt <= p.at) return false;
  if (p.mode === 'ON') return reading.pumpOn;
  if (p.mode === 'OFF') return !reading.pumpOn && (p.running || arrivedAt >= p.at + ASKS_MS);
  return arrivedAt >= p.at + ASKS_MS; // AUTO changes nothing to see; by then the ESP32 has it
}

export function PumpControl({ reading, status, config, live }: { reading: Reading; status: PumpStatus; config: Config; live: boolean }) {
  const now = useNow(1000);
  const fresh = useFresh();
  const recent = useRecent();
  const { arrivedAt } = useStream();
  const [busy, setBusy] = useState<Mode>();
  const [pending, setPending] = useState<Pending>();
  const [error, setError] = useState<string>();

  const command = status.active_command;
  const running = live && isRunning(reading, status, config, now, fresh);

  // "Sending…" ends with the confirmation, or after CONFIRM_MS
  if (pending && (confirmed(pending, reading, arrivedAt, status) || now >= pending.at + CONFIRM_MS)) setPending(undefined);

  async function set(mode: Mode) {
    setBusy(mode);
    setError(undefined);
    try {
      const cmd = await send<Command>('POST', '/pump', { device_id: status.device_id, mode });
      setPending({ mode, at: Date.now(), id: cmd.id, running });
      void refresh(status.device_id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  const sending = busy ?? pending?.mode;
  const label = (mode: Mode, text: string) => (sending === mode ? 'Sending…' : text);
  const waiting = !running && status.mode === 'ON';
  const off = status.mode === 'OFF';
  const reason = blocked(reading, status, config, live);
  // The ESP32 took an ON, and no reading came since (a program that sends nothing while it waters)
  const tookAt = command?.mode === 'ON' && command.consumedAt && command.result !== 'REFUSED' ? new Date(command.consumedAt).getTime() : 0;
  const took = live && !running && tookAt > 0 && arrivedAt < tookAt + 1500 && now - tookAt < (config.max_pump_sec + 30) * 1000;
  const silent = Math.max(0, Math.round((now - Math.max(tookAt, arrivedAt)) / 1000)); // seconds without a reading since then
  const start = running ? runStart(recent) : undefined;
  const elapsed = start ? Math.max(0, Math.round((new Date(reading.ts).getTime() - new Date(start.ts).getTime() + now - arrivedAt) / 1000)) : 0;

  const view = !live
    ? { title: 'No data', text: 'The ESP32 keeps watering by its own rules.' }
    : running
    ? { title: 'Watering', text: `${elapsed} s so far, at most ${num(config.max_pump_sec)} s. Soil ${num(start?.soilPct, 1)} → ${num(reading.soilPct, 1)} %.` }
    : sending
      ? { title: 'Sending…', text: 'Sent. The ESP32 asks for commands every 3 s, and its next reading confirms it.' }
      : took
        ? { title: 'Taken by the ESP32', text: silent < 3 ? `It took the command at ${time(tookAt, true)}. Its next reading shows the pump.` : `It took the command at ${time(tookAt, true)} and has sent no reading for ${silent} s. The values come back when it sends again.` }
        : waiting
          ? { title: 'Waiting for the ESP32', text: status.online ? 'The command is ready. The ESP32 asks for commands every 3 seconds.' : `The ESP32 is offline. This request ends at ${command?.expiresAt ? time(command.expiresAt) : 'its time limit'}.` }
          : off
            ? { title: 'Switched off', text: 'No watering, even when the soil is dry.' }
            : { title: 'Automatic', text: uncalibrated(reading).length ? 'Does not water by itself before the calibration.' : `Waters by itself below ${num(config.soil_start)} % soil moisture.` };

  const last = status.last_irrigation;
  const none = live ? '--' : '0.0'; // zeros only without the backend
  return (
    <Card className="flex flex-col">
      <div className="flex items-center gap-3">
        <span className={cx('grid size-12 shrink-0 place-items-center rounded-full', running || waiting || took ? 'bg-action text-action-ink' : off ? 'bg-panel-2 text-muted' : 'bg-nav text-nav-ink')}>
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
          <Button variant="danger" busy={sending === 'OFF'} disabled={!!sending} onClick={() => set('OFF')}><Square className="size-4" aria-hidden />{label('OFF', 'Stop and switch off')}</Button>
        ) : off ? (
          <Button variant="primary" busy={sending === 'AUTO'} disabled={!!sending} onClick={() => set('AUTO')}><RotateCcw className="size-4" aria-hidden />{label('AUTO', 'Back to automatic')}</Button>
        ) : (
          <>
            <Button variant="primary" busy={sending === 'ON' || waiting} disabled={!!reason || !!sending} onClick={() => set('ON')}><Droplets className="size-4" aria-hidden />{label('ON', 'Water now')}</Button>
            <Button busy={sending === 'OFF'} disabled={!live || !!sending} onClick={() => set('OFF')}><Power className="size-4" aria-hidden />{label('OFF', 'Switch off')}</Button>
          </>
        )}
      </div>
      {!running && !off && !waiting && !sending && !took && (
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
