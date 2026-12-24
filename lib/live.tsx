'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { mutate } from 'swr';

export type LiveStatus = 'connecting' | 'live' | 'offline';
const Context = createContext<LiveStatus>('connecting');

/** The API as the browser reaches it: NEXT_PUBLIC_API_URL, or port 3000 of the computer this page came from. */
export function apiUrl() {
  const configured = process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_LIVE_URL;
  if (configured) return configured.replace(/\/$/, '');
  return `${location.protocol}//${location.hostname}:3000`;
}

/** Refresh the data of one device, and the health of the API. Without a device id, refresh everything. */
export function refresh(deviceId?: string) {
  return mutate(
    (key) =>
      typeof key === 'string' &&
      (!deviceId || key === '/api/devices' || key === '/api/health' || key.includes(`device_id=${encodeURIComponent(deviceId)}`) || key.includes(`/devices/${encodeURIComponent(deviceId)}/`)),
  );
}

/**
 * Socket.IO from the API: pump commands, runs, alerts, settings and sensor lists appear without reloading.
 * The readings themselves come through the stream (lib/stream.tsx).
 */
export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  useEffect(() => {
    const socket = io(`${apiUrl()}/live`, { reconnectionDelayMax: 10_000 });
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
    for (const name of ['command', 'irrigation', 'alert', 'config', 'sensors']) socket.on(name, onEvent);
    // A reading of a device this page does not know yet (the first ESP32): ask for the list again, at most every 15 s
    let asked = 0;
    socket.on('reading', () => {
      if (Date.now() - asked < 15_000) return;
      asked = Date.now();
      void mutate('/api/devices');
    });
    return () => {
      socket.disconnect();
    };
  }, []);
  return <Context.Provider value={status}>{children}</Context.Provider>;
}

export const useLive = () => useContext(Context);
