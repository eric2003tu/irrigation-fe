'use client';
import { useState } from 'react';
import type { Alert, Irrigation } from '@/lib/api';
import { useDevice } from '@/lib/device';
import { ago, dateTime, duration, num } from '@/lib/format';
import { ALERT, SOURCE, STOP } from '@/lib/labels';
import { StatusIcon } from './ui';

export function RunsTable({ runs }: { runs: Irrigation[] }) {
  const { link } = useDevice();
  // Without the backend the table keeps its size, filled with zeros
  const [rows, setRows] = useState(5);
  if (runs.length && runs.length !== rows) setRows(runs.length);

  return (
    <div className="overflow-x-auto">
      <table className="stack w-full sm:table-fixed text-[15px] [&_td]:border-b [&_td]:border-line [&_td]:py-2.5 [&_td]:pr-4 [&_th]:border-b [&_th]:border-line [&_th]:py-2 [&_th]:pr-4 [&_th]:text-left [&_th]:text-sm [&_th]:font-medium [&_th]:text-muted">
        <thead><tr><th>Started</th><th>Duration</th><th>Soil moisture</th><th>Started by</th><th>Stopped because</th></tr></thead>
        <tbody>
          {!runs.length && Array.from({ length: link === 'ready' ? 1 : rows }, (_, i) => (
            <tr key={i} className="text-muted">
              <td data-l="Started">{link === 'ready' ? 'No runs' : '--'}</td>
              <td data-l="Duration">{link === 'ready' ? '--' : '0 s'}</td>
              <td data-l="Soil moisture">{link === 'ready' ? '-- → -- %' : '0.0 → 0.0 %'}</td>
              <td data-l="Started by">--</td>
              <td data-l="Stopped because">--</td>
            </tr>
          ))}
          {runs.map((r) => (
            <tr key={r.id}>
              <td data-l="Started">{dateTime(r.startedAt)}</td>
              <td data-l="Duration" className="tnum">{duration(r.durationSec)}</td>
              <td data-l="Soil moisture" className="tnum">{num(r.soilBefore, 1)} → {num(r.soilAfter, 1)} %</td>
              <td data-l="Started by">{SOURCE[r.source]}</td>
              <td data-l="Stopped because">{STOP[r.stopReason]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AlertList({ alerts, now }: { alerts: Alert[]; now: number }) {
  return (
    <ul className="divide-y divide-line">
      {alerts.map((a) => {
        const open = !a.resolvedAt;
        const { title, level } = ALERT[a.type];
        const seconds = (new Date(a.resolvedAt ?? now).getTime() - new Date(a.openedAt).getTime()) / 1000;
        return (
          <li key={a.id} className="flex gap-3 py-3.5">
            <StatusIcon level={open ? level : 'good'} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap justify-between gap-x-4">
                <strong className="font-semibold">{title}</strong>
                <span className="text-[15px] text-muted">{open ? `open since ${ago(a.openedAt, now).replace(' ago', '')}` : `solved after ${duration(seconds)}`}</span>
              </p>
              <p className="text-[15px] text-muted">{open ? a.message : dateTime(a.openedAt)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
