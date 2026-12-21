import { describe, it, expect } from "vitest";
import { msfsWorldPosition, toMsfsPln, toXplaneFms, icaoFpl } from "./export";
import { defaultPlanInput } from "../plan/types";
import type { RoutePoint } from "../route/types";

const pts: RoutePoint[] = [
  { ident: "XAAA", kind: "AIRPORT", lat: -26.1392, lon: 28.2425, via: "", segment: "DEP", source: "test" },
  { ident: "TSTA", kind: "FIX", lat: -27, lon: 27, via: "T1", segment: "ENR", source: "test", region: "XX" },
  { ident: "XBBB", kind: "AIRPORT", lat: -33.9649, lon: 18.6017, via: "DCT", segment: "ARR", source: "test" },
];

describe("simulator exports", () => {
  it("MSFS world position format", () => {
    expect(msfsWorldPosition(47.448975, -122.309153, 433)).toBe(`N47° 26' 56.31",W122° 18' 32.95",+000433.00`);
  });
  it("PLN contains waypoints, airway and cruise altitude", () => {
    const p = { ...defaultPlanInput(), departure: "XAAA", destination: "XBBB", cruiseFl: 370 };
    const x = toMsfsPln(p, pts, 5558, 151);
    expect(x).toContain("<CruisingAlt>37000</CruisingAlt>");
    expect(x).toContain('<ATCWaypoint id="TSTA">');
    expect(x).toContain("<ATCAirway>T1</ATCAirway>");
    expect(x).toContain("<RouteType>HighAlt</RouteType>");
    expect((x.match(/<ATCWaypoint /g) ?? []).length).toBe(3);
  });
  it("FMS v1100 structure", () => {
    const p = { ...defaultPlanInput(), departure: "XAAA", destination: "XBBB", cruiseFl: 370 };
    const f = toXplaneFms(p, pts, 5558, 151, "2601").split("\n");
    expect(f.slice(0, 4)).toEqual(["I", "1100 Version", "CYCLE 2601", "ADEP XAAA"]);
    expect(f).toContain("NUMENR 3");
    expect(f.some((l) => l.startsWith("11 TSTA T1 37000.000000"))).toBe(true);
  });
  it("ICAO FPL message", () => {
    const p = { ...defaultPlanInput(), departure: "XAAA", destination: "XBBB", alternate: "XCCC", callsign: "TST123", cruiseFl: 370, departureTimeUtc: "2026-12-21T14:05:00Z" };
    const m = icaoFpl(p, { icaoType: "A320", wake: "M", equipment: "SDE2E3FGHIJ1RWXY/LB1", routeString: "TSTA T1 TSTB", tasKt: 450, eetMin: 125, registration: "ZS-ABC" });
    expect(m).toContain("(FPL-TST123-IS");
    expect(m).toContain("-XAAA1405");
    expect(m).toContain("-N0450F370 TSTA T1 TSTB");
    expect(m).toContain("-XBBB0205 XCCC");
    expect(m).toContain("DOF/261221 REG/ZSABC");
  });
});
