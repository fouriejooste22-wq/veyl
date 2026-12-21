import { distanceNm, initialCourse, type LatLon } from "./calc/geo";

export interface Telemetry {
  lat: number; lon: number; altitudeFt: number | null; groundSpeedKt: number | null; trackTrue: number | null;
  fuelKg: number | null; receivedAt: string; simulator: string | null;
}

export interface ManualFix {
  /** index of the last passed row in the plan's navlog (profile.navlog) */
  passedIndex: number;
  /** time over that waypoint, ISO */
  at: string;
  fuelKg: number | null;
  groundSpeedKt: number | null;
  altitudeFt: number | null;
}

export interface TrackingState {
  planId: string | null;
  status: "PRE-FLIGHT" | "ENROUTE" | "ARRIVED";
  offBlock: string | null;
  takeoff: string | null;
  landing: string | null;
  onBlock: string | null;
  manual: ManualFix | null;
  telemetry: Telemetry | null;
}

export const emptyTracking = (planId: string | null): TrackingState => ({ planId, status: "PRE-FLIGHT", offBlock: null, takeoff: null, landing: null, onBlock: null, manual: null, telemetry: null });

/** Project a position onto a route polyline: along-track distance and cross-track error (NM). */
export function projectOnRoute(route: LatLon[], p: LatLon): { alongNm: number; xtkNm: number; legIndex: number; totalNm: number } {
  let best = { alongNm: 0, xtkNm: Infinity, legIndex: 0 };
  let cum = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i], b = route[i + 1];
    const dLeg = distanceNm(a, b);
    const d13 = distanceNm(a, p) / 3440.065;
    const θ13 = (initialCourse(a, p) * Math.PI) / 180, θ12 = (initialCourse(a, b) * Math.PI) / 180;
    const xt = Math.asin(Math.sin(d13) * Math.sin(θ13 - θ12));
    let at = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.max(1e-12, Math.cos(xt))))) * 3440.065;
    if (Math.cos(θ13 - θ12) < 0) at = 0;
    at = Math.min(at, dLeg);
    const xtk = at === 0 ? distanceNm(a, p) : at === dLeg ? Math.min(Math.abs(xt * 3440.065), distanceNm(b, p)) : Math.abs(xt * 3440.065);
    if (xtk < best.xtkNm) best = { alongNm: cum + at, xtkNm: xtk, legIndex: i };
    cum += dLeg;
  }
  return { ...best, totalNm: cum };
}
