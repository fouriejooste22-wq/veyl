/**
 * SimBrief integration (Navigraph).
 *  - Fetch latest OFP:  https://www.simbrief.com/api/xml.fetcher.php?username=<user>&json=1   (public, no key)
 *  - Pre-filled dispatch: https://www.simbrief.com/system/dispatch.php?orig=..&dest=..&type=.. (opens SimBrief in the browser)
 * SimBrief route/waypoint data comes from Navigraph's licensed AIRAC data; it is displayed as SimBrief provides it.
 */
import type { RoutePoint } from "../route/types";
import type { FlightPlanInput } from "../plan/types";

type J = Record<string, unknown>;
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : v == null ? [] : [v as T]);
const s = (v: unknown) => (v == null || typeof v === "object" ? "" : String(v));
const num = (v: unknown) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

export interface SimbriefSummary {
  ofpId: string | null;
  airac: string | null;
  generatedAt: string | null;
  callsign: string;
  flightNumber: string;
  airline: string;
  origin: string; destination: string; alternate: string;
  originRunway: string; destinationRunway: string;
  aircraftIcao: string; aircraftName: string; registration: string;
  route: string;
  initialAltitudeFt: number | null;
  costIndex: number | null;
  units: "kgs" | "lbs" | string;
  fuel: { taxi: number | null; trip: number | null; contingency: number | null; alternate: number | null; reserve: number | null; extra: number | null; block: number | null; takeoff: number | null; landing: number | null };
  weights: { zfw: number | null; tow: number | null; ldw: number | null; payload: number | null; pax: number | null };
  times: { schedOut: string | null; estEnrouteMin: number | null; estBlockMin: number | null };
  distanceNm: number | null;
  sid: string; sidTransition: string; star: string; starTransition: string;
  points: RoutePoint[];
  navlog: { ident: string; via: string; altitudeFt: number | null; windDir: number | null; windKt: number | null; oatC: number | null; isaDev: number | null; groundSpeed: number | null; legTimeMin: number | null; fuelOnboard: number | null; stage: string }[];
  pdfUrl: string | null;
  plnUrl: string | null;
  metars: { origin: string; destination: string; alternate: string };
}

const kindOf = (t: string) => ({ apt: "AIRPORT", vor: "VOR", ndb: "NDB", wpt: "FIX", ltlg: "LATLON" } as Record<string, string>)[t] ?? "FIX";
const toIso = (unix: unknown) => (num(unix) ? new Date(num(unix)! * 1000).toISOString() : null);

export function parseSimbriefOfp(ofp: J): SimbriefSummary {
  const g = (k: string) => (ofp[k] ?? {}) as J;
  const general = g("general"), origin = g("origin"), dest = g("destination"), altn = g("alternate"), ac = g("aircraft"), fuel = g("fuel"), params = g("params"), times = g("times"), weights = g("weights"), files = g("files"), weather = g("weather");
  const fixes = arr<J>((g("navlog") as J).fix);
  const points: RoutePoint[] = [];
  points.push({ ident: s(origin.icao_code), kind: "AIRPORT", name: s(origin.name), lat: Number(origin.pos_lat), lon: Number(origin.pos_long), via: "", segment: "DEP", source: "simbrief" });
  let sid = "", star = "";
  for (const f of fixes) {
    const ident = s(f.ident);
    const via = s(f.via_airway) || "DCT";
    const isProc = s(f.is_sid_star) === "1";
    const stage = s(f.stage);
    if (ident === "TOC" || ident === "TOD" || s(f.type) === "apt") continue;
    if (isProc && stage === "CLB" && !star) sid = via;
    if (isProc && stage !== "CLB") star = via;
    points.push({ ident, kind: kindOf(s(f.type)), name: s(f.name) || null, lat: Number(f.pos_lat), lon: Number(f.pos_long), via, segment: isProc ? (stage === "CLB" ? "SID" : "STAR") : "ENR", source: "simbrief", region: s(f.icao_region) || null });
  }
  points.push({ ident: s(dest.icao_code), kind: "AIRPORT", name: s(dest.name), lat: Number(dest.pos_lat), lon: Number(dest.pos_long), via: "DCT", segment: "ARR", source: "simbrief" });
  const pdf = files.directory && (files.pdf as J)?.link ? s(files.directory) + s((files.pdf as J).link) : null;
  const pln = arr<J>((g("fms_downloads") as J).mfs).length ? s(g("fms_downloads").directory) + s((arr<J>((g("fms_downloads") as J).mfs)[0]).link) : null;
  return {
    ofpId: s(params.request_id) || null, airac: s(params.airac) || null, generatedAt: toIso(params.time_generated),
    callsign: s(general.icao_airline) + s(general.flight_number), flightNumber: s(general.flight_number), airline: s(general.icao_airline),
    origin: s(origin.icao_code), destination: s(dest.icao_code), alternate: s(altn.icao_code),
    originRunway: s(origin.plan_rwy), destinationRunway: s(dest.plan_rwy),
    aircraftIcao: s(ac.icaocode || ac.icao_code), aircraftName: s(ac.name), registration: s(ac.reg),
    route: s(general.route), initialAltitudeFt: num(general.initial_altitude), costIndex: num(general.costindex), units: s(params.units) || "kgs",
    fuel: { taxi: num(fuel.taxi), trip: num(fuel.enroute_burn), contingency: num(fuel.contingency), alternate: num(fuel.alternate_burn), reserve: num(fuel.reserve), extra: num(fuel.extra), block: num(fuel.plan_ramp), takeoff: num(fuel.plan_takeoff), landing: num(fuel.plan_landing) },
    weights: { zfw: num(weights.est_zfw), tow: num(weights.est_tow), ldw: num(weights.est_ldw), payload: num(weights.payload), pax: num(weights.pax_count) },
    times: { schedOut: toIso(times.sched_out), estEnrouteMin: num(times.est_time_enroute) != null ? num(times.est_time_enroute)! / 60 : null, estBlockMin: num(times.est_block) != null ? num(times.est_block)! / 60 : null },
    distanceNm: num(general.route_distance) ?? num(general.air_distance),
    sid, sidTransition: "", star, starTransition: "",
    points: points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)),
    navlog: fixes.map((f) => ({ ident: s(f.ident), via: s(f.via_airway), altitudeFt: num(f.altitude_feet), windDir: num(f.wind_dir), windKt: num(f.wind_spd), oatC: num(f.oat), isaDev: num(f.oat_isa_dev), groundSpeed: num(f.groundspeed), legTimeMin: num(f.time_leg) != null ? num(f.time_leg)! / 60 : null, fuelOnboard: num(f.fuel_plan_onboard), stage: s(f.stage) })),
    pdfUrl: pdf, plnUrl: pln,
    metars: { origin: s(weather.orig_metar), destination: s(weather.dest_metar), alternate: s(weather.altn_metar) },
  };
}

/** Convert an OFP summary into an AERONEX plan input (route points kept from SimBrief). */
export function simbriefToPlanInput(sb: SimbriefSummary, base: FlightPlanInput, aircraftId: string): FlightPlanInput {
  const kg = sb.units === "lbs" ? 1 / 2.2046226 : 1;
  const routeTokens = sb.route.split(/\s+/).filter(Boolean);
  return {
    ...base,
    title: `${sb.callsign || sb.flightNumber} ${sb.origin}-${sb.destination} (SimBrief)`,
    departure: sb.origin, destination: sb.destination, alternate: sb.alternate, aircraftId,
    flightNumber: sb.flightNumber, callsign: sb.callsign,
    cruiseFl: sb.initialAltitudeFt ? Math.round(sb.initialAltitudeFt / 100) : base.cruiseFl,
    costIndex: sb.costIndex, departureTimeUtc: sb.times.schedOut ?? base.departureTimeUtc,
    route: routeTokens.join(" "), departureRunway: sb.originRunway, arrivalRunway: sb.destinationRunway,
    sid: "", star: "", sidTransition: "", starTransition: "",
    passengers: sb.weights.pax ?? base.passengers,
    fuelPolicy: { ...base.fuelPolicy, extraKg: sb.fuel.extra != null ? Math.round(sb.fuel.extra * kg) : base.fuelPolicy.extraKg, taxiKg: sb.fuel.taxi != null ? Math.round(sb.fuel.taxi * kg) : base.fuelPolicy.taxiKg },
    externalRoute: { source: "simbrief", routeString: routeTokens.join(" "), points: sb.points, airac: sb.airac, ofpId: sb.ofpId, importedAt: new Date().toISOString() },
  };
}

/** SimBrief dispatch URL with pre-filled options (the user completes generation on simbrief.com). */
export function simbriefDispatchUrl(p: FlightPlanInput, icaoType: string, registration: string): string {
  const d = new Date(p.departureTimeUtc);
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const q = new URLSearchParams({
    orig: p.departure, dest: p.destination, type: icaoType,
    ...(p.alternate ? { altn: p.alternate } : {}),
    ...(p.route ? { route: p.route } : {}),
    ...(registration ? { reg: registration } : {}),
    ...(p.flightNumber ? { fltnum: p.flightNumber.replace(/^[A-Z]{2,3}/, "") } : {}),
    ...(p.callsign ? { callsign: p.callsign, airline: p.callsign.replace(/\d.*$/, "").slice(0, 3) } : {}),
    fl: String(p.cruiseFl * 100),
    date: `${String(d.getUTCDate()).padStart(2, "0")}${months[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}`,
    deph: String(d.getUTCHours()).padStart(2, "0"), depm: String(d.getUTCMinutes()).padStart(2, "0"),
    ...(p.costIndex != null ? { civalue: String(p.costIndex) } : {}),
    ...(p.passengers ? { pax: String(p.passengers) } : {}),
    units: "KGS",
  });
  return `https://www.simbrief.com/system/dispatch.php?${q.toString()}`;
}
