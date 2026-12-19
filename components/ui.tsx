'use client';
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, Loader2 } from 'lucide-react';
import { useLayoutEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { useDevice } from '@/lib/device';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

/** Lists are empty while the backend is away. This keeps their last height, so the page does not move. */
export function KeepHeight({ children }: { children: ReactNode }) {
  const { link } = useDevice();
  const box = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.minHeight = link === 'down' ? `${height.current}px` : '';
    if (link !== 'down') height.current = el.offsetHeight;
  });
  return <div ref={box}>{children}</div>;
}

export function PageHeader({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-5">
      <div className="min-w-0">
        <h1 className="text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.08] tracking-[-0.01em] text-balance">{title}</h1>
        {sub && <p className="mt-2 min-h-[3em] text-muted sm:min-h-0">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Card({ title, action, children, className, pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-panel', pad && 'p-4 sm:p-5', className)}>
      {(title || action) && (
        <div className={cx('mb-3 flex flex-wrap items-center justify-between gap-2', !pad && 'px-4 pt-4 sm:px-5 sm:pt-5')}>
          {title && <h2 className="text-[17px] font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

type ButtonProps = ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; busy?: boolean };
export function Button({ variant = 'secondary', busy, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-action text-action-ink hover:brightness-110',
        variant === 'secondary' && 'border border-line bg-panel text-ink hover:bg-panel-2',
        variant === 'ghost' && 'text-ink hover:bg-panel-2',
        variant === 'danger' && 'border border-line bg-panel text-critical-ink hover:bg-panel-2',
        className,
      )}
    >
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** A row of choices, like 24 hours / 7 days / 30 days. */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-line bg-panel p-1">
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cx(
            'min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors',
            value === o.id ? 'bg-nav-active text-nav-ink' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const LEVEL = {
  critical: { icon: AlertOctagon, cls: 'text-critical', ink: 'text-critical-ink' },
  serious: { icon: AlertTriangle, cls: 'text-serious', ink: 'text-serious-ink' },
  warning: { icon: AlertTriangle, cls: 'text-warning', ink: 'text-warning-ink' },
  good: { icon: CheckCircle2, cls: 'text-good', ink: 'text-good-ink' },
  info: { icon: Info, cls: 'text-muted', ink: 'text-muted' },
} as const;
export type Level = keyof typeof LEVEL;

export function StatusIcon({ level, className }: { level: Level; className?: string }) {
  const { icon: Icon, cls } = LEVEL[level];
  return <Icon className={cx('size-5 shrink-0', cls, className)} aria-hidden />;
}
export const levelInk = (level: Level) => LEVEL[level].ink;

export function Notice({ level, title, children }: { level: Level; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-line bg-panel p-3.5">
      <StatusIcon level={level} className="mt-0.5" />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {children && <div className="text-[15px] text-muted">{children}</div>}
      </div>
    </div>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 px-4 py-10 text-center">
      {icon}
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-md text-[15px] text-muted">{children}</div>}
    </div>
  );
}

/** Line key for legends and tooltips: a short stroke in the series colour. */
export function Key({ color, dot }: { color: string; dot?: boolean }) {
  return dot ? (
    <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
  ) : (
    <span className="inline-block h-0.5 w-4 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
  );
}

export function Code({ children }: { children: ReactNode }) {
  return <code className="rounded-md bg-panel-2 px-1.5 py-0.5 text-[0.9em] [overflow-wrap:anywhere]">{children}</code>;
}
