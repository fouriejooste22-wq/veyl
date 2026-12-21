import { distanceNm, initialCourse, intermediatePoint, type LatLon } from "./geo";
import { isaTempC, machToTas } from "./atmosphere";
import { windTriangle } from "./wind";
import type { PerformanceModel } from "../aircraft/types";

export interface WindSample {
  /** distance from route start, NM */
  alongNm: number;
  fromDeg: number;
  speedKt: number;
  /** OAT at cruise level, °C (null → ISA + isaDev) */
  tempC: number | null;
}

export interface ProfileInput {
  points: (LatLon & { ident: string })[];
  cruiseAltFt: number;
  depElevFt: number;
  arrElevFt: number;
  perf: PerformanceModel;
  /** Wind samples at cruise level, ordered by alongNm. Empty → still air. */
  winds: WindSample[];
  /** Used where no temperature is available */
  isaDevC?: number;
  /** Planning mass at start of flight (kg) for the optional mass correction */
  startMassKg?: number | null;
  stepNm?: number;
}

export type Phase = "CLB" | "CRZ" | "DES";

export interface NavlogRow {
  ident: string;
  lat: number;
  lon: number;
  legDistNm: number;
  cumDistNm: number;
  courseTrue: number;
  headingTrue: number;
  altitudeFt: number;
  phase: Phase;
  tasKt: number;
  groundSpeedKt: number;
  windFromDeg: number;
  windKt: number;
  /** + tailwind / − headwind */
  windComponentKt: number;
  crosswindKt: number;
  oatC: number;
  isaDevC: number;
  legTimeMin: number;
  cumTimeMin: number;
  legFuelKg: number;
  cumFuelKg: number;
}

export interface ProfileResult {
  totalDistNm: number;
  timeMin: number;
  fuelKg: number;
  topOfClimbNm: number;
  topOfDescentNm: number;
  /** Cruise altitude actually reached (reduced when the route is too short) */
  effectiveCruiseAltFt: number;
  avgGroundSpeedKt: number;
  avgTasKt: number;
  avgWindComponentKt: number;
  maxCrosswindKt: number;
  avgIsaDevC: number;
  phases: Record<Phase, { distNm: number; timeMin: number; fuelKg: number }>;
  navlog: NavlogRow[];
  warnings: string[];
}

function windAt(winds: WindSample[], along: number): WindSample | null {
  if (!winds.length) return null;
  if (along <= winds[0].alongNm) return winds[0];
  for (let i = 0; i < winds.length - 1; i++) {
    const a = winds[i], b = winds[i + 1];
    if (along <= b.alongNm) {
      const f = (along - a.alongNm) / Math.max(1e-6, b.alongNm - a.alongNm);
      // interpolate as vectors
      const ua = -a.speedKt * Math.sin((a.fromDeg * Math.PI) / 180), va = -a.speedKt * Math.cos((a.fromDeg * Math.PI) / 180);
      const ub = -b.speedKt * Math.sin((b.fromDeg * Math.PI) / 180), vb = -b.speedKt * Math.cos((b.fromDeg * Math.PI) / 180);
      const u = ua + (ub - ua) * f, v = va + (vb - va) * f;
      const spd = Math.hypot(u, v);
      const from = ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;
      const tempC = a.tempC != null && b.tempC != null ? a.tempC + (b.tempC - a.tempC) * f : a.tempC ?? b.tempC;
      return { alongNm: along, fromDeg: from, speedKt: spd, tempC };
    }
  }
  return winds[winds.length - 1];
}

/**
 * Simulate the vertical and lateral flight profile by integrating along the route in small steps.
 * Climb/descent use average rates and speeds from the performance model; cruise TAS is derived from
 * Mach and the forecast/ISA temperature. Wind in climb/descent is scaled linearly with altitude.
 * This is a simulator planning model — not a certified flight-planning computation.
 */
export function computeProfile(input: ProfileInput): ProfileResult {
  const { points, perf } = input;
  const step = input.stepNm ?? 5;
  const isaDev = input.isaDevC ?? 0;
  const warnings: string[] = [];
  const legs: { a: LatLon; b: LatLon; d: number; crs: number }[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = distanceNm(points[i], points[i + 1]);
    legs.push({ a: points[i], b: points[i + 1], d, crs: initialCourse(points[i], points[i + 1]) });
    total += d;
  }
  const empty: ProfileResult = {
    totalDistNm: total, timeMin: 0, fuelKg: 0, topOfClimbNm: 0, topOfDescentNm: total, effectiveCruiseAltFt: input.cruiseAltFt,
    avgGroundSpeedKt: 0, avgTasKt: 0, avgWindComponentKt: 0, maxCrosswindKt: 0, avgIsaDevC: isaDev,
    phases: { CLB: { distNm: 0, timeMin: 0, fuelKg: 0 }, CRZ: { distNm: 0, timeMin: 0, fuelKg: 0 }, DES: { distNm: 0, timeMin: 0, fuelKg: 0 } },
    navlog: [], warnings,
  };
  if (points.length < 2 || total <= 0) {
    warnings.push("Route has fewer than two distinct points.");
    return empty;
  }

  const cruiseTas = (oat: number) => (perf.cruiseMach ? machToTas(perf.cruiseMach, oat) : perf.cruiseTasKt ?? 0);
  if (!perf.cruiseMach && !perf.cruiseTasKt) warnings.push("Performance model has no cruise speed (Mach or TAS).");

  // Vertical geometry (still-air distance estimates for climb/descent gradients).
  let cruiseAlt = input.cruiseAltFt;
  const climbNmPerFt = () => perf.climbTasKt / 60 / Math.max(1, perf.climbRateFpm);
  const descNmPerFt = () => perf.descentTasKt / 60 / Math.max(1, perf.descentRateFpm);
  let tocNm = (cruiseAlt - input.depElevFt) * climbNmPerFt();
  let todDist = (cruiseAlt - input.arrElevFt) * descNmPerFt();
  if (tocNm + todDist > total) {
    // Reduce cruise altitude so that climb + descent fit.
    const a = climbNmPerFt(), b = descNmPerFt();
    const alt = (total + a * input.depElevFt + b * input.arrElevFt) / (a + b);
    cruiseAlt = Math.max(Math.max(input.depElevFt, input.arrElevFt), Math.floor(alt / 100) * 100);
    tocNm = (cruiseAlt - input.depElevFt) * a;
    todDist = (cruiseAlt - input.arrElevFt) * b;
    warnings.push(`Route too short to reach the requested cruise level — profile capped at ${Math.round(cruiseAlt / 100) * 100} ft.`);
  }
  const todNm = total - todDist;

  const altAt = (s: number): { alt: number; phase: Phase } => {
    if (s < tocNm) return { alt: input.depElevFt + s / climbNmPerFt(), phase: "CLB" };
    if (s > todNm) return { alt: input.arrElevFt + (total - s) / descNmPerFt(), phase: "DES" };
    return { alt: cruiseAlt, phase: "CRZ" };
  };

  const phases = { CLB: { distNm: 0, timeMin: 0, fuelKg: 0 }, CRZ: { distNm: 0, timeMin: 0, fuelKg: 0 }, DES: { distNm: 0, timeMin: 0, fuelKg: 0 } };
  const navlog: NavlogRow[] = [];
  let cum = 0, timeMin = 0, fuel = 0, mass = input.startMassKg ?? null;
  let sumGs = 0, sumTas = 0, sumWc = 0, sumIsa = 0, n = 0, maxXw = 0;

  navlog.push({
    ident: points[0].ident, lat: points[0].lat, lon: points[0].lon, legDistNm: 0, cumDistNm: 0, courseTrue: legs[0].crs, headingTrue: legs[0].crs,
    altitudeFt: input.depElevFt, phase: "CLB", tasKt: 0, groundSpeedKt: 0, windFromDeg: 0, windKt: 0, windComponentKt: 0, crosswindKt: 0,
    oatC: isaTempC(input.depElevFt) + isaDev, isaDevC: isaDev, legTimeMin: 0, cumTimeMin: 0, legFuelKg: 0, cumFuelKg: 0,
  });

  legs.forEach((leg, li) => {
    const nSteps = Math.max(1, Math.ceil(leg.d / step));
    const ds = leg.d / nSteps;
    let legTime = 0, legFuel = 0, lastRow: Omit<NavlogRow, "ident" | "lat" | "lon" | "legDistNm" | "cumDistNm" | "legTimeMin" | "cumTimeMin" | "legFuelKg" | "cumFuelKg"> | null = null;
    for (let k = 0; k < nSteps; k++) {
      const sMid = cum + (k + 0.5) * ds;
      const p = intermediatePoint(leg.a, leg.b, (k + 0.5) / nSteps);
      const crs = initialCourse(p, leg.b) || leg.crs;
      const { alt, phase } = altAt(sMid);
      const w = windAt(input.winds, sMid);
      const altFrac = cruiseAlt > 0 ? Math.max(0, Math.min(1, alt / cruiseAlt)) : 1;
      const wSpd = (w?.speedKt ?? 0) * (phase === "CRZ" ? 1 : altFrac);
      const wFrom = w?.fromDeg ?? 0;
      const cruiseOat = w?.tempC ?? isaTempC(cruiseAlt) + isaDev;
      const devAtCruise = cruiseOat - isaTempC(cruiseAlt);
      const oat = isaTempC(alt) + devAtCruise;
      const tas = phase === "CLB" ? perf.climbTasKt : phase === "DES" ? perf.descentTasKt : cruiseTas(oat);
      const tri = windTriangle(crs, tas, wFrom, wSpd);
      const gs = Math.max(30, tri.groundSpeedKt);
      const dt = (ds / gs) * 60;
      let ff = phase === "CLB" ? perf.climbFuelFlowKgH : phase === "DES" ? perf.descentFuelFlowKgH : perf.cruiseFuelFlowKgH;
      if (phase === "CRZ" && perf.ffPerTonneKgH && perf.referenceMassKg && mass != null) ff += ((mass - perf.referenceMassKg) / 1000) * perf.ffPerTonneKgH;
      const df = (ff * dt) / 60;
      legTime += dt; legFuel += df;
      if (mass != null) mass -= df;
      phases[phase].distNm += ds; phases[phase].timeMin += dt; phases[phase].fuelKg += df;
      sumGs += gs * ds; sumTas += tas * ds; sumWc += tri.alongTrackKt * ds; sumIsa += devAtCruise * ds; n += ds;
      maxXw = Math.max(maxXw, Math.abs(tri.crossTrackKt));
      lastRow = { courseTrue: leg.crs, headingTrue: tri.headingTrue, altitudeFt: alt, phase, tasKt: tas, groundSpeedKt: gs, windFromDeg: wFrom, windKt: wSpd, windComponentKt: tri.alongTrackKt, crosswindKt: tri.crossTrackKt, oatC: oat, isaDevC: devAtCruise };
    }
    cum += leg.d; timeMin += legTime; fuel += legFuel;
    const end = points[li + 1];
    const endAlt = li === legs.length - 1 ? input.arrElevFt : altAt(cum).alt;
    navlog.push({ ...(lastRow as NonNullable<typeof lastRow>), ident: end.ident, lat: end.lat, lon: end.lon, altitudeFt: Math.round(endAlt), legDistNm: leg.d, cumDistNm: cum, legTimeMin: legTime, cumTimeMin: timeMin, legFuelKg: legFuel, cumFuelKg: fuel });
  });

  return {
    totalDistNm: total, timeMin, fuelKg: fuel, topOfClimbNm: tocNm, topOfDescentNm: todNm, effectiveCruiseAltFt: cruiseAlt,
    avgGroundSpeedKt: n ? sumGs / n : 0, avgTasKt: n ? sumTas / n : 0, avgWindComponentKt: n ? sumWc / n : 0, maxCrosswindKt: maxXw,
    avgIsaDevC: n ? sumIsa / n : isaDev, phases, navlog, warnings,
  };
}
