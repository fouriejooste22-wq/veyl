# AERONEX — Professional Flight Operations & Electronic Flight Bag

A flight-planning and EFB web app for **flight simulation**, optimised for Microsoft Flight Simulator 2024 (PC, Xbox and PlayStation 5 users).

> **Simulation use only.** AERONEX is not certified, not approved for real-world flight planning, and its output must never be used for real flight operations.

## Features

| Section | What works |
|---|---|
| Flight Operations | Active flight summary, live METARs for dep/dest/altn, recent plans, logbook totals, data/API status |
| Flight Planner | Dep/dest/altn, aircraft, flight no./callsign, FL, cost index, off-block time, IFR/VFR, route string (airports, navaids, fixes, airways, lat/lon, DCT), SID/STAR/approach selection (needs imported AIRAC data), forecast or manual winds, climb/cruise/descent profile, navlog with true/magnetic courses, wind components, TAS/GS, ISA deviation, ICAO fuel breakdown, mass plan, SimBrief import + dispatch link, exports |
| Navigation Map | MapLibre map: airports, navaids, fixes, airways, route + alternate, SIGMETs, wind barbs at any flight level, RainViewer radar, aircraft position |
| Weather Centre | METAR/TAF decode with flight category, route winds/temps FL050–FL410, vertical profiles, SIGMET/AIRMET/PIREP; every item shows source, observation and fetch time |
| Airports | Search by ICAO/IATA/name/city/country (72k airports); runways with live wind components, frequencies, nearby navaids, procedures, NOTAMs |
| Aircraft | 19 templates (A318–A350, 737/MAX, 747, 757, 767, 777, 787, C172, C208, King Air, DA40) with **published** reference limits separated from **estimated** sim performance; custom fleet profiles |
| Performance | Fuel plan, weight & balance with CG envelope (only where a real envelope is entered — otherwise flagged), density altitude, crosswind, TAS/Mach and unit calculators |
| Flight Briefing | 24-section dispatch package, 69-column text OFP, print, PDF, TXT, JSON, MSFS .PLN, X-Plane .FMS, ICAO FPL |
| NOTAM Centre | FAA NOTAM API (key needed) with decoding/categorisation, clear "unavailable" vs "none" states; paste-in NOTAMs |
| Flight Tracking | Progress, ETA, fuel vs plan; **LIVE SIM TELEMETRY** (PC SimConnect bridge) vs **MANUAL ESTIMATE** (position reports) are always labelled |
| Flight History | Simulator logbook (not an official pilot logbook), stats, monthly totals, CSV/JSON export |
| Settings | Units, fuel policy, SimBrief username, platform guidance, AIRAC import, provider status/probe, password, bridge token |

## Quick start

Requires Node.js 20+.

```bash
cd aeronex
npm install
npm run setup          # downloads OurAirports CSVs and builds data/navdata.db (~1 min)
cp .env.example .env.local   # optional keys
npm run dev            # http://localhost:3000
```

Production: `npm run build && npm start`. The first account you register becomes the pilot account (further sign-ups are disabled unless `AERONEX_ALLOW_SIGNUP=true`). To use it from an iPad, run it on a PC on your network and open `http://<pc-ip>:3000` (set `AERONEX_INSECURE_COOKIES=true` for production builds over plain HTTP).

Tests and type checks: `npm test` and `npm run lint`.

## Data sources and licences

| Data | Source | Licence / key |
|---|---|---|
| Airports, runways, frequencies, navaids | [OurAirports](https://ourairports.com/data/) | Public domain, no key. Community data, **not AIRAC** |
| Fixes, airways, SID/STAR/approaches | **You import** X-Plane 11/12 format files (`earth_fix.dat`, `earth_nav.dat`, `earth_awy.dat`, `CIFP/`) via Settings or `npm run data:xplane -- <folder>` | Licensed (X-Plane, Navigraph, Aerosoft…). AERONEX never ships AIRAC data. The AIRAC cycle is read from the file header; AERONEX cannot verify it is current |
| METAR, TAF, SIGMET, AIRMET, PIREP | [NOAA Aviation Weather Center Data API](https://aviationweather.gov/data/api/) | US Government, free, no key |
| Winds/temperatures aloft | [Open-Meteo](https://open-meteo.com) (GFS/ECMWF blend, pressure levels) | Free non-commercial, no key; `OPEN_METEO_API_KEY` for commercial |
| Radar | [RainViewer](https://www.rainviewer.com/api.html) tiles (loaded by the browser) | Free, no key, attribution |
| NOTAMs | [FAA NOTAM API](https://api.faa.gov) | Free registration → `FAA_NOTAM_CLIENT_ID` / `FAA_NOTAM_CLIENT_SECRET` |
| OFP import | [SimBrief](https://www.simbrief.com) public OFP fetcher | Free account, username only |
| Basemap | Bundled Natural Earth (public domain); optional [OpenFreeMap](https://openfreemap.org) | No key |
| Map fonts | Noto Sans glyphs (`smp-noto-glyphs`, MIT / OFL) | Bundled |
| Magnetic variation | NOAA World Magnetic Model 2025 (`geomagnetism`) | Public domain |

All API keys stay on the server (environment variables); the browser only talks to AERONEX's own `/api` routes (except RainViewer/OpenFreeMap map tiles, which need no key). Responses are cached server-side (METAR 5 min, TAF 10 min, winds 30 min…) and served stale with a warning if a provider is down. When a provider is unreachable, AERONEX says "unavailable" — it never substitutes invented data.

### Networking notes

- **Behind an HTTP(S) proxy:** Node's built-in `fetch` ignores `HTTPS_PROXY` unless you start AERONEX with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21 / 24).
- **Open-Meteo rate limits:** the free tier is shared per IP address (≈600 location-requests/min, 10,000/day). AERONEX caches each 0.25° location for 30 min, aligns the map wind grid so panning re-uses the cache, and on HTTP 429 falls back to still air with a visible warning. Shared/cloud IPs may hit the limit sooner — a key removes it.

## MSFS 2024 workflows

**PC:** export the `.PLN` (Briefing or Planner → Export) and load it in the MSFS World Map, or plan in SimBrief and use *Import SimBrief*. For live tracking, run `bridge/simconnect_bridge.py` on the simulator PC with the bridge token from Settings (reference script — review before use).

**Xbox / PlayStation 5:** consoles offer no SimConnect, no flight-plan file import and no external telemetry. AERONEX does **not** claim to connect to them. Plan in SimBrief (and import the OFP into AERONEX) — the MSFS 2024 in-sim EFB offers a SimBrief import, so the same route can reach the aircraft without files — or plan in AERONEX and enter the route manually, and track progress with manual position reports.

## Architecture

- `src/app` — Next.js App Router pages (`(app)/…`) and API routes (`api/…`)
- `src/lib/calc` — geodesy, ISA atmosphere, wind triangle, flight profile, fuel, W&B (unit-tested)
- `src/lib/route` — route string parser/validator (airways, procedures, coordinates)
- `src/lib/navdata` — OurAirports and X-Plane format parsers/importer
- `src/lib/weather`, `src/lib/notam`, `src/lib/sim` — provider clients, decoders, SimBrief/MSFS/X-Plane/ICAO formats
- `src/lib/server` — SQLite (better-sqlite3), auth (scrypt, httpOnly sessions), cache, stores
- `data/navdata.db` (rebuildable reference data) and `data/user.db` (accounts, plans, aircraft, logbook)

SQLite keeps the install single-binary simple; the store layer (`src/lib/server/store.ts`) is the only place to change for Postgres.
