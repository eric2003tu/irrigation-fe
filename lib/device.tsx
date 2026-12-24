'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import useSWR from 'swr';
import type { ApiError, Device } from './api';

/**
 * loading: first answer not here yet · down: the backend or its database can't be reached
 * empty: backend fine, but no ESP32 has reported yet · ready: there is a device
 */
export type Link = 'loading' | 'down' | 'empty' | 'ready';

type DeviceContext = {
  link: Link;
  /** Down, but the backend itself answers: only its database is away. */
  databaseDown: boolean;
  devices: Device[];
  device: Device | undefined;
  deviceId: string | undefined;
  setDeviceId: (id: string) => void;
};

const Context = createContext<DeviceContext | null>(null);
const KEY = 'device';

export function DeviceProvider({ children }: { children: React.ReactNode }) {
  // Asked again by the stream (every 15 s, and at once when a reading does not come), no timer of its own
  const { data, error } = useSWR<Device[], ApiError>('/api/devices', {
    onErrorRetry: (_e, _key, _config, revalidate, { retryCount }) => setTimeout(() => revalidate({ retryCount }), 4000),
  });
  const [chosen, setChosen] = useState<string>();
  useEffect(() => setChosen(localStorage.getItem(KEY) ?? undefined), []);

  const devices = data ?? [];
  // The chosen device, or the one that reported last
  const newest = devices.slice().sort((a, b) => (b.last_seen ?? '').localeCompare(a.last_seen ?? ''))[0];
  const found = devices.find((d) => d.id === chosen) ?? newest;
  const link: Link = error ? 'down' : !data ? 'loading' : found ? 'ready' : 'empty';
  // Without the backend nothing is known about the device, so it has no alerts and is not online
  const device = found && link === 'down' ? { ...found, online: false, open_alerts: [] } : found;

  const setDeviceId = (id: string) => {
    localStorage.setItem(KEY, id);
    setChosen(id);
  };
  return <Context.Provider value={{ link, databaseDown: error?.status === 503, devices, device, deviceId: device?.id, setDeviceId }}>{children}</Context.Provider>;
}

export function useDevice() {
  const c = useContext(Context);
  if (!c) throw new Error('useDevice needs DeviceProvider');
  return c;
}
