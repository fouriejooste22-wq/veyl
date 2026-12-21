/**
 * Parsers for X-Plane 11/12 navigation data files (earth_fix.dat, earth_nav.dat, earth_awy.dat, CIFP/*.dat).
 * These files are NOT shipped with AERONEX. Users import data they are licensed to use, e.g. a Navigraph
 * subscription's "X-Plane 11/12" package or the data bundled with their own X-Plane installation.
 */

export interface XpHeader {
  version: string | null;
  cycle: string | null;
  build: string | null;
  copyright: string | null;
}

export function parseHeader(text: string): XpHeader {
  const lines = text.slice(0, 2000).split(/\r?\n/);
  const line = lines.find((l) => /Version/i.test(l)) ?? "";
  const cycle = /cycle\s+(\d{4})/i.exec(line)?.[1] ?? null;
  const build = /build\s+(\d{8})/i.exec(line)?.[1] ?? null;
  const version = /^\s*(\d{4})\s+Version/i.exec(line)?.[1] ?? null;
  const copyright = /Copyright\s*(?:\(c\)|©)?\s*(.*)$/i.exec(line)?.[1]?.trim() ?? null;
  return { version, cycle, build, copyright };
}

const dataLines = (text: string) =>
  text.split(/\r?\n/).filter((l, i) => i > 1 && l.trim() !== "" && l.trim() !== "99");

export interface XpFix { ident: string; lat: number; lon: number; region: string; airport: string | null; }

/** earth_fix.dat: "lat lon ident ENRT|airport region [type] [spoken]" */
export function parseFixes(text: string): XpFix[] {
  const out: XpFix[] = [];
  for (const l of dataLines(text)) {
    const p = l.trim().split(/\s+/);
    if (p.length < 5) continue;
    const lat = Number(p[0]), lon = Number(p[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({ ident: p[2], lat, lon, airport: p[3] === "ENRT" ? null : p[3], region: p[4] });
  }
  return out;
}

export interface XpNavaid { kind: string; ident: string; name: string; lat: number; lon: number; elevFt: number; freq: string; region: string; airport: string | null; }

/** earth_nav.dat — imports NDB (2), VOR (3) and standalone DME (13). ILS components are skipped. */
export function parseNavaids(text: string): XpNavaid[] {
  const out: XpNavaid[] = [];
  for (const l of dataLines(text)) {
    const p = l.trim().split(/\s+/);
    const code = Number(p[0]);
    if (![2, 3, 13].includes(code) || p.length < 11) continue;
    const lat = Number(p[1]), lon = Number(p[2]);
    const elev = Number(p[3]);
    const rawFreq = Number(p[4]);
    const ident = p[7];
    const terminal = p[8];
    const region = p[9];
    const name = p.slice(10).join(" ");
    let kind = code === 2 ? "NDB" : code === 3 ? "VOR" : "DME";
    if (code === 3 && /VORTAC/.test(name)) kind = "VORTAC";
    else if (code === 3 && /VOR[-/ ]?DME/.test(name)) kind = "VOR-DME";
    const freq = code === 2 ? String(rawFreq) : (rawFreq / 100).toFixed(2);
    out.push({ kind, ident, name, lat, lon, elevFt: elev, freq, region, airport: terminal === "ENRT" ? null : terminal });
  }
  return out;
}

export interface XpAirwaySeg { fromIdent: string; fromRegion: string; fromType: string; toIdent: string; toRegion: string; toType: string; direction: string; level: string; baseFl: number; topFl: number; airways: string[]; }

/** earth_awy.dat (1100): "A REG T B REG T DIR LEVEL BASE TOP NAME1-NAME2" */
export function parseAirways(text: string): XpAirwaySeg[] {
  const out: XpAirwaySeg[] = [];
  for (const l of dataLines(text)) {
    const p = l.trim().split(/\s+/);
    if (p.length < 11) continue;
    out.push({
      fromIdent: p[0], fromRegion: p[1], fromType: p[2], toIdent: p[3], toRegion: p[4], toType: p[5],
      direction: p[6], level: p[7] === "1" ? "L" : p[7] === "2" ? "H" : p[7], baseFl: Number(p[8]), topFl: Number(p[9]),
      airways: p[10].split("-").filter(Boolean),
    });
  }
  return out;
}

export interface CifpLeg {
  kind: "SID" | "STAR" | "APPCH";
  seq: number; routeType: string; name: string; transition: string; fix: string; fixRegion: string;
  pathTerm: string; altDesc: string; alt1: string; alt2: string; speed: string; course: string; dist: string; raw: string;
}
export interface CifpRunway { ident: string; lat: number; lon: number; raw: string; }

/** Decode CIFP coordinate like N51284600 / W000271100 (deg min sec hundredths). */
export function decodeCifpCoord(s: string): number | null {
  const m = /^([NSEW])(\d{2,3})(\d{2})(\d{2})(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const v = +m[2] + +m[3] / 60 + (+m[4] + +m[5] / 100) / 3600;
  return m[1] === "S" || m[1] === "W" ? -v : v;
}

/** Parse one CIFP airport file (X-Plane XP-CIFP format, ARINC-424 derived). */
export function parseCifp(text: string): { legs: CifpLeg[]; runways: CifpRunway[] } {
  const legs: CifpLeg[] = [];
  const runways: CifpRunway[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^(SID|STAR|APPCH|RWY):(.*)$/.exec(line.trim());
    if (!m) continue;
    if (m[1] === "RWY") {
      const [head, coords] = m[2].split(";");
      const ident = head.split(",")[0].trim();
      const c = (coords ?? "").split(",");
      const lat = decodeCifpCoord(c[0] ?? ""), lon = decodeCifpCoord(c[1] ?? "");
      if (lat != null && lon != null) runways.push({ ident, lat, lon, raw: line });
      continue;
    }
    const body = m[2].replace(/;\s*$/, "");
    const f = body.split(",").map((x) => x.trim());
    // f[0] = sequence number
    const altIdx = findAltitudeFields(f);
    legs.push({
      kind: m[1] as CifpLeg["kind"], seq: Number(f[0]) || 0, routeType: f[1] ?? "", name: f[2] ?? "", transition: f[3] ?? "",
      fix: f[4] ?? "", fixRegion: f[5] ?? "", pathTerm: f[11] ?? "", course: f[20] ?? "", dist: f[21] ?? "",
      altDesc: altIdx ? f[altIdx - 1] ?? "" : "", alt1: altIdx ? f[altIdx] ?? "" : "", alt2: altIdx ? f[altIdx + 1] ?? "" : "",
      speed: altIdx ? f[altIdx + 4] ?? "" : "", raw: line.trim(),
    });
  }
  return { legs, runways };
}

/** Locate the "altitude 1" column: the first numeric/FL field at index ≥ 22 preceded by a ≤1-char description. */
function findAltitudeFields(f: string[]): number | null {
  for (let i = 22; i < Math.min(f.length, 28); i++) {
    if (/^(FL\d{3}|\d{5})$/.test(f[i]) && (f[i - 1] ?? "").length <= 1) return i;
  }
  return null;
}

export function describeAltitude(desc: string, a1: string, a2: string): string {
  const fmt = (a: string) => (a.startsWith("FL") ? a : a ? `${Number(a)}` : "");
  if (!a1) return "";
  switch (desc) {
    case "+": return `at or above ${fmt(a1)}`;
    case "-": return `at or below ${fmt(a1)}`;
    case "B": return `between ${fmt(a2)} and ${fmt(a1)}`;
    case "":
    case "@": return `at ${fmt(a1)}`;
    default: return `${desc} ${fmt(a1)}${a2 ? "/" + fmt(a2) : ""}`;
  }
}

/** Approach type from the ARINC approach identifier's first letter. */
export function approachType(name: string): string {
  const map: Record<string, string> = { I: "ILS", L: "LOC", B: "LOC/BC", R: "RNAV", H: "RNP", D: "VOR/DME", V: "VOR", S: "VOR", N: "NDB", Q: "NDB/DME", X: "LDA", U: "SDF", G: "IGS", J: "GLS", P: "GPS", F: "FMS" };
  return map[name[0]] ?? "APPROACH";
}
