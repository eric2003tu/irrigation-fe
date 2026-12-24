'use client';
import { Bell, Cpu, Droplets, Gauge, LineChart, Settings, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useDevice } from '@/lib/device';
import { exactAgo } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { useFresh, useStream } from '@/lib/stream';
import { cx } from './ui';

const NAV = [
  { href: '/', label: 'Overview', short: 'Field', icon: Gauge },
  { href: '/history', label: 'History', short: 'History', icon: LineChart },
  { href: '/sensors', label: 'Sensors', short: 'Sensors', icon: Cpu },
  { href: '/watering', label: 'Watering', short: 'Water', icon: Droplets },
  { href: '/insights', label: 'Insights', short: 'Insights', icon: Sparkles },
  { href: '/alerts', label: 'Alerts', short: 'Alerts', icon: Bell },
  { href: '/settings', label: 'Settings', short: 'Settings', icon: Settings },
];

function Logo() {
  return (
    <svg viewBox="0 0 64 64" className="size-9 shrink-0" aria-hidden>
      <rect width="64" height="64" rx="14" fill="var(--nav-active)" />
      <path d="M32 10c9 12 15 20 15 28a15 15 0 0 1-30 0c0-8 6-16 15-28Z" fill="#338ced" />
      <path d="M32 52V34m0 6c-5-1-8-5-8-10 5 0 8 4 8 10Zm0-4c5-1 8-5 8-10-5 0-8 4-8 10Z" stroke="#eaf6ee" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DevicePicker({ compact }: { compact?: boolean }) {
  const { link, devices, device, setDeviceId } = useDevice();
  const now = useNow(1000);
  const fresh = useFresh();
  const { arrivedAt } = useStream();
  return (
    <div className={cx('grid gap-1.5', compact && 'min-w-0')}>
      {!compact && <label htmlFor={compact ? 'device-m' : 'device'} className="text-xs font-semibold text-nav-muted">Device</label>}
      <select
        id={compact ? 'device-m' : 'device'}
        value={device?.id ?? ''}
        disabled={!devices.length}
        onChange={(e) => setDeviceId(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-white/15 bg-white/10 px-3 text-base text-nav-ink [&>option]:text-black"
        aria-label="Device"
      >
        {!devices.length && <option value="">No device yet</option>}
        {devices.map((d) => (
          <option key={d.id} value={d.id}>{d.name ? `${d.name} (${d.id})` : d.id}</option>
        ))}
      </select>
      {!compact && (
        <p className="flex items-center gap-2 text-sm text-nav-muted">
          <span className={cx('size-2 rounded-full', fresh ? 'bg-good' : 'bg-nav-muted')} aria-hidden />
          {link === 'down' ? 'Unknown, no data' : fresh ? 'Online' : 'No contact'}
          {link === 'ready' && (arrivedAt || device?.last_seen) && <span>· {fresh ? 'sending' : `last reading ${exactAgo(now - (arrivedAt || new Date(device!.last_seen!).getTime()))}`}</span>}
        </p>
      )}
    </div>
  );
}

function LiveBadge() {
  const { link, databaseDown } = useDevice();
  const { mode } = useStream();
  const live = link === 'down' ? 'down' : mode === 'stream' ? 'live' : mode;
  const text = { live: 'Live: each reading at once', connecting: 'Connecting…', polling: 'Live stream off, asking every 1 s', down: databaseDown ? 'No connection to the database' : 'No connection to the backend' }[live];
  return (
    <p className="flex items-center gap-2 text-xs text-nav-muted" title={text}>
      <span className="relative flex size-2">
        {live === 'live' && <span className="pulse absolute inset-0 rounded-full bg-good" />}
        <span className={cx('relative size-2 rounded-full', live === 'live' ? 'bg-good' : live === 'down' ? 'bg-critical' : 'bg-nav-muted')} />
      </span>
      {text}
    </p>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { device, deviceId } = useDevice();
  const alertCount = device?.open_alerts.length ?? 0;
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Side bar on large screens */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 bg-nav p-5 text-nav-ink lg:flex">
        <Link href="/" className="flex items-center gap-3">
          <Logo />
          <span className="leading-tight">
            <span className="block font-semibold">Smart Agriculture</span>
            <span className="block text-sm text-nav-muted">Field dashboard</span>
          </span>
        </Link>
        <nav className="grid gap-1" aria-label="Main">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? 'page' : undefined}
              className={cx(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium transition-colors',
                active(href) ? 'bg-nav-active text-nav-ink' : 'text-nav-muted hover:bg-white/5 hover:text-nav-ink',
              )}
            >
              <Icon className="size-5" aria-hidden />
              {label}
              {href === '/alerts' && alertCount > 0 && (
                <span className="ml-auto rounded-full bg-critical px-2 text-xs font-bold leading-5 text-white">{alertCount}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="mt-auto grid gap-4">
          <DevicePicker />
          <LiveBadge />
        </div>
      </aside>

      {/* Top bar on phones and tablets */}
      <div className="sticky top-0 z-20 flex items-center gap-3 bg-nav px-4 py-2.5 text-nav-ink lg:hidden">
        <Logo />
        <div className="min-w-0 flex-1">
          <DevicePicker compact />
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1240px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
        <div key={deviceId ?? 'none'}>{children}</div>
      </main>

      {/* Tab bar on phones and tablets */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-7 border-t border-white/10 bg-nav pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map(({ href, short, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={active(href) ? 'page' : undefined}
            className={cx('relative grid min-h-14 place-items-center gap-0.5 py-1.5 text-[11px] font-medium', active(href) ? 'text-nav-ink' : 'text-nav-muted')}
          >
            <Icon className="size-5" aria-hidden />
            {short}
            {href === '/alerts' && alertCount > 0 && (
              <span className="absolute right-[18%] top-1 rounded-full bg-critical px-1.5 text-[10px] font-bold leading-4 text-white">{alertCount}</span>
            )}
          </Link>
        ))}
      </nav>
    </div>
  );
}
