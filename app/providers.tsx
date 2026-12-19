'use client';
import { SWRConfig } from 'swr';
import { fetcher } from '@/lib/api';
import { DeviceProvider } from '@/lib/device';
import { LiveProvider, useLive } from '@/lib/live';

function Data({ children }: { children: React.ReactNode }) {
  const live = useLive();
  return (
    <SWRConfig
      value={{
        fetcher,
        keepPreviousData: true, // a refresh keeps the old picture instead of flashing
        refreshInterval: live === 'live' ? 0 : 30_000, // without live updates, ask every 30 s
        shouldRetryOnError: (e) => e?.status !== 404,
      }}
    >
      <DeviceProvider>{children}</DeviceProvider>
    </SWRConfig>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LiveProvider>
      <Data>{children}</Data>
    </LiveProvider>
  );
}
