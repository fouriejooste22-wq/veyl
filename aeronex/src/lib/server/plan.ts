import "server-only";
import geomagnetism from "geomagnetism";
import { computeProfile, type WindSample } from "../calc/profile";
import { computeFuelPlan, computeMassPlan } from "../calc/fuel";
import { distanceNm, pointAlong, type LatLon } from "../calc/geo";
import { isaTempC } from "../calc/atmosphere";
import { resolveRoute } from "../route/resolve";
import type { ResolvedRoute } from "../route/types";
import type { FlightPlanInput, PlanResult, WindInfo } from "../plan/types";
import type { AircraftProfile } from "../aircraft/types";
import { navLookup, getAirport, navStatus } from "./nav";
import { upperWindsAt, OPEN_METEO_SOURCE } from "../weather/openmeteo";
import { HttpError } from "./auth";

export function magneticVariation(lat: number, lon: number, at = new Date()): number | null {
  try { return geomagnetism.model(at, { allowOutOfBoundsModel: true }).point([lat, lon]).decl; } catch { return null; }
}

function routeFor(input: FlightPlanInput): ResolvedRoute {
  const ext = input.externalRoute;
  const norm = (s: string) => s.trim().toUpperCase().split(/\s+/).join(" ");
  if (ext && ext.points.length >= 2 && norm(ext.routeString) === norm(input.route) && ext.points[0].ident === input.departure.toUpperCase() && ext.points[ext.points.length - 1].ident === input.destination.toUpperCase()) {
    let d = 0;
    for (let i = 1; i < ext.points.length; i++) d += distanceNm(ext.points[i - 1], ext.points[i]);
    return {
      points: ext.points, routeString: ext.routeString, distanceNm: d, directDistanceNm: distanceNm(ext.points[0], ext.points[ext.points.length - 1]),
      issues: [{ level: "info", message: `Route waypoints imported from SimBrief OFP${ext.ofpId ? " " + ext.ofpId : ""} (AIRAC ${ext.airac ?? "unknown"}). Edit the route string to re-resolve with local data.` }],
    };
  }
  return resolveRoute({
    departure: input.departure, destination: input.destination, route: input.route, sid: input.sid, sidTransition: input.sidTransition,
    departureRunway: input.departureRunway, star: input.star, starTransition: input.starTransition, approach: input.approach,
    approachTransition: input.approachTransition, arrivalRunway: input.arrivalRunway,
  }, navLookup());
}

function alternateFl(distNm: number, mainFl: number, ac: AircraftProfile): number {
  const maxFl = Math.floor((ac.specs.maxAltitudeFt.value ?? mainFl * 100) / 1000) * 10;
  const fl = distNm < 80 ? 80 : distNm < 150 ? 140 : distNm < 250 ? 220 : distNm < 400 ? 280 : 330;
  return Math.min(fl, mainFl, maxFl);
}

async function forecastWinds(points: LatLon[], totalNm: number, altFt: number, start: Date, gsGuess: number): Promise<{ samples: WindInfo["samples"]; validTime: string | null }> {
  const n = Math.max(2, Math.min(40, Math.ceil(totalNm / 120) + 1));
  const along = Array.from({ length: n }, (_, i) => (totalNm * i) / (n - 1));
  const pts = along.map((a) => ({ ...pointAlong(points, a).point, time: new Date(start.getTime() + (a / Math.max(150, gsGuess)) * 3600e3) }));
  const res = await upperWindsAt(pts, altFt);
  return {
    samples: res.value.map((w, i) => ({ alongNm: along[i], lat: w.lat, lon: w.lon, fromDeg: w.fromDeg, speedKt: w.speedKt, tempC: Number.isFinite(w.tempC) ? w.tempC : null, isaDevC: Number.isFinite(w.isaDevC) ? w.isaDevC : null })),
    validTime: res.value[Math.floor(res.value.length / 2)]?.validTime ?? null,
  };
}

export async function computePlan(input: FlightPlanInput, ac: AircraftProfile): Promise<PlanResult> {
  const warnings: string[] = [];
  const dep = getAirport(input.departure), arr = getAirport(input.destination);
  if (!dep || !arr) {
    const r = routeFor(input);
    throw new HttpError(422, r.issues.filter((i) => i.level === "error").map((i) => i.message).join(" ") || "Airport not found");
  }
  const route = routeFor(input);
  const cruiseAltFt = input.cruiseFl * 100;
  if (ac.specs.maxAltitudeFt.value != null && cruiseAltFt > ac.specs.maxAltitudeFt.value) warnings.push(`FL${input.cruiseFl} is above the aircraft's maximum altitude (${ac.specs.maxAltitudeFt.value} ft).`);
  const start = new Date(input.departureTimeUtc);
  const takeoff = new Date(start.getTime() + input.taxiOutMin * 60e3);

  // Wind
  let wind: WindInfo = { mode: input.windMode, source: "Still air, ISA", validTime: null, fetchedAt: null, samples: [] };
  let winds: WindSample[] = [];
  let isaDev = 0;
  if (input.windMode === "manual") {
    wind = { ...wind, source: "Manual average wind (user entered)", samples: [] };
    winds = [{ alongNm: 0, fromDeg: input.manualWindFromDeg, speedKt: input.manualWindKt, tempC: null }];
    isaDev = input.manualIsaDevC;
  } else if (input.windMode === "forecast") {
    try {
      const gsGuess = ac.perf.cruiseMach ? ac.perf.cruiseMach * 573 : ac.perf.cruiseTasKt ?? 200;
      const f = await forecastWinds(route.points, route.distanceNm, cruiseAltFt, takeoff, gsGuess);
      wind = { mode: "forecast", source: OPEN_METEO_SOURCE + ` at FL${input.cruiseFl}`, validTime: f.validTime, fetchedAt: new Date().toISOString(), samples: f.samples };
      winds = f.samples.map((s) => ({ alongNm: s.alongNm, fromDeg: s.fromDeg, speedKt: s.speedKt, tempC: s.tempC }));
    } catch (e) {
      wind = { ...wind, mode: "still", source: "Still air, ISA (forecast unavailable)", error: (e as Error).message };
      warnings.push(`Wind forecast unavailable (${(e as Error).message}) — computed in still air at ISA.`);
    }
  }

  const paxMass = input.passengers * (ac.standardPaxMassKg + ac.standardBagMassKg);
  const payload = paxMass + input.cargoKg;
  const roughStart = ac.operatingEmptyKg != null ? ac.operatingEmptyKg + payload : null;
  const profile = computeProfile({ points: route.points, cruiseAltFt, depElevFt: dep.elev_ft ?? 0, arrElevFt: arr.elev_ft ?? 0, perf: ac.perf, winds, isaDevC: isaDev, startMassKg: roughStart });

  // Alternate
  let alternate: PlanResult["alternate"] = null;
  let altFuel = 0;
  if (input.alternate) {
    const alt = getAirport(input.alternate);
    if (!alt) warnings.push(`Alternate ${input.alternate} not found.`);
    else {
      const ar = resolveRoute({ departure: arr.icao, destination: alt.icao, route: input.alternateRoute }, navLookup());
      const fl = input.alternateFl ?? alternateFl(ar.distanceNm, input.cruiseFl, ac);
      const ap = computeProfile({ points: ar.points, cruiseAltFt: fl * 100, depElevFt: arr.elev_ft ?? 0, arrElevFt: alt.elev_ft ?? 0, perf: ac.perf, winds: input.windMode === "manual" ? winds : [], isaDevC: isaDev });
      // Add missed-approach allowance: climb fuel from destination is part of the alternate profile.
      altFuel = ap.fuelKg;
      alternate = { route: ar, profile: ap, cruiseFl: fl };
    }
  }

  const fuel = computeFuelPlan(ac, profile.fuelKg, profile.timeMin, altFuel, input.fuelPolicy);
  const mass = computeMassPlan(ac, payload, fuel);
  const landing = new Date(takeoff.getTime() + profile.timeMin * 60e3);
  const onBlock = new Date(landing.getTime() + 5 * 60e3);
  const ns = navStatus();
  if (input.flightRules === "IFR" && !ns.navdata && !input.externalRoute) warnings.push("No AIRAC nav data imported — route uses navaids/coordinates only. Do not treat waypoints as current.");
  if (profile.effectiveCruiseAltFt < cruiseAltFt) warnings.push(...profile.warnings);
  if (ac.perf.cruiseMach && isaTempC(cruiseAltFt) + profile.avgIsaDevC > -20 && cruiseAltFt > 30000) warnings.push("Unusually warm at cruise level — check temperature data.");

  return {
    computedAt: new Date().toISOString(), aircraftName: `${ac.name}${ac.registration ? " · " + ac.registration : ""}`,
    route, profile, alternate, fuel, mass, wind,
    times: { offBlock: start.toISOString(), takeoff: takeoff.toISOString(), landing: landing.toISOString(), onBlock: onBlock.toISOString(), blockTimeMin: (onBlock.getTime() - start.getTime()) / 60e3, airTimeMin: profile.timeMin },
    magVarDep: magneticVariation(dep.lat, dep.lon, start), magVarArr: magneticVariation(arr.lat, arr.lon, start),
    issues: route.issues, warnings: [...warnings, ...fuel.warnings, ...mass.warnings],
    navdata: { airac: input.externalRoute?.airac ?? ns.navdata?.cycle ?? null, source: input.externalRoute ? "SimBrief (Navigraph)" : ns.navdata ? ns.navdata.source ?? "Imported nav data" : "OurAirports navaids (no AIRAC data)" },
  };
}
