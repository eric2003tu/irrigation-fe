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
to `.env.local` and restart:

| Name | What it does |
|---|---|
| `API_URL` | Where the API runs, seen from this computer |
| `API_KEY` | The same value as `API_KEY` in the backend `.env`. It stays on the server, the browser never gets it |
| `DASHBOARD_PASSWORD` | When set, the browser asks for this password first (any user name) |
| `NEXT_PUBLIC_LIVE_URL` | Address for live updates. Default: the same host as the dashboard, port 3000. Needs a new `npm run build` |

## 3. Pages

| Page | What it shows |
|---|---|
| Overview | One card per sensor, the field, pump buttons, the connection from sensor to dashboard, the last 24 hours |
| History | Every reading exactly as the ESP32 sent it, as charts, table or CSV file. Over 7 and 30 days the lines use one real reading per step |
| Watering | Every pump run: when, how long, why it stopped, and how much the soil rose |
| Insights | The soil forecast against the measurement, and how the sensors move together |
| Alerts | Open and solved problems |
| Settings | The limits the ESP32 uses. They reach it within about 15 seconds |

## 4. When something is offline

- **The backend is offline:** the pages stay exactly the same and every value shows 0. The buttons are locked.
  The dashboard tries again every few seconds and fills in the values by itself. Only the Settings page keeps
  the last known limits, because those are your choices and not measurements.
- **Only the ESP32 is offline:** the last values stay, with their age, and the title says "ESP32 offline".
- **No device yet:** the dashboard shows zeros and waits. The first reading makes the device appear.

Except for those zeros, every number comes from the ESP32. Readings are never averaged or rounded, and they
have the unit and the decimals of the Serial Monitor. `--` means the ESP32 sent no number, for example
because the soil or tank sensor is not calibrated yet. The units are in `lib/sensors.ts`.

## 5. Project structure

```
app/                  one folder per page
app/api/[...path]/    passes requests on to the NestJS API and adds the key
components/           cards, charts, field picture, pump control
lib/api.ts            types and requests
lib/device.tsx        selected device, and whether the backend answers
lib/live.tsx          live updates (Socket.IO)
lib/hooks.ts          data for the pages, zeros without the backend
lib/sensors.ts        name, unit and decimals of every sensor
proxy.ts              optional password
```
