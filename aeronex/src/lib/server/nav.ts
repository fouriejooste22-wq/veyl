import "server-only";
import { navDb, navMeta } from "./db";
import type { AirwaySegment, NavCandidate, NavLookup, ProcLeg } from "../route/types";
import { approachType } from "../navdata/xplane";

export interface AirportRow {
  icao: string; ident: string; type: string; name: string; lat: number; lon: number; elev_ft: number | null;
  continent: string; country: string; region: string; city: string; scheduled: number; iata: string | null;
  local_code: string | null; home_link: string | null; wikipedia: string | null; keywords: string | null; tz: string | null;
}
export interface RunwayRow {
  airport: string; length_ft: number | null; width_ft: number | null; surface: string; lighted: number; closed: number;
  le_ident: string; le_lat: number | null; le_lon: number | null; le_elev_ft: number | null; le_heading_true: number | null; le_displaced_ft: number | null;
  he_ident: string; he_lat: number | null; he_lon: number | null; he_elev_ft: number | null; he_heading_true: number | null; he_displaced_ft: number | null;
}

export function navStatus() {
  const meta = navMeta();
  const counts = (k: string) => { try { return JSON.parse(meta[k] ?? "null"); } catch { return null; } };
  return {
    ourairports: meta.ourairports_built_at ? { builtAt: meta.ourairports_built_at, counts: counts("ourairports_counts") } : null,
    navdata: meta.navdata_imported_at
      ? { importedAt: meta.navdata_imported_at, cycle: meta.airac_cycle ?? null, source: meta.navdata_source ?? null, copyright: meta.navdata_copyright ?? null, counts: counts("navdata_counts") }
      : null,
  };
}

export function getAirport(icao: string): AirportRow | null {
  const k = icao.trim().toUpperCase();
  const db = navDb();
  return (db.prepare("SELECT * FROM airports WHERE icao=?").get(k) as AirportRow | undefined)
    ?? (db.prepare("SELECT * FROM airports WHERE iata=? AND type IN ('large_airport','medium_airport') ORDER BY type LIMIT 1").get(k) as AirportRow | undefined)
    ?? null;
}

export function searchAirports(q: string, limit = 30): AirportRow[] {
  const s = q.trim().toUpperCase();
  if (!s) return [];
  const db = navDb();
  const like = `%${q.trim()}%`;
  return db.prepare(`
    SELECT a.*, CASE WHEN a.icao=? THEN 0 WHEN a.iata=? THEN 1 WHEN a.icao LIKE ? THEN 2 ELSE 3 END AS rank,
           CASE a.type WHEN 'large_airport' THEN 0 WHEN 'medium_airport' THEN 1 WHEN 'small_airport' THEN 2 ELSE 3 END AS trank
    FROM airports a LEFT JOIN countries c ON c.code=a.country
    WHERE a.icao=? OR a.iata=? OR a.icao LIKE ? OR a.name LIKE ? OR a.city LIKE ? OR c.name LIKE ? OR a.keywords LIKE ?
    ORDER BY rank, trank, a.name LIMIT ?`).all(s, s, s + "%", s, s, s + "%", like, like, like, like, limit) as AirportRow[];
}

export const getRunways = (icao: string) => navDb().prepare("SELECT * FROM runways WHERE airport=? ORDER BY closed, length_ft DESC").all(icao) as RunwayRow[];
export const getFrequencies = (icao: string) => navDb().prepare("SELECT type, description, mhz FROM frequencies WHERE airport=? ORDER BY type").all(icao) as { type: string; description: string; mhz: number }[];
export const countryName = (code: string) => (navDb().prepare("SELECT name FROM countries WHERE code=?").get(code) as { name: string } | undefined)?.name ?? code;
export const regionName = (code: string) => (navDb().prepare("SELECT name FROM regions WHERE code=?").get(code) as { name: string } | undefined)?.name ?? code;

export function navaidsNear(lat: number, lon: number, radiusDeg = 0.6) {
  return navDb().prepare(`SELECT ident, kind, name, lat, lon, freq, channel, magvar, source FROM navpoints
    WHERE kind<>'FIX' AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? ORDER BY (lat-?)*(lat-?)+(lon-?)*(lon-?) LIMIT 25`)
    .all(lat - radiusDeg, lat + radiusDeg, lon - radiusDeg, lon + radiusDeg, lat, lat, lon, lon);
}

export interface Bbox { west: number; south: number; east: number; north: number; }
const bboxWhere = (b: Bbox) => (b.west <= b.east ? "lon BETWEEN @west AND @east" : "(lon >= @west OR lon <= @east)") + " AND lat BETWEEN @south AND @north";

export function airportsInBbox(b: Bbox, zoom: number, limit = 1500) {
  const types = zoom >= 8 ? "('large_airport','medium_airport','small_airport')" : zoom >= 5 ? "('large_airport','medium_airport')" : "('large_airport')";
  return navDb().prepare(`SELECT icao, iata, name, type, lat, lon, elev_ft FROM airports WHERE type IN ${types} AND ${bboxWhere(b)} ORDER BY type LIMIT ${limit}`).all(b);
}
export function navaidsInBbox(b: Bbox, kinds: "navaids" | "fixes", limit = 3000) {
  const k = kinds === "fixes" ? "kind='FIX' AND airport IS NULL" : "kind<>'FIX'";
  // Prefer AIRAC data where present
  const hasNav = (navDb().prepare("SELECT 1 FROM navpoints WHERE source='navdata' AND kind<>'FIX' LIMIT 1").get() != null);
  const src = kinds === "navaids" && hasNav ? "AND source='navdata'" : "";
  return navDb().prepare(`SELECT ident, kind, name, lat, lon, freq, region, source FROM navpoints WHERE ${k} ${src} AND ${bboxWhere(b)} LIMIT ${limit}`).all(b);
}
export function airwaysInBbox(b: Bbox, level: "H" | "L" | "all", limit = 8000) {
  const lv = level === "all" ? "" : `AND (level='${level}' OR level='B')`;
  const w = b.west <= b.east ? "((from_lon BETWEEN @west AND @east) OR (to_lon BETWEEN @west AND @east))" : "(from_lon >= @west OR from_lon <= @east OR to_lon >= @west OR to_lon <= @east)";
  return navDb().prepare(`SELECT airway, from_ident, from_lat, from_lon, to_ident, to_lat, to_lon, level, direction FROM airway_segments
    WHERE ${w} AND ((from_lat BETWEEN @south AND @north) OR (to_lat BETWEEN @south AND @north)) ${lv} LIMIT ${limit}`).all(b);
}

export function procedureSummary(icao: string) {
  const rows = navDb().prepare("SELECT kind, name, transition, route_type FROM procedures WHERE airport=? GROUP BY kind, name, transition ORDER BY kind, name, transition").all(icao) as { kind: string; name: string; transition: string; route_type: string }[];
  const map = new Map<string, { kind: string; name: string; type?: string; runways: string[]; transitions: string[] }>();
  for (const r of rows) {
    const key = r.kind + ":" + r.name;
    if (!map.has(key)) map.set(key, { kind: r.kind, name: r.name, type: r.kind === "APPCH" ? approachType(r.name) : undefined, runways: [], transitions: [] });
    const e = map.get(key)!;
    const t = r.transition.trim();
    if (!t) continue;
    if (/^RW/.test(t) || t === "ALL") e.runways.push(t);
    else if (r.kind !== "APPCH" || r.route_type === "A") e.transitions.push(t);
  }
  return [...map.values()];
}

export function procedureDetail(icao: string, kind: string, name: string) {
  return navDb().prepare("SELECT transition, route_type, seq, fix, fix_region, path_term, alt_desc, alt1, alt2, speed, course, dist FROM procedures WHERE airport=? AND kind=? AND name=? ORDER BY transition, seq").all(icao, kind, name);
}

export function navLookup(): NavLookup {
  const db = navDb();
  const hasNav = db.prepare("SELECT 1 FROM airway_segments LIMIT 1").get() != null || db.prepare("SELECT 1 FROM navpoints WHERE source='navdata' LIMIT 1").get() != null;
  const qCand = db.prepare("SELECT ident, kind, name, lat, lon, region, source, freq FROM navpoints WHERE ident=?");
  const qAwy = db.prepare("SELECT * FROM airway_segments WHERE airway=?");
  const qProc = db.prepare("SELECT * FROM procedures WHERE airport=? AND kind=? AND name=? ORDER BY seq");
  const qProcNames = db.prepare("SELECT DISTINCT name FROM procedures WHERE airport=? AND kind=?");
  return {
    hasNavdata: () => hasNav,
    airport(icao) {
      const a = getAirport(icao);
      return a ? { ident: a.icao, kind: "AIRPORT", name: a.name, lat: a.lat, lon: a.lon, region: null, source: "ourairports", elevFt: a.elev_ft } : null;
    },
    candidates(ident) {
      const c = qCand.all(ident) as NavCandidate[];
      if (!c.length && /^[A-Z]{4}$/.test(ident)) {
        const a = getAirport(ident);
        if (a && a.icao === ident) return [{ ident: a.icao, kind: "AIRPORT", name: a.name, lat: a.lat, lon: a.lon, region: null, source: "ourairports" }];
      }
      return c;
    },
    airwaySegments(airway) {
      return (qAwy.all(airway) as Record<string, unknown>[]).map((r) => ({
        airway: r.airway as string, fromIdent: r.from_ident as string, fromRegion: r.from_region as string, fromLat: r.from_lat as number, fromLon: r.from_lon as number,
        toIdent: r.to_ident as string, toRegion: r.to_region as string, toLat: r.to_lat as number, toLon: r.to_lon as number,
        direction: r.direction as string, level: r.level as string, baseFl: r.base_fl as number, topFl: r.top_fl as number,
      })) as AirwaySegment[];
    },
    procedureLegs(airport, kind, name) {
      return (qProc.all(airport, kind, name) as Record<string, string | number>[]).map((r) => ({
        kind, name, transition: String(r.transition ?? "").trim(), routeType: String(r.route_type ?? ""), seq: Number(r.seq),
        fix: (r.fix as string) || null, fixRegion: (r.fix_region as string) || null, pathTerm: String(r.path_term ?? ""),
        altDesc: String(r.alt_desc ?? ""), alt1: String(r.alt1 ?? ""), alt2: String(r.alt2 ?? ""), speed: String(r.speed ?? ""),
      })) as ProcLeg[];
    },
    procedureNames: (airport, kind) => (qProcNames.all(airport, kind) as { name: string }[]).map((r) => r.name),
  };
}
