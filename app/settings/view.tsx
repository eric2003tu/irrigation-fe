'use client';
import { useState } from 'react';
import { earth, SoilScale } from '@/components/field-view';
import { Button, Card, Notice, PageHeader } from '@/components/ui';
import { send, type Config } from '@/lib/api';
import { useDevice } from '@/lib/device';
import { useConfig, useLatest } from '@/lib/hooks';
import { refresh } from '@/lib/live';

type Field = { key: keyof Config; label: string; unit: string; help: string };
const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: 'Soil limits',
    fields: [
      { key: 'soil_start', label: 'Start watering below', unit: '%', help: 'Below this the soil counts as dry.' },
      { key: 'soil_stop', label: 'Stop watering at', unit: '%', help: 'Automatic watering ends here.' },
      { key: 'soil_critical', label: 'Critical below', unit: '%', help: 'Water at once, even in hot sun. Also opens an alert.' },
      { key: 'soil_wet', label: 'Wet above', unit: '%', help: '“Water now” stops here, and is refused above it.' },
    ],
  },
  {
    title: 'Pump and tank',
    fields: [
      { key: 'max_pump_sec', label: 'Longest run', unit: 's', help: 'The pump never runs longer than this (5 to 300).' },
      { key: 'cooldown_min', label: 'Pause between runs', unit: 'min', help: 'Time for the water to sink in.' },
      { key: 'tank_empty', label: 'Tank empty below', unit: '%', help: 'The pump is locked below this, so it cannot run dry.' },
    ],
  },
  {
    title: 'Waiting for the evening',
    fields: [
      { key: 'temp_hot', label: 'Hot above', unit: '°C', help: 'Hot and bright together make dry soil wait.' },
      { key: 'lux_bright', label: 'Bright above', unit: 'lux', help: 'Compare with the Light value on the overview.' },
      { key: 'lux_dim', label: 'Evening below', unit: 'lux', help: 'Watering that waited starts below this.' },
    ],
  },
  { title: 'Device', fields: [{ key: 'sample_sec', label: 'Time between readings', unit: 's', help: 'From 10 to 3600.' }] },
];

export default function SettingsView() {
  const config = useConfig();
  const { link, deviceId } = useDevice();
  const { reading, live } = useLatest();
  const [edits, setEdits] = useState<Partial<Record<keyof Config, string>>>({});
  const [state, setState] = useState<{ busy?: boolean; error?: string; saved?: boolean }>({});

  const changed = (Object.keys(edits) as (keyof Config)[]).filter((k) => edits[k] !== String(config[k]));
  const invalid = changed.some((k) => edits[k]!.trim() === '' || !Number.isFinite(Number(edits[k])));
  const changes = Object.fromEntries(changed.map((k) => [k, Number(edits[k])])) as Partial<Config>;
  const draft = { ...config, ...changes };
  const ordered = draft.soil_critical < draft.soil_start && draft.soil_start < draft.soil_stop && draft.soil_stop <= draft.soil_wet && draft.soil_wet <= 100;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!deviceId) return;
    setState({ busy: true });
    try {
      await send('PATCH', `/devices/${encodeURIComponent(deviceId)}/config`, changes);
      await refresh(deviceId);
      setEdits({});
      setState({ saved: true });
    } catch (err) {
      setState({ error: (err as Error).message });
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4 lg:gap-5">
      <PageHeader title="Settings" sub={link === 'ready' ? 'The ESP32 picks up changes within about 15 seconds and keeps them after a restart.' : 'No connection to a device. You see the last known settings, and saving works again when it is back.'} />

      <section className="rounded-2xl p-4 text-white sm:p-6" style={{ background: earth(reading, live) }} aria-label="Preview of the soil limits">
        <SoilScale reading={reading} config={ordered ? draft : config} live={live} />
      </section>
      {!ordered && <Notice level="warning" title="Check the soil limits">They must rise in this order: critical, start, stop, wet.</Notice>}

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        {GROUPS.map((g) => (
          <Card key={g.title} title={g.title}>
            <div className="grid gap-4">
              {g.fields.map((f) => (
                <div key={f.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4">
                  <label htmlFor={f.key} className="font-medium">{f.label}</label>
                  <span className="row-span-2 flex items-center gap-2">
                    <input
                      id={f.key} type="number" step="any" inputMode="decimal" aria-describedby={`${f.key}-help`}
                      value={edits[f.key] ?? String(config[f.key])}
                      onChange={(e) => { setEdits({ ...edits, [f.key]: e.target.value }); setState({}); }}
                      className={`min-h-11 w-28 rounded-xl border bg-panel px-3 text-right text-base tnum ${changed.includes(f.key) ? 'border-action' : 'border-line'}`}
                    />
                    <span className="w-8 text-muted">{f.unit}</span>
                  </span>
                  <p id={`${f.key}-help`} className="text-sm text-muted">{f.help}</p>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>

      {state.error && <Notice level="critical" title="Not saved">{state.error}</Notice>}
      {state.saved && !changed.length && <Notice level="good" title="Saved">The ESP32 uses the new values from its next contact.</Notice>}
      <div className="sticky bottom-[calc(56px+env(safe-area-inset-bottom))] flex flex-wrap items-center gap-2 bg-bg py-3 lg:bottom-0">
        <Button variant="primary" type="submit" busy={state.busy} disabled={link !== 'ready' || !changed.length || invalid || !ordered}>Save changes</Button>
        <Button type="button" disabled={!changed.length || state.busy} onClick={() => { setEdits({}); setState({}); }}>Discard</Button>
        <span className="text-[15px] text-muted">{changed.length ? `${changed.length} unsaved` : 'No changes'}</span>
      </div>
    </form>
  );
}
