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

/** Locations are snapped to a 0.25° grid (≈ the models' resolution) so nearby requests share cache. */
const snap = (v: number) => Math.round(v * 4) / 4;
const LOC_TTL = 30 * 60_000;
type G = typeof globalThis & { __omLoc?: Map<string, { at: number; loc: OmLocation }> };
const locCache = ((globalThis as G).__omLoc ??= new Map());

async function fetchChunk(chunk: { lat: number; lon: number }[], vars: string): Promise<OmLocation[]> {
  const lat = chunk.map((p) => p.lat.toFixed(2)).join(",");
  const lon = chunk.map((p) => p.lon.toFixed(2)).join(",");
  const url = `${BASE}?latitude=${lat}&longitude=${lon}&hourly=${vars}&wind_speed_unit=kn&timezone=GMT&past_days=1&forecast_days=7${key ? `&apikey=${key}` : ""}`;
  try {
    const res = await fetchJson<OmLocation | OmLocation[]>(url, { timeoutMs: 20000 });
    return Array.isArray(res) ? res : [res];
  } catch (e) {
    const m = (e as Error).message;
    if (/HTTP 429/.test(m)) throw new Error(`Open-Meteo rate limit reached (${m.split(": ").slice(1).join(": ") || "free tier is shared per IP address"}). Try again later, or set OPEN_METEO_API_KEY.`);
    throw e;
  }
}

/**
 * Hourly pressure-level data (past day + 7 days) for each point. Each 0.25° location is cached
 * for 30 min and only missing locations are requested; on provider failure, expired copies are
 * reused (callers expose staleness through the request-level cache).
 */
async function fetchLevels(points: { lat: number; lon: number }[], levels: number[]): Promise<OmLocation[]> {
  const vars = levels.flatMap((l) => [`wind_speed_${l}hPa`, `wind_direction_${l}hPa`, `temperature_${l}hPa`]).join(",");
  const keyOf = (p: { lat: number; lon: number }) => `${snap(p.lat)},${snap(p.lon)}|${vars}`;
  const now = Date.now();
  const missing = new Map<string, { lat: number; lon: number }>();
  for (const p of points) {
    const k = keyOf(p);
    const hit = locCache.get(k);
    if (!hit || now - hit.at > LOC_TTL) missing.set(k, { lat: snap(p.lat), lon: snap(p.lon) });
  }
  const todo = [...missing.entries()];
  try {
    for (let i = 0; i < todo.length; i += 50) {
      const chunk = todo.slice(i, i + 50);
      const locs = await fetchChunk(chunk.map(([, p]) => p), vars);
      chunk.forEach(([k], j) => locCache.set(k, { at: Date.now(), loc: locs[j] }));
    }
  } catch (e) {
    if (todo.some(([k]) => !locCache.has(k))) throw e; // nothing usable for some points
  }
  if (locCache.size > 20000) for (const [k, v] of locCache) if (now - v.at > LOC_TTL) locCache.delete(k);
  return points.map((p) => locCache.get(keyOf(p))!.loc);
}

/** Wind/temperature at a pressure altitude for each point at its own time (e.g. ETA over the point). */
export async function upperWindsAt(points: { lat: number; lon: number; time: Date }[], altFt: number) {
  const { upper, lower, w } = bracketLevels(altFt);
  const levels = [...new Set([upper, lower])];
  const k = `om:${altFt}:${points.map((p) => `${snap(p.lat)},${snap(p.lon)},${Math.floor(p.time.getTime() / 3600e3)}`).join(";")}`;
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
