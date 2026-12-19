'use client';
import { Cpu, Database, MonitorSmartphone, Radio, Server, type LucideIcon } from 'lucide-react';
import useSWR from 'swr';
import type { ApiError, Reading } from '@/lib/api';
import { useDevice } from '@/lib/device';
import { ago, num } from '@/lib/format';
import { useConfig } from '@/lib/hooks';
import { useLive } from '@/lib/live';
import { Card, cx } from './ui';

type Node = { name: string; icon: LucideIcon; ok: boolean; text: string };

/** The way of the data from the field to this screen. Shows at a glance which link is broken. */
export function DataPath({ reading, live, received, now }: { reading: Reading; live: boolean; received: number; now: number }) {
  const { link, device } = useDevice();
  const socket = useLive();
  const { sample_sec } = useConfig();
  const { data: health, error } = useSWR<unknown, ApiError>('/api/health', {
    refreshInterval: 30_000,
    onErrorRetry: (_e, _k, _c, revalidate, { retryCount }) => setTimeout(() => revalidate({ retryCount }), 4000),
  });
  const dbOk = !error && !!health;
  // The API answers with an error of its own when only the database is gone; 502 comes from this app
  const apiOk = dbOk || (!!error?.status && error.status !== 502);

  const sensors = live ? [!reading.sensorFault && reading.soilPct != null, reading.tempC != null && reading.humPct != null, reading.lightLux != null, reading.tankPct != null].filter(Boolean).length : 0;
  const online = link === 'ready' && !!device?.online;
  const expected = Math.round((24 * 3600) / sample_sec);
  const pushed = apiOk && socket === 'live';

  const nodes: Node[] = [
    { name: 'Sensors', icon: Radio, ok: online && sensors === 4, text: live && !online ? 'No new values' : `${sensors} of 4 working` },
    { name: 'ESP32', icon: Cpu, ok: online, text: online && device?.last_seen ? `Seen ${ago(device.last_seen, now)}` : 'No contact' },
    { name: 'API', icon: Server, ok: apiOk, text: apiOk ? 'Answering' : 'Not reachable' },
    { name: 'Database', icon: Database, ok: dbOk, text: dbOk ? 'Connected' : apiOk ? 'Not reachable' : 'Unknown' },
    { name: 'Dashboard', icon: MonitorSmartphone, ok: pushed, text: pushed ? 'Live updates on' : apiOk ? 'Refreshing every 30 s' : 'Waiting for the API' },
  ];

  return (
    <Card title="Connection" action={<p className="text-[15px] text-muted">Received in the last 24 h: <strong className="text-ink tnum">{received} {received === 1 ? 'reading' : 'readings'}</strong> ({num(Math.min(100, (received / expected) * 100))} %)</p>}>
      <ol className="grid gap-y-1 md:grid-cols-5">
        {nodes.map((n, i) => {
          const flows = n.ok && nodes[i + 1]?.ok;
          return (
            <li key={n.name} className="relative flex items-center gap-3 py-1.5 md:flex-col md:gap-2 md:py-0 md:text-center">
              {i < nodes.length - 1 && (
                <svg className="absolute left-[calc(50%+32px)] top-[22px] hidden h-1 w-[calc(100%-64px)] md:block" aria-hidden>
                  <line x1="0" y1="2" x2="100%" y2="2" stroke={flows ? 'var(--good)' : 'var(--axis)'} strokeWidth="2.5" strokeDasharray={flows ? '6 6' : '2 8'} strokeLinecap="round" className={flows ? 'flow' : undefined} />
                </svg>
              )}
              <span className={cx('relative grid size-12 shrink-0 place-items-center rounded-2xl', n.ok ? 'bg-nav text-nav-ink' : 'bg-panel-2 text-muted')}>
                <n.icon className="size-6" aria-hidden />
                <span className={cx('absolute -right-0.5 -top-0.5 size-3.5 rounded-full border-2 border-panel', n.ok ? 'bg-good' : 'bg-critical')} />
              </span>
              <p className="leading-tight">
                <strong className="block font-semibold">{n.name}</strong>
                <span className="text-sm text-muted">{n.text}</span>
              </p>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
