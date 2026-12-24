'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { mutate } from 'swr';

export type LiveStatus = 'connecting' | 'live' | 'offline';
const Context = createContext<LiveStatus>('connecting');

function liveUrl() {
  const configured = process.env.NEXT_PUBLIC_LIVE_URL;
  if (configured) return configured.replace(/\/$/, '');
  return `${location.protocol}//${location.hostname}:3000`;
}

/** Refresh the data of one device. Without a device id, refresh everything. */
export function refresh(deviceId?: string) {
  return mutate(
    (key) =>
      typeof key === 'string' &&
      (!deviceId || key === '/api/devices' || key.includes(`device_id=${encodeURIComponent(deviceId)}`) || key.includes(`/devices/${encodeURIComponent(deviceId)}/`)),
  );
}

/** Socket.IO from the API: new data appears without reloading. */
export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  useEffect(() => {
    const socket = io(`${liveUrl()}/live`, { reconnectionDelayMax: 10_000 });
    socket.on('connect', () => {
      setStatus('live');
      refresh(); // catch up on what was missed while disconnected
    });
    socket.on('disconnect', () => {
      setStatus('offline');
      refresh(); // find out right away if the whole backend is gone
    });
    socket.on('connect_error', () => setStatus('offline'));
    const onEvent = (e: { deviceId?: string; device_id?: string }) => refresh(e?.deviceId ?? e?.device_id);
    for (const name of ['reading', 'command', 'irrigation', 'alert', 'config', 'sensors']) socket.on(name, onEvent);
    return () => {
      socket.disconnect();
    };
  }, []);
  return <Context.Provider value={status}>{children}</Context.Provider>;
}

export const useLive = () => useContext(Context);
