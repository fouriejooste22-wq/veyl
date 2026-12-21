import { describe, it, expect } from "vitest";
import { parseHeader, parseFixes, parseNavaids, parseAirways, parseCifp, decodeCifpCoord, describeAltitude, approachType } from "./xplane";

// Synthetic TEST data only — identifiers are deliberately fictitious (TSTxx) and not real navigation data.
const FIX = `I
1101 Version - data cycle 2601, build 20260101, metadata FixXP1101. Copyright (c) 2026 Test
 10.000000000  20.000000000  TSTAA ENRT XX 2105423
 10.500000000  20.500000000  TSTAB TEST XX 2105423
99
`;
const NAV = `I
1150 Version - data cycle 2601, build 20260101, metadata NavXP1150.
3  10.00000000  21.00000000   1000  11520 130   -5.000  TSV  ENRT XX TEST VOR-DME
2  10.10000000  21.10000000      0    350  50    0.000   TN  ENRT XX TEST NDB
4  10.20000000  21.20000000      0  10990  18  90.000   ITST TEST XX 09 ILS-cat-I
99
`;
const AWY = `I
1100 Version - data cycle 2601, build 20260101, metadata AwyXP1100.
TSTAA XX 11 TSTAB XX 11 N 2 245 460 T999-T998
99
`;
const CIFP = `SID:010,1,TSTA1,RW09,TSTAA,XX,P,C,E   ,R, ,CF, ,TSV,XX,D, ,      ,0900,0100,0900,0050,D,+,02000,     ,18000, ,   ,    ,   , , , , , , , , ;
APPCH:020,I,I09,,TSTAB,XX,P,C,E  F, , ,IF, , , , , ,      ,    ,    ,    ,    , ,@,03000,     ,     , ,   ,    ,   , , , , , , , , ;
RWY:RW09,     ,      ,01000,      ,     ,     ,     ;N10000000,E020000000,0000;`;

describe("X-Plane nav data parsing", () => {
  it("reads the header cycle", () => {
    expect(parseHeader(FIX)).toMatchObject({ version: "1101", cycle: "2601", build: "20260101" });
  });
  it("parses fixes", () => {
    const f = parseFixes(FIX);
    expect(f).toHaveLength(2);
    expect(f[0]).toEqual({ ident: "TSTAA", lat: 10, lon: 20, airport: null, region: "XX" });
    expect(f[1].airport).toBe("TEST");
  });
  it("parses VOR and NDB, skips ILS", () => {
    const n = parseNavaids(NAV);
    expect(n.map((x) => x.kind)).toEqual(["VOR-DME", "NDB"]);
    expect(n[0].freq).toBe("115.20");
    expect(n[1].freq).toBe("350");
  });
  it("parses airways with multiple names", () => {
    const a = parseAirways(AWY);
    expect(a[0].airways).toEqual(["T999", "T998"]);
    expect(a[0].level).toBe("H");
  });
  it("parses CIFP legs and runway thresholds", () => {
    const { legs, runways } = parseCifp(CIFP);
    expect(legs).toHaveLength(2);
    expect(legs[0]).toMatchObject({ kind: "SID", name: "TSTA1", transition: "RW09", fix: "TSTAA", pathTerm: "CF", altDesc: "+", alt1: "02000" });
    expect(legs[1]).toMatchObject({ kind: "APPCH", name: "I09", altDesc: "@", alt1: "03000" });
    expect(runways[0]).toMatchObject({ ident: "RW09", lat: 10, lon: 20 });
  });
  it("decodes coordinates and helpers", () => {
    expect(decodeCifpCoord("N51284600")).toBeCloseTo(51.47944, 4);
    expect(decodeCifpCoord("W000271100")).toBeCloseTo(-0.45306, 4);
    expect(describeAltitude("+", "02000", "")).toBe("at or above 2000");
    expect(approachType("R27")).toBe("RNAV");
  });
});
