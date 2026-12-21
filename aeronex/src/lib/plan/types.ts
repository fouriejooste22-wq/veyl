import type { RoutePoint, ResolvedRoute, RouteIssue } from "../route/types";
import type { ProfileResult } from "../calc/profile";
import type { FuelPlan, FuelPolicy, MassPlan } from "../calc/fuel";

export type WindMode = "forecast" | "still" | "manual";

export interface FlightPlanInput {
  id?: string;
  title?: string;
  departure: string;
  destination: string;
  alternate: string;
  aircraftId: string;
  flightNumber: string;
  callsign: string;
  cruiseFl: number;
  costIndex: number | null;
  /** Off-block time, ISO UTC */
  departureTimeUtc: string;
  flightRules: "IFR" | "VFR";
  route: string;
  departureRunway: string;
  sid: string;
  sidTransition: string;
  star: string;
  starTransition: string;
  approach: string;
  approachTransition: string;
  arrivalRunway: string;
  alternateRoute: string;
  alternateFl: number | null;
  windMode: WindMode;
  manualWindFromDeg: number;
  manualWindKt: number;
  manualIsaDevC: number;
  passengers: number;
  cargoKg: number;
  fuelPolicy: FuelPolicy;
  taxiOutMin: number;
  remarks: string;
  /** Route points supplied by SimBrief (licensed nav data) — used when present and the route string is unchanged */
  externalRoute?: { source: "simbrief"; routeString: string; points: RoutePoint[]; airac: string | null; ofpId: string | null; importedAt: string } | null;
}

export interface WindInfo {
  mode: WindMode;
  source: string;
  validTime: string | null;
  fetchedAt: string | null;
  stale?: boolean;
  error?: string;
  samples: { alongNm: number; lat: number; lon: number; fromDeg: number; speedKt: number; tempC: number | null; isaDevC: number | null }[];
}

export interface PlanResult {
  computedAt: string;
  aircraftName: string;
  route: ResolvedRoute;
  profile: ProfileResult;
  alternate: { route: ResolvedRoute; profile: ProfileResult; cruiseFl: number } | null;
  fuel: FuelPlan;
  mass: MassPlan;
  wind: WindInfo;
  times: { offBlock: string; takeoff: string; landing: string; onBlock: string; blockTimeMin: number; airTimeMin: number };
  magVarDep: number | null;
  magVarArr: number | null;
  issues: RouteIssue[];
  warnings: string[];
  navdata: { airac: string | null; source: string };
}

export function defaultPlanInput(): FlightPlanInput {
  const t = new Date(Date.now() + 60 * 60_000);
  t.setUTCMinutes(Math.ceil(t.getUTCMinutes() / 5) * 5, 0, 0);
  return {
    departure: "", destination: "", alternate: "", aircraftId: "", flightNumber: "", callsign: "", cruiseFl: 350, costIndex: 30,
    departureTimeUtc: t.toISOString(), flightRules: "IFR", route: "", departureRunway: "", sid: "", sidTransition: "", star: "", starTransition: "",
    approach: "", approachTransition: "", arrivalRunway: "", alternateRoute: "", alternateFl: null, windMode: "forecast",
    manualWindFromDeg: 0, manualWindKt: 0, manualIsaDevC: 0, passengers: 0, cargoKg: 0,
    fuelPolicy: { contingencyPct: 5, contingencyMinMinutes: 5, finalReserveMinutes: null, additionalKg: 0, extraKg: 0, taxiKg: null },
    taxiOutMin: 15, remarks: "", externalRoute: null,
  };
}
