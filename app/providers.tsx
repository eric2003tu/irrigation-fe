'use client';
import { SWRConfig } from 'swr';
import { fetcher } from '@/lib/api';
import { DeviceProvider } from '@/lib/device';
import { LiveProvider } from '@/lib/live';
import { StreamProvider } from '@/lib/stream';

// No timers here: readings come through the stream every second, everything else is asked again by it
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LiveProvider>
      <SWRConfig
        value={{
          fetcher,
          keepPreviousData: true, // a refresh keeps the old picture instead of flashing
          shouldRetryOnError: (e) => e?.status !== 404,
        }}
      >
        <DeviceProvider>
          <StreamProvider>{children}</StreamProvider>
        </DeviceProvider>
      </SWRConfig>
    </LiveProvider>
  );
}
