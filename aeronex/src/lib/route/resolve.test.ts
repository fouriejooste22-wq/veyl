import { describe, it, expect } from "vitest";
import { resolveRoute, airwayPath } from "./resolve";
import type { NavLookup, NavCandidate, AirwaySegment, ProcLeg } from "./types";

// Synthetic TEST navigation data (fictitious identifiers) — exercises the algorithm only.
const pts: NavCandidate[] = [
  { ident: "TSTA", kind: "FIX", name: null, lat: 0, lon: 1, region: "XX", source: "navdata" },
  { ident: "TSTB", kind: "FIX", name: null, lat: 0, lon: 2, region: "XX", source: "navdata" },
  { ident: "TSTC", kind: "FIX", name: null, lat: 0, lon: 3, region: "XX", source: "navdata" },
  { ident: "TSTD", kind: "FIX", name: null, lat: 0, lon: 4, region: "XX", source: "navdata" },
  { ident: "DUP", kind: "FIX", name: null, lat: 0, lon: 2.5, region: "XX", source: "navdata" },
  { ident: "DUP", kind: "FIX", name: null, lat: 50, lon: 50, region: "YY", source: "navdata" },
];
const seg = (a: string, b: string, dir = "N"): AirwaySegment => {
  const A = pts.find((p) => p.ident === a)!, B = pts.find((p) => p.ident === b)!;
  return { airway: "T1", fromIdent: a, fromRegion: "XX", fromLat: A.lat, fromLon: A.lon, toIdent: b, toRegion: "XX", toLat: B.lat, toLon: B.lon, direction: dir, level: "H", baseFl: 0, topFl: 600 };
};
const airways: Record<string, AirwaySegment[]> = { T1: [seg("TSTA", "TSTB"), seg("TSTB", "TSTC"), seg("TSTC", "TSTD", "F")] };
const procs: ProcLeg[] = [
  { kind: "SID", name: "TST1", transition: "RW09", routeType: "1", seq: 10, fix: "TSTA", fixRegion: "XX", pathTerm: "CF", altDesc: "+", alt1: "05000", alt2: "", speed: "" },
];
const airports: Record<string, NavCandidate & { elevFt: number }> = {
  XAAA: { ident: "XAAA", kind: "AIRPORT", name: "Test A", lat: 0, lon: 0, region: null, source: "ourairports", elevFt: 100 },
  XBBB: { ident: "XBBB", kind: "AIRPORT", name: "Test B", lat: 0, lon: 5, region: null, source: "ourairports", elevFt: 200 },
};
const nav = (withData = true): NavLookup => ({
  airport: (i) => airports[i] ?? null,
  candidates: (i) => pts.filter((p) => p.ident === i),
  airwaySegments: (a) => (withData ? airways[a] ?? [] : []),
  procedureLegs: (ap, k, n) => procs.filter((p) => p.kind === k && p.name === n && ap === "XAAA"),
  procedureNames: (ap, k) => (ap === "XAAA" && k === "SID" ? ["TST1"] : []),
  hasNavdata: () => withData,
});

describe("route resolution", () => {
  it("expands an airway between entry and exit", () => {
    const r = resolveRoute({ departure: "XAAA", destination: "XBBB", route: "TSTA T1 TSTC" }, nav());
    expect(r.points.map((p) => p.ident)).toEqual(["XAAA", "TSTA", "TSTB", "TSTC", "XBBB"]);
    expect(r.points[2].via).toBe("T1");
    expect(r.issues.filter((i) => i.level === "error")).toHaveLength(0);
  });
  it("flags a one-way airway flown backwards", () => {
    const r = resolveRoute({ departure: "XBBB", destination: "XAAA", route: "TSTD T1 TSTB" }, nav());
    expect(r.issues.some((i) => /one-way/.test(i.message))).toBe(true);
  });
  it("reports unknown fixes and entry not on airway", () => {
    const r = resolveRoute({ departure: "XAAA", destination: "XBBB", route: "NOPE DCT DUP T1 TSTC" }, nav());
    expect(r.issues.some((i) => i.message === "Unknown fix NOPE.")).toBe(true);
    expect(r.issues.some((i) => /not on airway T1/.test(i.message))).toBe(true);
  });
  it("resolves ambiguous identifiers to the nearest candidate", () => {
    const r = resolveRoute({ departure: "XAAA", destination: "XBBB", route: "DUP" }, nav());
    expect(r.points[1].lat).toBe(0);
  });
  it("accepts coordinates and speed/level groups", () => {
    const r = resolveRoute({ departure: "XAAA", destination: "XBBB", route: "N0450F350 0030N00200E DCT TSTD/N0440F370" }, nav());
    expect(r.points.map((p) => p.ident)).toEqual(["XAAA", "0030N00200E", "TSTD", "XBBB"]);
  });
  it("expands a SID named in the route string with constraints", () => {
    const r = resolveRoute({ departure: "XAAA", destination: "XBBB", route: "TST1 TSTA DCT TSTD", departureRunway: "09" }, nav());
    expect(r.points[1]).toMatchObject({ ident: "TSTA", segment: "SID", altConstraint: "at or above 5000" });
    expect(r.routeString.startsWith("TST1")).toBe(true);
  });
  it("explains missing airway data", () => {
    const r = resolveRoute({ departure: "XAAA", destination: "XBBB", route: "TSTA T1 TSTC" }, nav(false));
    expect(r.issues.some((i) => /no airway data is imported/.test(i.message))).toBe(true);
  });
  it("airwayPath BFS", () => {
    const p = airwayPath(airways.T1, { ident: "TSTA", lat: 0, lon: 1 }, "TSTD");
    expect(p!.path.map((x) => x.ident)).toEqual(["TSTB", "TSTC", "TSTD"]);
    expect(p!.wrongWay).toBe(false);
  });
});
