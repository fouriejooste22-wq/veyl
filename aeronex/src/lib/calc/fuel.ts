import type { AircraftProfile } from "../aircraft/types";
import { FUEL_DENSITY_KG_PER_L } from "../aircraft/types";

export interface FuelPolicy {
  /** Contingency as % of trip fuel (ICAO typical 5 %) */
  contingencyPct: number;
  /** Minimum contingency expressed as minutes of holding fuel flow (ICAO: 5 min) */
  contingencyMinMinutes: number;
  /** Final reserve minutes — ICAO Annex 6: 30 min turbine / 45 min reciprocating */
  finalReserveMinutes: number | null;
  additionalKg: number;
  extraKg: number;
  taxiKg: number | null;
}

export const DEFAULT_FUEL_POLICY: FuelPolicy = {
  contingencyPct: 5,
  contingencyMinMinutes: 5,
  finalReserveMinutes: null,
  additionalKg: 0,
  extraKg: 0,
  taxiKg: null,
};

export interface FuelPlan {
  taxiKg: number;
  tripKg: number;
  contingencyKg: number;
  alternateKg: number;
  finalReserveKg: number;
  minimumTakeoffKg: number;
  additionalKg: number;
  extraKg: number;
  takeoffKg: number;
  blockKg: number;
  landingKg: number;
  /** Expected fuel at destination (on landing) */
  remainingAtDestKg: number;
  enduranceMin: number;
  finalReserveMinutes: number;
  capacityKg: number | null;
  warnings: string[];
}

export interface MassPlan {
  oewKg: number | null;
  payloadKg: number;
  zfwKg: number | null;
  towKg: number | null;
  lwKg: number | null;
  rampKg: number | null;
  limits: { mzfw: number | null; mtow: number | null; mlw: number | null };
  margins: { zfw: number | null; tow: number | null; lw: number | null };
  warnings: string[];
}

export function computeFuelPlan(ac: AircraftProfile, tripKg: number, tripTimeMin: number, alternateKg: number, policy: FuelPolicy): FuelPlan {
  const warnings: string[] = [];
  const hold = ac.perf.holdingFuelFlowKgH;
  const piston = ac.engineType === "Piston";
  const reserveMin = policy.finalReserveMinutes ?? (piston ? 45 : 30);
  const taxi = policy.taxiKg ?? ac.perf.taxiFuelKg;
  const contingency = Math.max((tripKg * policy.contingencyPct) / 100, (hold * policy.contingencyMinMinutes) / 60);
  const finalReserve = (hold * reserveMin) / 60;
  const minimumTakeoff = tripKg + contingency + alternateKg + finalReserve + policy.additionalKg;
  const takeoff = minimumTakeoff + policy.extraKg;
  const block = takeoff + taxi;
  const landing = takeoff - tripKg;
  const cap = ac.specs.fuelCapacityL.value != null ? ac.specs.fuelCapacityL.value * FUEL_DENSITY_KG_PER_L[ac.fuelType] : null;
  if (cap == null) warnings.push("Fuel capacity not configured — tank capacity check skipped.");
  else if (block > cap) warnings.push(`Block fuel ${Math.round(block)} kg exceeds tank capacity ≈ ${Math.round(cap)} kg.`);
  const burnPerMin = tripTimeMin > 0 ? tripKg / tripTimeMin : ac.perf.cruiseFuelFlowKgH / 60;
  if (alternateKg === 0) warnings.push("No alternate fuel planned (no alternate selected).");
  return {
    taxiKg: taxi, tripKg, contingencyKg: contingency, alternateKg, finalReserveKg: finalReserve, minimumTakeoffKg: minimumTakeoff,
    additionalKg: policy.additionalKg, extraKg: policy.extraKg, takeoffKg: takeoff, blockKg: block, landingKg: landing,
    remainingAtDestKg: landing, enduranceMin: takeoff / Math.max(1e-6, burnPerMin), finalReserveMinutes: reserveMin, capacityKg: cap, warnings,
  };
}

export function computeMassPlan(ac: AircraftProfile, payloadKg: number, fuel: FuelPlan): MassPlan {
  const warnings: string[] = [];
  const oew = ac.operatingEmptyKg;
  const limits = { mzfw: ac.specs.mzfwKg.value, mtow: ac.specs.mtowKg.value, mlw: ac.specs.mlwKg.value };
  if (oew == null) {
    warnings.push("Operating empty weight not configured — masses cannot be computed.");
    return { oewKg: null, payloadKg, zfwKg: null, towKg: null, lwKg: null, rampKg: null, limits, margins: { zfw: null, tow: null, lw: null }, warnings };
  }
  if (ac.operatingEmptyProvenance === "estimate") warnings.push("Operating empty weight is a typical estimate — set your aircraft's value.");
  const zfw = oew + payloadKg;
  const tow = zfw + fuel.takeoffKg;
  const lw = tow - fuel.tripKg;
  const ramp = tow + fuel.taxiKg;
  const m = (lim: number | null, v: number) => (lim == null ? null : lim - v);
  const margins = { zfw: m(limits.mzfw, zfw), tow: m(limits.mtow, tow), lw: m(limits.mlw, lw) };
  if (margins.zfw != null && margins.zfw < 0) warnings.push(`ZFW exceeds MZFW by ${Math.round(-margins.zfw)} kg.`);
  if (margins.tow != null && margins.tow < 0) warnings.push(`TOW exceeds MTOW by ${Math.round(-margins.tow)} kg.`);
  if (margins.lw != null && margins.lw < 0) warnings.push(`Landing weight exceeds MLW by ${Math.round(-margins.lw)} kg.`);
  return { oewKg: oew, payloadKg, zfwKg: zfw, towKg: tow, lwKg: lw, rampKg: ramp, limits, margins, warnings };
}
