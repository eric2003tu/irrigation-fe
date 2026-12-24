const locale = 'en-GB'; // fixed, so the server and every browser write numbers the same way

/** Written like on the Serial Monitor of the ESP32: 36836, 24.9, and -- when there is no value. */
export function num(v: number | null | undefined, digits = 0) {
  return v == null || Number.isNaN(v) ? '--' : v.toFixed(digits);
}

export function time(iso: string | number | Date, seconds = false) {
  return new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined });
}

/** 2026-12-19 14:39:15 in local time, also understood by Excel. */
export function stamp(iso: string | number | Date) {
  return new Date(iso).toLocaleString('sv-SE');
}

export function dateTime(iso: string | number | Date) {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? `Today ${time(d)}`
    : d.toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function day(iso: string | number | Date) {
  return new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function ago(iso: string | number | Date, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
}

/** 4 s ago, 2 min 05 s ago: exact, for texts that change every second. ms: how long ago. */
export function exactAgo(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s ago`;
  return s < 86_400 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min ago` : `${Math.floor(s / 86_400)} d ago`;
}

export function duration(sec: number) {
  if (sec < 60) return `${Math.round(sec)} s`;
  if (sec < 3600) return `${Math.floor(sec / 60)} min ${Math.round(sec % 60)} s`.replace(' 0 s', '');
  return `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min`;
}
