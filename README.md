# Smart Agriculture IoT – Dashboard (Next.js)

Shows everything the ESP32 sends to the backend, and controls the pump and its settings.

```
ESP32  →  NestJS API (port 3000)  →  PostgreSQL
                 ↕
       this dashboard (port 3001)
```

## 1. Install and run

Requirements: Node.js 20 or newer, and the backend running ([irrigation-be](https://github.com/eric2003tu/irrigation-be)).

```bash
git clone https://github.com/eric2003tu/irrigation-fe.git
cd irrigation-fe
npm install
npm run dev          # http://localhost:3001
```

To open it on a phone in the same Wi-Fi, use `http://<laptop-ip>:3001`.

For daily use the production version is faster: `npm run build`, then `npm run start`.

## 2. Settings (optional)

Without any file the dashboard uses the API on `http://localhost:3000`. To change that, copy `.env.example`
to `.env.local` and restart `npm run dev` (or run `npm run build` again):

| Name | What it does |
|---|---|
| `API_URL` | Where the API runs, seen from this computer |
| `API_KEY` | The same value as `API_KEY` in the backend `.env`. It stays on the server, the browser never gets it |
| `DASHBOARD_PASSWORD` | When set, the browser asks for this password first (any user name) |
| `NEXT_PUBLIC_API_URL` | The API as the browser reaches it, for the live readings, e.g. `http://192.168.137.1:3000` (the laptop on its own Windows hotspot). Default: the computer the page came from, port 3000 |
| `NEXT_PUBLIC_LIVE_URL` | Older name, Socket.IO only. `NEXT_PUBLIC_API_URL` wins when both are set |

## Live readings

The ESP32 sends a reading every second. The dashboard shows it within about one second:

1. The browser keeps `GET /readings/stream` open on the API (Server-Sent Events, `EventSource`) and gets each
   reading the moment the API receives it. The cards, the pump and the connection bar change at once.
2. If the stream does not work (wrong address, blocked), it asks `GET /readings/latest` every second through
   this app instead, and opens the stream again by itself. The menu says which one is on.
3. The last 300 readings (5 minutes) stay in memory for the small trend lines. Pump status, history, runs,
   alerts and counts are asked again every 15 s, at the pace of the stream, not with timers of their own.

The ESP32 counts as **online** while its newest reading is younger than 5 s; the connection bar shows
"Last update: X s ago". The DHT22 gives a new value every 2 s and the tank every 5 s; in between the same value
comes again, which is normal.

**Water now / Switch off / Automatic** show "Sending…" until the ESP32 takes the command (it asks every 2–3 s)
or its next reading shows it. While it waters, the pump card says "Watering", with the seconds and the soil
moisture from the start of the run to now, and the **Pump time** card counts up every second: the runs of the last
24 hours plus the run going on. The API stores each run when a reading says the pump is off again (also for a
sketch that only sends `pump_on`), counted the same way, so the total does not jump when the run is stored.

**Test it:** open the Serial Monitor (115200) and the dashboard side by side. Each value on the Serial
Monitor appears on the dashboard within 1–2 s; the menu says "Live: each reading at once".

## 3. Pages

| Page | What it shows |
|---|---|
| Overview | One card per sensor, the field, pump buttons, the connection from sensor to dashboard, the last 24 hours |
| History | Every reading exactly as the ESP32 sent it. **One graph**: every sensor on one time axis; in **Real units** % and °C on the left axis and lux on a second axis on the right, or each line on its own range (drag to zoom, point at it for the values and raw numbers of that moment). **One per sensor**: a chart each. **Table**: values, or values and raw numbers. **Download CSV**: every reading with time (local and UTC), and per sensor its value and raw number, with the sensor id in the column name. Over 7 and 30 days the lines use one real reading per step |
| Sensors | One card per sensor: its id, model and pin; a graph of its readings over 10 minutes, 1 hour or 24 hours with low, high, average and spread; the newest raw number worked through the formula and checked against the value the ESP32 sent; and a graph of its calibration line with the reference points. On top: how many readings are stored with sensor ids and raw numbers (goal 10,000), the time between readings and how long the rest takes |
| Watering | Every pump run: when, how long, why it stopped, and how much the soil rose |
| Insights | The soil forecast against the measurement, and how the sensors move together |
| Alerts | Open and solved problems |
| Settings | The limits the ESP32 uses. They reach it within about 15 seconds |

## 4. When something is offline

- **The backend is offline:** the pages stay exactly the same and every value shows 0. The buttons are locked.
  The dashboard tries again every few seconds and fills in the values by itself. Only the Settings page keeps
  the last known limits, and the Sensors page the last known sensor descriptions, because those are not measurements.
- **Only the ESP32 is offline:** the last values stay, with their age, and the title says "No contact with the ESP32"
  as soon as no reading came for 5 s.
- **No device yet:** the dashboard shows zeros and waits. The first reading makes the device appear.

Except for those zeros, every number comes from the ESP32. Readings are never averaged or rounded, and they
have the unit and the decimals of the Serial Monitor. `--` means the ESP32 sent no number, for example
because the soil or tank sensor is not calibrated yet. The units are in `lib/sensors.ts`.

## 5. Project structure

```
app/                  one folder per page
app/api/[...path]/    passes requests on to the NestJS API and adds the key
components/           cards, charts, field picture, pump control
components/all-sensors-chart.tsx   the one graph with every sensor
components/calibration-chart.tsx   the calibration line of one sensor
lib/conversion.ts     the conversions of the ESP32, done again to check its values
lib/api.ts            types and requests
lib/device.tsx        selected device, and whether the backend answers
lib/stream.tsx        live readings: GET /readings/stream, or GET /readings/latest every second
lib/live.tsx          the API address, and Socket.IO for commands, runs, alerts and settings
lib/hooks.ts          data for the pages, zeros without the backend
lib/sensors.ts        name, unit, decimals, raw column and range of every sensor
proxy.ts              optional password
```
