import "server-only";
import { cached, fetchJson } from "../server/cache";
import { bracketLevels, interpolateLevels, nearestHourIndex, PRESSURE_LEVELS } from "./upper";
import type { UpperWindPoint } from "./types";

/**
 * Open-Meteo forecast API (https://open-meteo.com/en/docs) — pressure-level wind & temperature.
 * Free for non-commercial use without a key (fair-use ~10,000 calls/day). Commercial use requires a
 * paid plan: set OPEN_METEO_API_KEY to use customer-api.open-meteo.com. Data: CC BY 4.0.
 */
export const OPEN_METEO_SOURCE = "Open-Meteo (GFS/ICON/ECMWF blend, pressure levels)";
const key = process.env.OPEN_METEO_API_KEY;
const BASE = key ? "https://customer-api.open-meteo.com/v1/forecast" : "https://api.open-meteo.com/v1/forecast";

interface OmLocation { latitude: number; longitude: number; hourly: Record<string, (number | null)[]> & { time: string[] }; }

async function fetchLevels(points: { lat: number; lon: number }[], levels: number[]): Promise<OmLocation[]> {
  const vars = levels.flatMap((l) => [`wind_speed_${l}hPa`, `wind_direction_${l}hPa`, `temperature_${l}hPa`]).join(",");
  const out: OmLocation[] = [];
  for (let i = 0; i < points.length; i += 60) {
    const chunk = points.slice(i, i + 60);
    const lat = chunk.map((p) => p.lat.toFixed(2)).join(",");
    const lon = chunk.map((p) => p.lon.toFixed(2)).join(",");
    const url = `${BASE}?latitude=${lat}&longitude=${lon}&hourly=${vars}&wind_speed_unit=kn&timezone=GMT&past_days=1&forecast_days=7${key ? `&apikey=${key}` : ""}`;
    const res = await fetchJson<OmLocation | OmLocation[]>(url, { timeoutMs: 20000 });
    out.push(...(Array.isArray(res) ? res : [res]));
  }
  return out;
}

/** Wind/temperature at a pressure altitude for each point at its own time (e.g. ETA over the point). */
export async function upperWindsAt(points: { lat: number; lon: number; time: Date }[], altFt: number) {
  const { upper, lower, w } = bracketLevels(altFt);
  const levels = [...new Set([upper, lower])];
  const k = `om:${altFt}:${points.map((p) => `${p.lat.toFixed(1)},${p.lon.toFixed(1)},${Math.floor(p.time.getTime() / 3600e3)}`).join(";")}`;
  return cached(k, 30 * 60_000, async () => {
    const locs = await fetchLevels(points, levels);
    return points.map((p, i): UpperWindPoint => {
      const h = locs[i].hourly;
      const idx = nearestHourIndex(h.time, p.time);
      const s = (l: number) => ({ level: l, speedKt: Number(h[`wind_speed_${l}hPa`]?.[idx] ?? 0), fromDeg: Number(h[`wind_direction_${l}hPa`]?.[idx] ?? 0), tempC: Number(h[`temperature_${l}hPa`]?.[idx] ?? NaN) });
      const r = interpolateLevels(altFt, s(lower), s(upper), w);
      return { lat: p.lat, lon: p.lon, altitudeFt: altFt, ...r, validTime: h.time[idx] + "Z" };
    });
  });
}

/** Full vertical profile (all pressure levels up to 100 hPa) at one point and time. */
export async function verticalProfile(lat: number, lon: number, time: Date) {
  const levels = PRESSURE_LEVELS.filter((l) => l >= 150);
  return cached(`omv:${lat.toFixed(2)},${lon.toFixed(2)},${Math.floor(time.getTime() / 3600e3)}`, 30 * 60_000, async () => {
    const [loc] = await fetchLevels([{ lat, lon }], levels);
    const idx = nearestHourIndex(loc.hourly.time, time);
    return {
      validTime: loc.hourly.time[idx] + "Z",
      levels: levels.map((l) => ({ level: l, speedKt: Number(loc.hourly[`wind_speed_${l}hPa`]?.[idx]), fromDeg: Number(loc.hourly[`wind_direction_${l}hPa`]?.[idx]), tempC: Number(loc.hourly[`temperature_${l}hPa`]?.[idx]) })),
    };
  });
}
