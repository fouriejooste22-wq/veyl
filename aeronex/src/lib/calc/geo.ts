/**
 * Geodesy on a spherical Earth (mean radius 3440.065 NM).
 * Spherical great-circle maths is the standard used for flight-planning distance
 * (error vs. WGS-84 ellipsoid is typically < 0.5 %).
 */
export const EARTH_RADIUS_NM = 3440.065;
export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

export interface LatLon {
  lat: number;
  lon: number;
}

export const norm360 = (d: number) => ((d % 360) + 360) % 360;
/** Normalise an angle to (-180, 180]. */
export const norm180 = (d: number) => {
  const x = norm360(d);
  return x > 180 ? x - 360 : x;
};

/** Great-circle distance in nautical miles (haversine). */
export function distanceNm(a: LatLon, b: LatLon): number {
  const φ1 = a.lat * DEG, φ2 = b.lat * DEG;
  const dφ = (b.lat - a.lat) * DEG, dλ = (b.lon - a.lon) * DEG;
  const h = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial true course (degrees) from a to b. */
export function initialCourse(a: LatLon, b: LatLon): number {
  const φ1 = a.lat * DEG, φ2 = b.lat * DEG, dλ = (b.lon - a.lon) * DEG;
  const y = Math.sin(dλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ);
  return norm360(Math.atan2(y, x) * RAD);
}

/** Point at fraction f (0..1) along the great circle from a to b. */
export function intermediatePoint(a: LatLon, b: LatLon, f: number): LatLon {
  const φ1 = a.lat * DEG, λ1 = a.lon * DEG, φ2 = b.lat * DEG, λ2 = b.lon * DEG;
  const δ = distanceNm(a, b) / EARTH_RADIUS_NM;
  if (δ === 0) return { ...a };
  const A = Math.sin((1 - f) * δ) / Math.sin(δ);
  const B = Math.sin(f * δ) / Math.sin(δ);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  return { lat: Math.atan2(z, Math.sqrt(x * x + y * y)) * RAD, lon: norm180(Math.atan2(y, x) * RAD) };
}

/** Destination point given start, true course (deg) and distance (NM). */
export function destinationPoint(a: LatLon, courseDeg: number, distNm: number): LatLon {
  const δ = distNm / EARTH_RADIUS_NM, θ = courseDeg * DEG;
  const φ1 = a.lat * DEG, λ1 = a.lon * DEG;
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: φ2 * RAD, lon: norm180(λ2 * RAD) };
}

/** Densify a great-circle segment into points no further apart than stepNm (for map lines). */
export function densify(a: LatLon, b: LatLon, stepNm = 50): LatLon[] {
  const d = distanceNm(a, b);
  const n = Math.max(1, Math.ceil(d / stepNm));
  const pts: LatLon[] = [];
  for (let i = 0; i <= n; i++) pts.push(intermediatePoint(a, b, i / n));
  return pts;
}

/** Cumulative along-route position: returns the point at distance `alongNm` on a polyline. */
export function pointAlong(points: LatLon[], alongNm: number): { point: LatLon; legIndex: number } {
  let remaining = Math.max(0, alongNm);
  for (let i = 0; i < points.length - 1; i++) {
    const d = distanceNm(points[i], points[i + 1]);
    if (remaining <= d || i === points.length - 2) {
      const f = d === 0 ? 0 : Math.min(1, remaining / d);
      return { point: intermediatePoint(points[i], points[i + 1], f), legIndex: i };
    }
    remaining -= d;
  }
  return { point: points[points.length - 1] ?? { lat: 0, lon: 0 }, legIndex: 0 };
}

/** Format decimal degrees as aviation coordinates, e.g. S26°08.02' E028°14.53'. */
export function formatLatLon(p: LatLon): string {
  const f = (v: number, pos: string, neg: string, w: number) => {
    const h = v >= 0 ? pos : neg;
    const a = Math.abs(v);
    const d = Math.floor(a);
    const m = (a - d) * 60;
    return `${h}${String(d).padStart(w, "0")}°${m.toFixed(2).padStart(5, "0")}'`;
  };
  return `${f(p.lat, "N", "S", 2)} ${f(p.lon, "E", "W", 3)}`;
}

/**
 * Parse ICAO-style coordinate route tokens:
 *  - 7/11 char: 2630S02815E (degrees+minutes)  - 5530N02000W
 *  - 4/7 char:  26S028E  (whole degrees)
 *  - ARINC 424 shorthand e.g. 5520N is NOT handled (ambiguous without context).
 */
export function parseCoordinateToken(tok: string): LatLon | null {
  let m = /^(\d{2})(\d{2})([NS])(\d{3})(\d{2})([EW])$/.exec(tok);
  if (m) {
    const lat = (+m[1] + +m[2] / 60) * (m[3] === "S" ? -1 : 1);
    const lon = (+m[4] + +m[5] / 60) * (m[6] === "W" ? -1 : 1);
    return valid(lat, lon);
  }
  m = /^(\d{2})([NS])(\d{3})([EW])$/.exec(tok);
  if (m) {
    const lat = +m[1] * (m[2] === "S" ? -1 : 1);
    const lon = +m[3] * (m[4] === "W" ? -1 : 1);
    return valid(lat, lon);
  }
  return null;
}
function valid(lat: number, lon: number): LatLon | null {
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** Encode a coordinate as an ICAO route token (degrees+minutes), e.g. 2630S02815E. */
export function toCoordinateToken(p: LatLon): string {
  const enc = (v: number, w: number) => {
    const a = Math.abs(v);
    let d = Math.floor(a);
    let m = Math.round((a - d) * 60);
    if (m === 60) { d += 1; m = 0; }
    return String(d).padStart(w, "0") + String(m).padStart(2, "0");
  };
  return `${enc(p.lat, 2)}${p.lat >= 0 ? "N" : "S"}${enc(p.lon, 3)}${p.lon >= 0 ? "E" : "W"}`;
}
