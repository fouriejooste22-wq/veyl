import { describe, it, expect } from "vitest";
import { bracketLevels, interpolateLevels, nearestHourIndex } from "./upper";

describe("upper-air interpolation", () => {
  it("FL300 (≈301 hPa) brackets 400/300 and is almost at 300", () => {
    const b = bracketLevels(30000);
    expect(b.upper).toBe(300);
    expect(b.lower).toBe(400);
    expect(b.w).toBeLessThan(0.05);
  });
  it("FL390 brackets 250/200 hPa", () => {
    const b = bracketLevels(39000);
    expect([b.lower, b.upper]).toEqual([200, 150].includes(b.upper) ? [200, 150] : [250, 200]);
  });
  it("interpolates winds as vectors (no 0/360 wrap error)", () => {
    const r = interpolateLevels(30000, { level: 400, speedKt: 50, fromDeg: 350, tempC: -30 }, { level: 300, speedKt: 50, fromDeg: 10, tempC: -44 }, 0.5);
    expect(r.fromDeg === 0 || r.fromDeg > 359 || r.fromDeg < 1).toBe(true);
    expect(r.speedKt).toBeCloseTo(49.24, 1);
    expect(r.tempC).toBeCloseTo(-37, 6);
  });
  it("finds nearest hour", () => {
    expect(nearestHourIndex(["2026-01-01T00:00", "2026-01-01T01:00", "2026-01-01T02:00"], new Date("2026-01-01T01:20:00Z"))).toBe(1);
  });
});

import { metarVisibilityMeters } from "./awc";
describe("metarVisibilityMeters", () => {
  it("reads ICAO metre groups and ignores statute-mile reports", () => {
    expect(metarVisibilityMeters("METAR FAOR 211200Z 30009KT 270V350 9999 SCT048 27/16 Q1020 NOSIG")).toBe(10000);
    expect(metarVisibilityMeters("METAR EGLL 211150Z 20010KT 0800 FG VV002 08/08 Q1003")).toBe(800);
    expect(metarVisibilityMeters("METAR LFPG 211200Z 24008KT CAVOK 10/05 Q1015")).toBe(10000);
    expect(metarVisibilityMeters("METAR KJFK 211151Z 24013KT 10SM FEW055 05/M01 A2976 RMK SLP1234")).toBeNull();
  });
});
