import "server-only";
import { cached, fetchJson } from "../server/cache";
import type { CloudLayer, Metar, Pirep, Sigmet, Taf, TafPeriod } from "./types";

/**
 * NOAA Aviation Weather Center Data API (https://aviationweather.gov/data/api/).
 * Free, no key. Limits: ≤100 requests/min, include a User-Agent. Data is US-government public domain.
 */
const BASE = "https://aviationweather.gov/api/data";
export const AWC_SOURCE = "NOAA Aviation Weather Center (aviationweather.gov)";

type Raw = Record<string, unknown>;
const n = (v: unknown): number | null => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const iso = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return new Date(v * 1000).toISOString();
  const d = new Date(String(v).replace(" ", "T") + (/Z|[+-]\d\d:?\d\d$/.test(String(v)) ? "" : "Z"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const clouds = (v: unknown): CloudLayer[] => (Array.isArray(v) ? v.map((c: Raw) => ({ cover: String(c.cover ?? ""), baseFt: n(c.base), type: (c.type as string) ?? null })) : []);
const wdir = (v: unknown): number | "VRB" | null => (v === "VRB" ? "VRB" : n(v));

export function visibilityToMeters(v: string | null): number | null {
  if (v == null) return null;
  const s = String(v).replace("+", "").trim();
  let sm: number;
  if (s.includes("/")) {
    const parts = s.split(" ");
    sm = parts.reduce((a, p) => { if (p.includes("/")) { const [x, y] = p.split("/").map(Number); return a + x / y; } return a + Number(p); }, 0);
  } else sm = Number(s);
  if (!Number.isFinite(sm)) return null;
  return Math.min(9999, Math.round(sm * 1609.344));
}

/**
 * Visibility in metres from the METAR's own visibility group when it is reported in metres
 * (ICAO format, e.g. "9999", "0800", "CAVOK"). AWC's JSON converts everything to statute
 * miles capped at "6+", which loses information (9999 = 10 km or more). Returns null for
 * statute-mile reports so the caller can fall back to AWC's value.
 */
export function metarVisibilityMeters(raw: string): number | null {
  const toks = raw.trim().split(/\s+/);
  for (const t of toks.slice(2)) {
    if (/^(RMK|TEMPO|BECMG|NOSIG)$/.test(t)) break;
    if (t === "CAVOK") return 10000;
    const m = /^(\d{4})(NDV)?$/.exec(t);
    if (m) return m[1] === "9999" ? 10000 : Number(m[1]);
  }
  return null;
}

export function ceilingOf(cl: CloudLayer[], vertVisFt?: number | null): number | null {
  const c = cl.filter((x) => ["BKN", "OVC", "OVX"].includes(x.cover) && x.baseFt != null).map((x) => x.baseFt!);
  if (vertVisFt != null) c.push(vertVisFt);
  return c.length ? Math.min(...c) : null;
}

/** FAA flight category from ceiling (ft) and visibility (SM). */
export function flightCategory(ceilingFt: number | null, visSm: number | null): Metar["flightCategory"] {
  if (visSm == null && ceilingFt == null) return null;
  const c = ceilingFt ?? Infinity, v = visSm ?? Infinity;
  if (c < 500 || v < 1) return "LIFR";
  if (c < 1000 || v < 3) return "IFR";
  if (c <= 3000 || v <= 5) return "MVFR";
  return "VFR";
}

export function normaliseMetar(r: Raw): Metar {
  const cl = clouds(r.clouds);
  const vis = r.visib == null || String(r.visib).trim() === "" ? null : String(r.visib);
  const visM = metarVisibilityMeters(String(r.rawOb ?? "")) ?? visibilityToMeters(vis);
  const ceil = ceilingOf(cl, n(r.vertVis));
  const fc = (["VFR", "MVFR", "IFR", "LIFR"].includes(String(r.fltCat)) ? r.fltCat : flightCategory(ceil, visM != null ? visM / 1609.344 : null)) as Metar["flightCategory"];
  return {
    station: String(r.icaoId ?? ""), name: (r.name as string) ?? null, observed: iso(r.obsTime ?? r.reportTime), raw: String(r.rawOb ?? ""),
    tempC: n(r.temp), dewpointC: n(r.dewp), windDir: wdir(r.wdir), windKt: n(r.wspd), gustKt: n(r.wgst), visibility: vis, visibilityM: visM,
    qnhHpa: n(r.altim), wx: (r.wxString as string) ?? null, clouds: cl, ceilingFt: ceil, flightCategory: fc, lat: n(r.lat), lon: n(r.lon),
  };
}

export function normaliseTaf(r: Raw): Taf {
  const periods: TafPeriod[] = Array.isArray(r.fcsts) ? (r.fcsts as Raw[]).map((f) => ({
    from: iso(f.timeFrom), to: iso(f.timeTo), change: (f.fcstChange as string) ?? null, probability: n(f.probability),
    windDir: wdir(f.wdir), windKt: n(f.wspd), gustKt: n(f.wgst), visibility: f.visib == null || String(f.visib).trim() === "" ? null : String(f.visib), wx: (f.wxString as string) ?? null, clouds: clouds(f.clouds),
  })) : [];
  return { station: String(r.icaoId ?? ""), issued: iso(r.issueTime), validFrom: iso(r.validTimeFrom), validTo: iso(r.validTimeTo), raw: String(r.rawTAF ?? ""), periods };
}

const cleanIds = (ids: string[]) => [...new Set(ids.map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z0-9]{3,4}$/.test(s)))].slice(0, 40);

export async function getMetars(ids: string[]) {
  const list = cleanIds(ids);
  if (!list.length) return { value: [] as Metar[], cachedAt: Date.now(), stale: false };
  return cached(`metar:${list.join(",")}`, 5 * 60_000, async () => {
    const rows = await fetchJson<Raw[]>(`${BASE}/metar?ids=${list.join(",")}&format=json`);
    return (Array.isArray(rows) ? rows : []).map(normaliseMetar);
  });
}

export async function getTafs(ids: string[]) {
  const list = cleanIds(ids);
  if (!list.length) return { value: [] as Taf[], cachedAt: Date.now(), stale: false };
  return cached(`taf:${list.join(",")}`, 15 * 60_000, async () => {
    const rows = await fetchJson<Raw[]>(`${BASE}/taf?ids=${list.join(",")}&format=json`);
    return (Array.isArray(rows) ? rows : []).map(normaliseTaf);
  });
}

const coordsOf = (v: unknown): [number, number][] =>
  Array.isArray(v) ? (v as Raw[]).map((c) => [Number(c.lon), Number(c.lat)] as [number, number]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) : [];

/** International SIGMETs (worldwide) + US domestic SIGMETs/AIRMETs. */
export async function getSigmets() {
  return cached("sigmets", 10 * 60_000, async () => {
    const [intl, us] = await Promise.allSettled([
      fetchJson<Raw[]>(`${BASE}/isigmet?format=json`),
      fetchJson<Raw[]>(`${BASE}/airsigmet?format=json`),
    ]);
    if (intl.status === "rejected" && us.status === "rejected") throw intl.reason;
    const out: Sigmet[] = [];
    if (intl.status === "fulfilled" && Array.isArray(intl.value)) for (const s of intl.value) out.push({
      id: `I-${s.icaoId ?? ""}-${s.seriesId ?? ""}-${s.validTimeFrom ?? ""}`, kind: "SIGMET", hazard: String(s.hazard ?? ""), qualifier: (s.qualifier as string) ?? null,
      fir: (s.firName as string) ?? (s.firId as string) ?? null, validFrom: iso(s.validTimeFrom), validTo: iso(s.validTimeTo), baseFt: n(s.base), topFt: n(s.top),
      raw: String(s.rawSigmet ?? ""), coords: coordsOf(s.coords),
    });
    if (us.status === "fulfilled" && Array.isArray(us.value)) for (const s of us.value) out.push({
      id: `U-${s.airSigmetType ?? ""}-${s.hazard ?? ""}-${s.validTimeFrom ?? ""}-${out.length}`, kind: String(s.airSigmetType ?? "SIGMET"), hazard: String(s.hazard ?? ""),
      qualifier: s.severity != null ? `SEV ${s.severity}` : null, fir: "USA", validFrom: iso(s.validTimeFrom), validTo: iso(s.validTimeTo),
      baseFt: n(s.altitudeLow1), topFt: n(s.altitudeHi1), raw: String(s.rawAirSigmet ?? ""), coords: coordsOf(s.coords),
    });
    return out;
  });
}

const SEVERITY = ["NEG", "SMTH", "TRC", "LGT", "LGT-MOD", "MOD", "MOD-SEV", "SEV", "SEV-EXTM", "EXTM"];
/** Most severe of the reported intensity layers ("" / missing = not reported). */
export function worstIntensity(...vals: unknown[]): string | null {
  const v = vals.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().toUpperCase());
  if (!v.length) return null;
  return v.sort((a, b) => SEVERITY.indexOf(b) - SEVERITY.indexOf(a))[0];
}

export async function getPireps(bbox?: { south: number; west: number; north: number; east: number }) {
  // AWC requires a bbox (or station) for PIREPs; default to the whole world.
  const bb = bbox ?? { south: -90, west: -180, north: 90, east: 180 };
  const b = `&bbox=${[bb.south, bb.west, bb.north, bb.east].map((x) => x.toFixed(1)).join(",")}`;
  return cached(`pirep${b}`, 10 * 60_000, async () => {
    const rows = await fetchJson<Raw[]>(`${BASE}/pirep?format=json&age=3${b}`);
    return (Array.isArray(rows) ? rows : []).filter((r) => r.lat != null && r.lon != null).map((r, i): Pirep => {
      const tb = worstIntensity(r.tbInt1, r.tbInt2);
      const ic = worstIntensity(r.icgInt1, r.icgInt2);
      return { id: String(r.pirepId ?? i), observed: iso(r.obsTime), aircraft: (r.acType as string) ?? null, altitudeFt: n(r.fltLvl) != null ? n(r.fltLvl)! * 100 : null,
        lat: Number(r.lat), lon: Number(r.lon), turbulence: tb, icing: ic, raw: String(r.rawOb ?? "") };
    });
  });
}
