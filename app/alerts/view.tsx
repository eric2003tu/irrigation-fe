'use client';
import { Bell, CheckCircle2, Timer } from 'lucide-react';
import { useState } from 'react';
import { AlertList } from '@/components/lists';
import { StatCard } from '@/components/stat-card';
import { Card, Empty, KeepHeight, PageHeader, Segmented } from '@/components/ui';
import { useDevice } from '@/lib/device';
import { duration } from '@/lib/format';
import { useAlerts, useNow } from '@/lib/hooks';

export default function AlertsView() {
  const { link, databaseDown, device } = useDevice();
  const [filter, setFilter] = useState<'open' | 'all'>('all');
  const now = useNow();
  const all = useAlerts();
  const solved = all.filter((a) => a.resolvedAt);
  const seconds = solved.reduce((sum, a) => sum + (new Date(a.resolvedAt!).getTime() - new Date(a.openedAt).getTime()) / 1000, 0);
  // Open problems first, then the newest
  const alerts = (filter === 'open' ? all.filter((a) => !a.resolvedAt) : all)
    .slice()
    .sort((a, b) => Number(!!a.resolvedAt) - Number(!!b.resolvedAt) || b.openedAt.localeCompare(a.openedAt));
  const open = device?.open_alerts.length ?? 0;

  return (
    <div className="grid gap-4 lg:gap-5">
      <PageHeader
        title={databaseDown ? 'Database offline' : link === 'down' ? 'Backend offline' : open === 0 ? 'No open problems' : open === 1 ? '1 open problem' : `${open} open problems`}
        sub={link === 'down' ? 'Alerts are unknown until the connection is back.' : 'An alert closes by itself when the problem is over.'}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-4">
        <StatCard icon={Bell} color="var(--critical)" label="Open now" value={open} footer="Need attention" />
        <StatCard icon={CheckCircle2} color="var(--good)" label="Solved" value={solved.length} footer="Of the last 200 alerts" />
        <StatCard icon={Timer} color="var(--tank)" label="Average time to solve" value={duration(solved.length ? seconds / solved.length : 0)} footer="From opened to solved" />
      </div>
      <div><Segmented label="Filter" value={filter} onChange={setFilter} options={[{ id: 'all', label: 'All' }, { id: 'open', label: 'Open only' }]} /></div>
      <Card>
        <KeepHeight>
          {alerts.length ? (
            <AlertList alerts={alerts} now={now} />
          ) : (
            <Empty icon={<Bell className="size-8 text-muted" />} title="0 alerts">
              The API watches the tank, the soil, both sensors, the pump and the connection.
            </Empty>
          )}
        </KeepHeight>
      </Card>
    </div>
  );
}
