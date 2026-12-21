import { describe, it, expect } from "vitest";
import { distanceNm, initialCourse, parseCoordinateToken, toCoordinateToken, destinationPoint, intermediatePoint } from "./geo";
import { isaTempC, pressureAtAltitude, altitudeForPressure, machToTas, casToTas, tasToCas } from "./atmosphere";
import { windTriangle, runwayWindComponents, windToUV, uvToWind } from "./wind";
import { computeProfile } from "./profile";
import { computeFuelPlan, computeMassPlan, DEFAULT_FUEL_POLICY } from "./fuel";
import { computeWb, insideEnvelope } from "./wb";
import { getTemplate } from "../aircraft/catalog";

describe("geodesy", () => {
  it("one degree of latitude is 60 NM", () => {
    expect(distanceNm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(60.04, 1);
  });
  it("course east along equator is 090", () => {
    expect(initialCourse({ lat: 0, lon: 0 }, { lat: 0, lon: 10 })).toBeCloseTo(90, 6);
  });
  it("destination point round-trips with distance", () => {
    const a = { lat: -26.1, lon: 28.2 };
    const b = destinationPoint(a, 215, 400);
    expect(distanceNm(a, b)).toBeCloseTo(400, 3);
    expect(initialCourse(a, b)).toBeCloseTo(215, 3);
  });
  it("midpoint is equidistant", () => {
    const a = { lat: 51.47, lon: -0.46 }, b = { lat: 40.64, lon: -73.78 };
    const m = intermediatePoint(a, b, 0.5);
    expect(distanceNm(a, m)).toBeCloseTo(distanceNm(m, b), 3);
  });
  it("parses ICAO coordinate tokens", () => {
    expect(parseCoordinateToken("2630S02815E")).toEqual({ lat: -26.5, lon: 28.25 });
    expect(parseCoordinateToken("55N020W")).toEqual({ lat: 55, lon: -20 });
    expect(parseCoordinateToken("ABCDE")).toBeNull();
    expect(toCoordinateToken({ lat: -26.5, lon: 28.25 })).toBe("2630S02815E");
  });
});

describe("ISA atmosphere", () => {
  it("standard values", () => {
    expect(isaTempC(0)).toBeCloseTo(15, 5);
    expect(isaTempC(36089)).toBeCloseTo(-56.5, 1);
    expect(pressureAtAltitude(0)).toBeCloseTo(1013.25, 2);
    expect(pressureAtAltitude(18000)).toBeCloseTo(505.6, 0);
    expect(pressureAtAltitude(39000)).toBeCloseTo(196.8, 0);
  });
  it("pressure ↔ altitude inverse", () => {
    for (const ft of [0, 5000, 25000, 36089, 41000]) expect(altitudeForPressure(pressureAtAltitude(ft))).toBeCloseTo(ft, 0);
  });
  it("Mach 0.78 at FL350 ISA ≈ 450 kt TAS", () => {
    expect(machToTas(0.78, isaTempC(35000))).toBeCloseTo(450, -1);
  });
  it("CAS = TAS at sea level ISA and inverse", () => {
    expect(casToTas(250, 0, 15)).toBeCloseTo(250, 0);
    const tas = casToTas(280, 30000, isaTempC(30000));
    expect(tas).toBeCloseTo(437, 0); // E6B: 280 KCAS @ FL300 ISA ≈ 437 KTAS
    expect(tasToCas(tas, 30000, isaTempC(30000))).toBeCloseTo(280, 1);
  });
});

describe("wind", () => {
  it("pure headwind", () => {
    const r = windTriangle(90, 450, 90, 50);
    expect(r.groundSpeedKt).toBeCloseTo(400, 6);
    expect(r.alongTrackKt).toBeCloseTo(-50, 6);
    expect(r.wcaDeg).toBeCloseTo(0, 6);
  });
  it("pure tailwind", () => {
    expect(windTriangle(90, 450, 270, 50).groundSpeedKt).toBeCloseTo(500, 6);
  });
  it("crosswind from the right needs right correction", () => {
    const r = windTriangle(0, 100, 90, 20);
    expect(r.wcaDeg).toBeGreaterThan(11);
    expect(r.crossTrackKt).toBeCloseTo(20, 6);
    expect(r.groundSpeedKt).toBeCloseTo(Math.sqrt(100 ** 2 - 20 ** 2), 4);
  });
  it("runway components", () => {
    const c = runwayWindComponents(30, 60, 20);
    expect(c.headwindKt).toBeCloseTo(17.32, 2);
    expect(c.crosswindKt).toBeCloseTo(10, 4);
  });
  it("uv round trip", () => {
    const { u, v } = windToUV(250, 80);
    const w = uvToWind(u, v);
    expect(w.fromDeg).toBeCloseTo(250, 6);
    expect(w.speed).toBeCloseTo(80, 6);
  });
});

describe("profile + fuel", () => {
  const a320 = getTemplate("A320")!;
  const points = [
    { ident: "A", lat: 0, lon: 0 },
    { ident: "B", lat: 0, lon: 5 },
    { ident: "C", lat: 0, lon: 10 },
  ];
  it("still-air profile conserves distance and is monotonic", () => {
    const r = computeProfile({ points, cruiseAltFt: 35000, depElevFt: 0, arrElevFt: 0, perf: a320.perf, winds: [] });
    expect(r.totalDistNm).toBeCloseTo(600.6, 0);
    const sumPhases = r.phases.CLB.distNm + r.phases.CRZ.distNm + r.phases.DES.distNm;
    expect(sumPhases).toBeCloseTo(r.totalDistNm, 3);
    expect(r.navlog.length).toBe(3);
    expect(r.navlog[2].cumTimeMin).toBeCloseTo(r.timeMin, 6);
    expect(r.timeMin).toBeGreaterThan(70);
    expect(r.timeMin).toBeLessThan(95);
    expect(r.effectiveCruiseAltFt).toBe(35000);
  });
  it("headwind increases time and fuel", () => {
    const calm = computeProfile({ points, cruiseAltFt: 35000, depElevFt: 0, arrElevFt: 0, perf: a320.perf, winds: [] });
    const head = computeProfile({ points, cruiseAltFt: 35000, depElevFt: 0, arrElevFt: 0, perf: a320.perf, winds: [{ alongNm: 0, fromDeg: 90, speedKt: 80, tempC: null }] });
    expect(head.timeMin).toBeGreaterThan(calm.timeMin);
    expect(head.fuelKg).toBeGreaterThan(calm.fuelKg);
    expect(head.avgWindComponentKt).toBeLessThan(-60);
  });
  it("short route caps cruise altitude", () => {
    const r = computeProfile({ points: [points[0], { ident: "X", lat: 0, lon: 1 }], cruiseAltFt: 37000, depElevFt: 0, arrElevFt: 0, perf: a320.perf, winds: [] });
    expect(r.effectiveCruiseAltFt).toBeLessThan(37000);
    expect(r.warnings.length).toBe(1);
  });
  it("fuel plan sums to block", () => {
    const f = computeFuelPlan(a320, 5000, 120, 1500, DEFAULT_FUEL_POLICY);
    expect(f.contingencyKg).toBeCloseTo(250, 6);
    expect(f.finalReserveKg).toBeCloseTo((a320.perf.holdingFuelFlowKgH * 30) / 60, 6);
    expect(f.blockKg).toBeCloseTo(f.taxiKg + f.tripKg + f.contingencyKg + f.alternateKg + f.finalReserveKg + f.additionalKg + f.extraKg, 6);
    const m = computeMassPlan(a320, 15000, f);
    expect(m.zfwKg).toBe(a320.operatingEmptyKg! + 15000);
    expect(m.towKg! - m.lwKg!).toBeCloseTo(5000, 6);
  });
});

describe("weight & balance", () => {
  it("C172S example inside envelope", () => {
    const c = getTemplate("C172")!;
    const cfg = { ...c.wb, emptyMassKg: 750, emptyArm: 39.5 };
    const r = computeWb(cfg, [{ stationId: "front", massKg: 160 }, { stationId: "rear", massKg: 0 }, { stationId: "bagA", massKg: 10 }], 100, 30);
    expect(r.configured).toBe(true);
    expect(r.takeoff!.massKg).toBeCloseTo(1020, 6);
    expect(r.takeoff!.inEnvelope).toBe(true);
  });
  it("detects missing configuration", () => {
    const r = computeWb(getTemplate("A320")!.wb, [], 5000, 3000);
    expect(r.configured).toBe(false);
    expect(r.missing).toContain("Loading stations");
  });
  it("envelope polygon test", () => {
    const env: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(insideEnvelope(env, 5, 5)).toBe(true);
    expect(insideEnvelope(env, 5, 11)).toBe(false);
  });
});
