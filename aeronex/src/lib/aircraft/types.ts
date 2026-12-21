export type FuelType = "JETA1" | "AVGAS" | "JETA1_DIESEL";
export type EngineType = "Turbofan" | "Turboprop" | "Piston" | "Diesel piston";
export type Category = "Airbus" | "Boeing" | "General aviation" | "Custom";

/**
 * Provenance of a value. "published" = taken from manufacturer public documentation
 * (still variant-dependent — verify); "estimate" = AERONEX simulator planning estimate;
 * "user" = entered by the user; "unset" = not configured.
 */
export type Provenance = "published" | "estimate" | "user" | "unset";

export interface SpecValue<T = number> {
  value: T | null;
  provenance: Provenance;
  note?: string;
}

/** Reference specifications. Never used as a certified source — informational. */
export interface AircraftSpecs {
  mtowKg: SpecValue;
  mlwKg: SpecValue;
  mzfwKg: SpecValue;
  fuelCapacityL: SpecValue;
  maxAltitudeFt: SpecValue;
  mmo?: SpecValue;
  sourceNote: string;
}

/** Simulator planning configuration — every value user-editable. */
export interface PerformanceModel {
  /** Cruise speed as Mach (jets) — used when set */
  cruiseMach: number | null;
  /** Cruise TAS (kt) — used for props or when Mach is null */
  cruiseTasKt: number | null;
  climbTasKt: number;
  climbRateFpm: number;
  climbFuelFlowKgH: number;
  cruiseFuelFlowKgH: number;
  descentTasKt: number;
  descentRateFpm: number;
  descentFuelFlowKgH: number;
  holdingFuelFlowKgH: number;
  taxiFuelKg: number;
  /** Additional cruise fuel flow per 1000 kg above reference mass (kg/h). 0 disables. */
  ffPerTonneKgH: number;
  referenceMassKg: number | null;
}

export interface LoadingStation {
  id: string;
  name: string;
  kind: "seat" | "baggage" | "cargo" | "fuel" | "other";
  /** Arm from datum, in the aircraft's arm unit */
  arm: number;
  maxKg: number | null;
  /** Mass per occupant for seat stations (kg) */
  unitMassKg?: number;
}

export interface WbConfig {
  armUnit: "in" | "m";
  /** Basic / operating empty mass and its arm */
  emptyMassKg: number | null;
  emptyArm: number | null;
  stations: LoadingStation[];
  /** CG envelope polygon: [massKg, arm] points (closed automatically) */
  envelope: [number, number][];
  /** Optional %MAC conversion */
  lemac: number | null;
  macLength: number | null;
  provenance: Provenance;
  note?: string;
}

export interface AircraftProfile {
  id: string;
  /** Template id it was derived from, if any */
  templateId?: string;
  name: string;
  category: Category;
  icaoType: string;
  manufacturer: string;
  engineType: EngineType;
  engines: number;
  fuelType: FuelType;
  wakeCategory: "L" | "M" | "H" | "J";
  equipment: string; // ICAO FPL item 10 (user-maintained)
  registration: string;
  specs: AircraftSpecs;
  perf: PerformanceModel;
  /** OEW / DOW for planning (kg) */
  operatingEmptyKg: number | null;
  operatingEmptyProvenance: Provenance;
  maxPassengers: number | null;
  standardPaxMassKg: number;
  standardBagMassKg: number;
  wb: WbConfig;
  notes: string[];
  /** MSFS 2024 notes / default aircraft hints */
  simNotes?: string;
  custom?: boolean;
}

export const FUEL_DENSITY_KG_PER_L: Record<FuelType, number> = {
  JETA1: 0.8,
  JETA1_DIESEL: 0.8,
  AVGAS: 0.72,
};
